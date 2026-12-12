/**
 * Rescisão do contrato CLT: aviso-prévio, saldo de salário, 13º, férias,
 * FGTS do mês e multa rescisória. As regras (verbas de cada modalidade,
 * incidências, prazos) vêm de data/legislacao/clt.json e fgts.json.
 */

import { compararDatas, diasNoMes, diferencaEmDias, formatarISO, lerData, somarDias, type DataISO } from '../datas/data';
import { aplicarPercentual, dividirArredondando, type Centavos } from '../dinheiro/dinheiro';
import { calcularIrrf, type VigenciaInss, type VigenciaIrrf } from './proLabore';
import { inssDoEmpregado, lerFracao, type VigenciaClt, type VigenciaFgts } from './folha';
import type { RegraDiaNaoUtil } from '../tempo/calendario';

/** Modalidades que o jogo permite ao empregador. */
export type ModalidadeDesligamento = 'sem_justa_causa' | 'justa_causa';

/** Grupos de verbas: cada um tem incidências próprias de INSS, IRRF e FGTS. */
export type GrupoVerba = 'saldo_salario' | 'aviso_previo' | 'decimo_terceiro' | 'ferias';

export interface RegrasRescisao {
  aviso_previo: {
    dias_base: number;
    acrescimo_dias_por_ano_completo: number;
    dias_maximos: number;
    dias_trabalhados_no_aviso: number;
    reducao_horas_por_dia: number;
  };
  decimo_terceiro: { avos_por_ano: number; dias_minimos_no_mes_para_contar_avo: number };
  ferias: { periodo_aquisitivo_meses: number; terco_constitucional: string; dias_minimos_para_avo_proporcional: number };
  rescisao: {
    prazo_pagamento_dias: number;
    regra_dia_nao_util: RegraDiaNaoUtil;
    incidencias: { inss: GrupoVerba[]; irrf: GrupoVerba[]; fgts: GrupoVerba[] };
    modalidades: Record<
      string,
      { verbas: string[]; saque_fgts?: boolean; seguro_desemprego?: boolean; exige?: string; exemplos_de_falta_grave?: string[]; sem_motivo?: string }
    >;
  };
}

export interface TabelasRescisao {
  inss: VigenciaInss;
  irrf: VigenciaIrrf;
  fgts: VigenciaFgts;
  clt: VigenciaClt;
}

export interface VerbaRescisoria {
  id: string;
  grupo: GrupoVerba;
  descricao: string;
  /** Quantidade que gerou o valor ("12 dias", "5/12"). */
  referencia: string;
  valor: Centavos;
}

export interface EntradaRescisao {
  salario: Centavos;
  admissao: DataISO;
  /** Último dia do contrato (o dia do desligamento, ou o fim do aviso trabalhado). */
  ultimoDia: DataISO;
  modalidade: ModalidadeDesligamento;
  /** Dias de aviso-prévio pagos sem trabalho (projetam o contrato para 13º e férias). 0 na justa causa. */
  diasAvisoIndenizado: number;
  /** FGTS já depositado ou devido nos meses anteriores do contrato (base da multa). */
  fgtsDoContrato: Centavos;
  dependentes?: number;
}

export interface CalculoRescisao {
  modalidade: ModalidadeDesligamento;
  ultimoDia: DataISO;
  /** Data até onde o aviso indenizado projeta o contrato. */
  dataProjetada: DataISO;
  verbas: VerbaRescisoria[];
  bruto: Centavos;
  inss: Centavos;
  irrf: Centavos;
  /** O que o funcionário recebe na conta. */
  liquido: Centavos;
  /** 8% sobre as verbas com incidência de FGTS. */
  fgtsRescisorio: Centavos;
  baseMulta: Centavos;
  percentualMulta: string;
  multaFgts: Centavos;
  /** Quanto sai do caixa da empresa: verbas + FGTS do mês + multa. */
  custoTotal: Centavos;
  /** Prazo de pagamento (sem ajuste de dia útil; quem chama ajusta pelo calendário). */
  prazoPagamento: DataISO;
  sacaFgts: boolean;
  seguroDesemprego: boolean;
}

// ---- datas ----------------------------------------------------------------

/** Soma meses mantendo o dia; se o mês não tem esse dia, usa o último (31/01 + 1 mês = 28/02). */
export function somarMeses(data: DataISO, meses: number): DataISO {
  const { ano, mes, dia } = lerData(data);
  const total = ano * 12 + (mes - 1) + meses;
  const a = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return formatarISO({ ano: a, mes: m, dia: Math.min(dia, diasNoMes(a, m)) });
}

/** Anos completos de contrato na data (aniversário da admissão). */
export function anosCompletos(admissao: DataISO, data: DataISO): number {
  let anos = 0;
  while (compararDatas(somarMeses(admissao, 12 * (anos + 1)), data) <= 0) anos++;
  return anos;
}

/** Dias de aviso-prévio: 30 + 3 por ano completo, até 90 (Lei 12.506/2011). */
export function diasDeAvisoPrevio(admissao: DataISO, comunicacao: DataISO, clt: RegrasRescisao): number {
  const a = clt.aviso_previo;
  return Math.min(a.dias_maximos, a.dias_base + a.acrescimo_dias_por_ano_completo * anosCompletos(admissao, comunicacao));
}

function maisTarde(a: DataISO, b: DataISO): DataISO {
  return compararDatas(a, b) >= 0 ? a : b;
}

function maisCedo(a: DataISO, b: DataISO): DataISO {
  return compararDatas(a, b) <= 0 ? a : b;
}

/** Dias do contrato no mês (calendário), de `inicio` a `fim`. */
function diasNoIntervalo(inicio: DataISO, fim: DataISO): number {
  return compararDatas(inicio, fim) > 0 ? 0 : diferencaEmDias(inicio, fim) + 1;
}

/** Avos de 13º no ano: cada mês com 15 dias ou mais de contrato conta 1/12. */
export function avosDeDecimoTerceiro(admissao: DataISO, fim: DataISO, ano: number, clt: RegrasRescisao): number {
  let avos = 0;
  for (let mes = 1; mes <= 12; mes++) {
    const inicioMes = formatarISO({ ano, mes, dia: 1 });
    const fimMes = formatarISO({ ano, mes, dia: diasNoMes(ano, mes) });
    const dias = diasNoIntervalo(maisTarde(inicioMes, admissao), maisCedo(fimMes, fim));
    if (dias >= clt.decimo_terceiro.dias_minimos_no_mes_para_contar_avo) avos++;
  }
  return Math.min(avos, clt.decimo_terceiro.avos_por_ano);
}

/**
 * Férias do contrato até `fim`: quantos períodos aquisitivos se completaram
 * (vencidas) e quantos meses do período em curso (proporcionais; 15 dias ou
 * mais contam como mês).
 */
export function periodosDeFerias(admissao: DataISO, fim: DataISO, clt: RegrasRescisao): { vencidos: number; mesesProporcionais: number } {
  const meses = clt.ferias.periodo_aquisitivo_meses;
  const diaSeguinte = somarDias(fim, 1);
  let vencidos = 0;
  while (compararDatas(somarMeses(admissao, meses * (vencidos + 1)), diaSeguinte) <= 0) vencidos++;
  const inicio = somarMeses(admissao, meses * vencidos);
  let m = 0;
  while (m < meses && compararDatas(somarMeses(inicio, m + 1), diaSeguinte) <= 0) m++;
  const resto = diferencaEmDias(somarMeses(inicio, m), diaSeguinte);
  if (m < meses && resto >= clt.ferias.dias_minimos_para_avo_proporcional) m++;
  return { vencidos, mesesProporcionais: Math.min(m, meses - 1) };
}

/** Dias de saldo de salário no mês do desligamento (mês comercial: máximo 30). */
export function diasDeSaldoDeSalario(admissao: DataISO, ultimoDia: DataISO, clt: VigenciaClt): number {
  const { ano, mes } = lerData(ultimoDia);
  const inicioMes = formatarISO({ ano, mes, dia: 1 });
  const fimMes = formatarISO({ ano, mes, dia: diasNoMes(ano, mes) });
  const inicio = maisTarde(inicioMes, admissao);
  if (inicio === inicioMes && ultimoDia === fimMes) return clt.mes_comercial_dias;
  return Math.min(clt.mes_comercial_dias, diasNoIntervalo(inicio, ultimoDia));
}

// ---- cálculo ----------------------------------------------------------------

function proporcao(valor: Centavos, num: number, den: number): Centavos {
  return Number(dividirArredondando(BigInt(valor) * BigInt(num), BigInt(den)));
}

function fracaoDe(valor: Centavos, fracao: string): Centavos {
  const f = lerFracao(fracao);
  return Number(dividirArredondando(BigInt(valor) * f.num, f.den));
}

function dias(n: number): string {
  return `${n} ${n === 1 ? 'dia' : 'dias'}`;
}

export function calcularRescisao(entrada: EntradaRescisao, tabelas: TabelasRescisao): CalculoRescisao {
  const { salario, admissao, ultimoDia, modalidade } = entrada;
  const { clt } = tabelas;
  if (!Number.isSafeInteger(salario) || salario <= 0) throw new RangeError('Salário inválido');
  if (compararDatas(ultimoDia, admissao) < 0) throw new RangeError('O desligamento não pode ser antes da admissão');
  const regras = clt.rescisao.modalidades[modalidade];
  if (!regras) throw new RangeError(`Modalidade sem regras na tabela: ${modalidade}`);
  const devidas = new Set(regras.verbas);
  const diasAviso = modalidade === 'justa_causa' ? 0 : Math.max(0, entrada.diasAvisoIndenizado);
  const dataProjetada = somarDias(ultimoDia, diasAviso);
  const verbas: VerbaRescisoria[] = [];
  const mesComercial = clt.mes_comercial_dias;

  // Saldo de salário (sempre devido).
  const diasSaldo = diasDeSaldoDeSalario(admissao, ultimoDia, clt);
  verbas.push({ id: 'saldo_salario', grupo: 'saldo_salario', descricao: 'Saldo de salário', referencia: dias(diasSaldo), valor: proporcao(salario, diasSaldo, mesComercial) });

  if (devidas.has('aviso_previo') && diasAviso > 0) {
    verbas.push({ id: 'aviso_previo', grupo: 'aviso_previo', descricao: 'Aviso-prévio indenizado', referencia: dias(diasAviso), valor: proporcao(salario, diasAviso, mesComercial) });
  }

  // 13º: anos anteriores ainda não pagos (direito adquirido) e o proporcional do ano da saída.
  const anoSaida = lerData(ultimoDia).ano;
  const ultimoAno = lerData(dataProjetada).ano;
  const avosPorAno = clt.decimo_terceiro.avos_por_ano;
  for (let ano = lerData(admissao).ano; ano <= ultimoAno; ano++) {
    const proporcional = ano >= anoSaida;
    if (proporcional && !devidas.has('decimo_terceiro_proporcional')) continue;
    const avos = avosDeDecimoTerceiro(admissao, proporcional ? dataProjetada : ultimoDia, ano, clt);
    if (avos === 0) continue;
    verbas.push({
      id: proporcional ? `decimo_terceiro_proporcional_${ano}` : `decimo_terceiro_${ano}`,
      grupo: 'decimo_terceiro',
      descricao: proporcional ? `13º salário proporcional de ${ano}` : `13º salário de ${ano} (ainda não pago)`,
      referencia: `${avos}/${avosPorAno}`,
      valor: proporcao(salario, avos, avosPorAno),
    });
  }

  // Férias: vencidas (sempre devidas) e proporcionais, cada uma com 1/3.
  const ferias = periodosDeFerias(admissao, dataProjetada, clt);
  const mesesPeriodo = clt.ferias.periodo_aquisitivo_meses;
  if (ferias.vencidos > 0 && devidas.has('ferias_vencidas_com_terco')) {
    const valor = salario * ferias.vencidos;
    verbas.push({
      id: 'ferias_vencidas',
      grupo: 'ferias',
      descricao: ferias.vencidos === 1 ? 'Férias vencidas' : `Férias vencidas (${ferias.vencidos} períodos)`,
      referencia: `${ferias.vencidos * mesesPeriodo}/${mesesPeriodo}`,
      valor,
    });
    verbas.push({ id: 'terco_ferias_vencidas', grupo: 'ferias', descricao: '1/3 sobre férias vencidas', referencia: clt.ferias.terco_constitucional, valor: fracaoDe(valor, clt.ferias.terco_constitucional) });
  }
  if (ferias.mesesProporcionais > 0 && devidas.has('ferias_proporcionais_com_terco')) {
    const valor = proporcao(salario, ferias.mesesProporcionais, mesesPeriodo);
    verbas.push({ id: 'ferias_proporcionais', grupo: 'ferias', descricao: 'Férias proporcionais', referencia: `${ferias.mesesProporcionais}/${mesesPeriodo}`, valor });
    verbas.push({ id: 'terco_ferias_proporcionais', grupo: 'ferias', descricao: '1/3 sobre férias proporcionais', referencia: clt.ferias.terco_constitucional, valor: fracaoDe(valor, clt.ferias.terco_constitucional) });
  }

  // Descontos: INSS e IRRF do saldo de salário e, à parte, do 13º.
  const inc = clt.rescisao.incidencias;
  const somaGrupo = (grupos: GrupoVerba[], g: GrupoVerba) => (grupos.includes(g) ? verbas.filter((v) => v.grupo === g).reduce((s, v) => s + v.valor, 0) : 0);
  let inss = 0;
  let irrf = 0;
  for (const grupo of ['saldo_salario', 'decimo_terceiro'] as const) {
    const baseInss = somaGrupo(inc.inss, grupo);
    const inssGrupo = baseInss > 0 ? inssDoEmpregado(baseInss, tabelas.inss) : 0;
    const baseIr = somaGrupo(inc.irrf, grupo);
    const irGrupo = baseIr > 0 ? calcularIrrf({ rendimento: baseIr, inssRetido: inssGrupo, dependentes: entrada.dependentes ?? 0 }, tabelas.irrf).imposto : 0;
    inss += inssGrupo;
    irrf += irGrupo;
  }

  const bruto = verbas.reduce((s, v) => s + v.valor, 0);
  const baseFgts = verbas.filter((v) => inc.fgts.includes(v.grupo)).reduce((s, v) => s + v.valor, 0);
  const fgtsRescisorio = aplicarPercentual(baseFgts, tabelas.fgts.aliquota_deposito_mensal);
  const baseMulta = Math.max(0, entrada.fgtsDoContrato) + fgtsRescisorio;
  const percentualMulta = tabelas.fgts.multa_rescisoria[modalidade] ?? '0';
  const multaFgts = aplicarPercentual(baseMulta, percentualMulta);

  return {
    modalidade,
    ultimoDia,
    dataProjetada,
    verbas,
    bruto,
    inss,
    irrf,
    liquido: bruto - inss - irrf,
    fgtsRescisorio,
    baseMulta,
    percentualMulta,
    multaFgts,
    custoTotal: bruto + fgtsRescisorio + multaFgts,
    prazoPagamento: somarDias(ultimoDia, clt.rescisao.prazo_pagamento_dias),
    sacaFgts: regras.saque_fgts ?? false,
    seguroDesemprego: regras.seguro_desemprego ?? false,
  };
}
