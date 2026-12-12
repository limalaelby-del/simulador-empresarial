/**
 * Rescisão do contrato CLT: aviso-prévio, saldo de salário, 13º, férias,
 * FGTS do mês e multa rescisória. As regras (verbas de cada modalidade,
 * incidências, prazos) vêm de data/legislacao/clt.json e fgts.json.
 */

import { compararDatas, diasNoMes, diferencaEmDias, formatarISO, lerData, somarDias, somarMeses, type DataISO } from '../datas/data';
import { aplicarPercentual, dividirArredondando, type Centavos } from '../dinheiro/dinheiro';
import { calcularIrrf, type VigenciaInss, type VigenciaIrrf } from './proLabore';
import { inssDoEmpregado, lerFracao, type VigenciaClt, type VigenciaFgts } from './folha';
import type { RegraDiaNaoUtil } from '../tempo/calendario';
import { avosDeDecimoTerceiro as avosNoAno, type RegrasDecimoTerceiro } from './decimoTerceiro';
import { diasDeFeriasPorFaltas, periodoAquisitivo, type RegrasDeFerias } from './ferias';

/** Modalidades de desligamento que o jogo trata. */
export type ModalidadeDesligamento =
  | 'sem_justa_causa'
  | 'justa_causa'
  | 'pedido_de_demissao'
  | 'acordo_entre_as_partes'
  | 'termino_contrato_prazo_determinado'
  | 'rescisao_antecipada_experiencia';

/**
 * Grupos de verbas: cada um tem incidências próprias de INSS, IRRF e FGTS.
 * "indenizacao" (art. 479) e "desconto" (compensações) não têm incidência.
 */
export type GrupoVerba = 'saldo_salario' | 'aviso_previo' | 'decimo_terceiro' | 'ferias' | 'indenizacao' | 'desconto';

export interface RegrasModalidade {
  verbas: string[];
  saque_fgts?: boolean;
  seguro_desemprego?: boolean;
  exige?: string;
  exemplos_de_falta_grave?: string[];
  sem_motivo?: string;
  /** Acordo (art. 484-A): fração do aviso-prévio indenizado. */
  fracao_aviso_previo?: string;
  /** Rescisão antecipada do contrato a termo (art. 479): fração dos dias que faltavam. */
  fracao_indenizacao_art_479?: string;
}

export interface RegrasRescisao {
  aviso_previo: {
    dias_base: number;
    acrescimo_dias_por_ano_completo: number;
    dias_maximos: number;
    dias_trabalhados_no_aviso: number;
    reducao_horas_por_dia: number;
  };
  decimo_terceiro: RegrasDecimoTerceiro;
  ferias: RegrasDeFerias;
  rescisao: {
    prazo_pagamento_dias: number;
    regra_dia_nao_util: RegraDiaNaoUtil;
    compensacao_maxima_salarios: number;
    incidencias: { inss: GrupoVerba[]; irrf: GrupoVerba[]; fgts: GrupoVerba[] };
    modalidades: Record<string, RegrasModalidade>;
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
  /**
   * Dias de aviso-prévio sem trabalho (projetam o contrato para 13º e férias).
   * Só conta nas modalidades com aviso indenizado; no acordo, paga-se a fração da tabela.
   */
  diasAvisoIndenizado: number;
  /** FGTS já depositado ou devido nos meses anteriores do contrato (base da multa). */
  fgtsDoContrato: Centavos;
  dependentes?: number;
  /** 13º já pago por ano (a 1ª parcela, ou o ano inteiro). */
  decimoTerceiroPago?: Record<number, Centavos>;
  /** Dias de férias já gozados ou vendidos, por período aquisitivo (índice 0 = primeiro ano). */
  feriasUsadas?: number[];
  /** Faltas sem justificativa por período aquisitivo (reduzem as férias, art. 130). */
  faltasPorPeriodo?: number[];
  /** Contrato a termo: dias que faltavam até o fim (base da indenização do art. 479). */
  diasRestantesContrato?: number;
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
  /** Percentual do saldo do FGTS que o empregado pode sacar. */
  percentualSaqueFgts: string;
  seguroDesemprego: boolean;
}

// ---- datas ----------------------------------------------------------------

export { somarMeses };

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
  return avosNoAno(admissao, fim, ano, clt.decimo_terceiro);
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
  const mesComercial = clt.mes_comercial_dias;
  const verbas: VerbaRescisoria[] = [];

  // Aviso-prévio indenizado: inteiro (dispensa sem justa causa) ou a fração do acordo.
  const avisoDevido = Math.max(0, entrada.diasAvisoIndenizado);
  let diasProjecao = 0;
  if (devidas.has('aviso_previo') && avisoDevido > 0) {
    diasProjecao = avisoDevido;
  } else if (devidas.has('metade_aviso_previo_indenizado') && avisoDevido > 0) {
    const f = lerFracao(regras.fracao_aviso_previo ?? '1/2');
    diasProjecao = Number((BigInt(avisoDevido) * f.num) / f.den);
  }
  const dataProjetada = somarDias(ultimoDia, diasProjecao);

  // Saldo de salário (sempre devido).
  const diasSaldo = diasDeSaldoDeSalario(admissao, ultimoDia, clt);
  verbas.push({ id: 'saldo_salario', grupo: 'saldo_salario', descricao: 'Saldo de salário', referencia: dias(diasSaldo), valor: proporcao(salario, diasSaldo, mesComercial) });

  if (devidas.has('aviso_previo') && avisoDevido > 0) {
    verbas.push({ id: 'aviso_previo', grupo: 'aviso_previo', descricao: 'Aviso-prévio indenizado', referencia: dias(avisoDevido), valor: proporcao(salario, avisoDevido, mesComercial) });
  } else if (devidas.has('metade_aviso_previo_indenizado') && avisoDevido > 0) {
    const fracao = regras.fracao_aviso_previo ?? '1/2';
    verbas.push({
      id: 'aviso_previo',
      grupo: 'aviso_previo',
      descricao: `Aviso-prévio indenizado (${fracao}, acordo)`,
      referencia: `${dias(avisoDevido)} × ${fracao}`,
      valor: fracaoDe(proporcao(salario, avisoDevido, mesComercial), fracao),
    });
  }

  // Indenização do art. 479: metade do que o empregado receberia até o fim do contrato a termo.
  const restantes = Math.max(0, entrada.diasRestantesContrato ?? 0);
  if (devidas.has('indenizacao_art_479') && restantes > 0) {
    const fracao = regras.fracao_indenizacao_art_479 ?? '1/2';
    verbas.push({
      id: 'indenizacao_art_479',
      grupo: 'indenizacao',
      descricao: 'Indenização por encerrar a experiência antes do fim (art. 479)',
      referencia: `${dias(restantes)} × ${fracao}`,
      valor: fracaoDe(proporcao(salario, restantes, mesComercial), fracao),
    });
  }

  // 13º: anos anteriores ainda não pagos (direito adquirido) e o proporcional do ano da saída,
  // descontado o que já foi adiantado. O que sobrar de adiantamento é compensado no fim.
  const anoSaida = lerData(ultimoDia).ano;
  const ultimoAno = lerData(dataProjetada).ano;
  const avosPorAno = clt.decimo_terceiro.avos_por_ano;
  const pagos = entrada.decimoTerceiroPago ?? {};
  let adiantadoACompensar = 0;
  for (let ano = lerData(admissao).ano; ano <= ultimoAno; ano++) {
    const pago = Math.max(0, pagos[ano] ?? 0);
    const proporcional = ano >= anoSaida;
    if (proporcional && !devidas.has('decimo_terceiro_proporcional')) {
      adiantadoACompensar += pago;
      continue;
    }
    const avos = avosDeDecimoTerceiro(admissao, proporcional ? dataProjetada : ultimoDia, ano, clt);
    const valor = proporcao(salario, avos, avosPorAno);
    if (pago >= valor) {
      adiantadoACompensar += pago - valor;
      continue;
    }
    verbas.push({
      id: proporcional ? `decimo_terceiro_proporcional_${ano}` : `decimo_terceiro_${ano}`,
      grupo: 'decimo_terceiro',
      descricao: proporcional ? `13º salário proporcional de ${ano}` : `13º salário de ${ano} (ainda não pago)`,
      referencia: `${avos}/${avosPorAno}`,
      valor,
    });
    if (pago > 0) {
      verbas.push({ id: `adiantamento_decimo_terceiro_${ano}`, grupo: 'decimo_terceiro', descricao: `13º de ${ano} já adiantado (1ª parcela)`, referencia: '', valor: -pago });
    }
  }

  // Férias vencidas: por período aquisitivo, conforme as faltas, menos o que já foi gozado ou vendido.
  // Período concessivo vencido antes do desligamento: em dobro (art. 137).
  const ferias = periodosDeFerias(admissao, dataProjetada, clt);
  const mesesPeriodo = clt.ferias.periodo_aquisitivo_meses;
  const terco = clt.ferias.terco_constitucional;
  const faltas = (k: number) => entrada.faltasPorPeriodo?.[k] ?? 0;
  if (devidas.has('ferias_vencidas_com_terco')) {
    let simples = 0;
    let emDobro = 0;
    for (let k = 0; k < ferias.vencidos; k++) {
      const restante = Math.max(0, diasDeFeriasPorFaltas(faltas(k), clt.ferias) - (entrada.feriasUsadas?.[k] ?? 0));
      if (compararDatas(periodoAquisitivo(admissao, k, clt.ferias).limiteConcessao, ultimoDia) < 0) emDobro += restante;
      else simples += restante;
    }
    if (simples > 0) {
      const valor = proporcao(salario, simples, mesComercial);
      verbas.push({ id: 'ferias_vencidas', grupo: 'ferias', descricao: 'Férias vencidas', referencia: dias(simples), valor });
      verbas.push({ id: 'terco_ferias_vencidas', grupo: 'ferias', descricao: '1/3 sobre férias vencidas', referencia: terco, valor: fracaoDe(valor, terco) });
    }
    if (emDobro > 0) {
      const valor = 2 * proporcao(salario, emDobro, mesComercial);
      verbas.push({ id: 'ferias_vencidas_em_dobro', grupo: 'ferias', descricao: 'Férias vencidas em dobro (passou do prazo de concessão)', referencia: `${dias(emDobro)} × 2`, valor });
      verbas.push({ id: 'terco_ferias_vencidas_em_dobro', grupo: 'ferias', descricao: '1/3 sobre férias vencidas em dobro', referencia: terco, valor: fracaoDe(valor, terco) });
    }
  }
  if (ferias.mesesProporcionais > 0 && devidas.has('ferias_proporcionais_com_terco')) {
    const direito = diasDeFeriasPorFaltas(faltas(ferias.vencidos), clt.ferias);
    const valor = Number(dividirArredondando(BigInt(salario) * BigInt(direito * ferias.mesesProporcionais), BigInt(mesComercial * mesesPeriodo)));
    if (valor > 0) {
      verbas.push({ id: 'ferias_proporcionais', grupo: 'ferias', descricao: 'Férias proporcionais', referencia: `${ferias.mesesProporcionais}/${mesesPeriodo}`, valor });
      verbas.push({ id: 'terco_ferias_proporcionais', grupo: 'ferias', descricao: '1/3 sobre férias proporcionais', referencia: terco, valor: fracaoDe(valor, terco) });
    }
  }

  // Descontos: INSS e IRRF do saldo de salário e, à parte, do 13º (sobre o 13º inteiro, sem abater o adiantamento).
  const inc = clt.rescisao.incidencias;
  const somaPositiva = (grupos: GrupoVerba[], g: GrupoVerba) =>
    grupos.includes(g) ? verbas.filter((v) => v.grupo === g && v.valor > 0).reduce((s, v) => s + v.valor, 0) : 0;
  let inss = 0;
  let irrf = 0;
  for (const grupo of ['saldo_salario', 'decimo_terceiro'] as const) {
    const baseInss = somaPositiva(inc.inss, grupo);
    const inssGrupo = baseInss > 0 ? inssDoEmpregado(baseInss, tabelas.inss) : 0;
    const baseIr = somaPositiva(inc.irrf, grupo);
    const irGrupo = baseIr > 0 ? calcularIrrf({ rendimento: baseIr, inssRetido: inssGrupo, dependentes: entrada.dependentes ?? 0 }, tabelas.irrf).imposto : 0;
    inss += inssGrupo;
    irrf += irGrupo;
  }

  // Adiantamento de 13º que deixou de ser devido (justa causa, por exemplo): compensado no acerto,
  // até um mês de salário (art. 477, § 5º) e sem deixar o líquido negativo.
  if (adiantadoACompensar > 0) {
    const disponivel = verbas.reduce((s, v) => s + v.valor, 0) - inss - irrf;
    const compensado = Math.min(adiantadoACompensar, salario * clt.rescisao.compensacao_maxima_salarios, Math.max(0, disponivel));
    if (compensado > 0) {
      verbas.push({ id: 'compensacao_decimo_terceiro', grupo: 'desconto', descricao: 'Devolução do 13º adiantado e não devido', referencia: '', valor: -compensado });
    }
  }

  const bruto = verbas.reduce((s, v) => s + v.valor, 0);
  // FGTS sobre o líquido de adiantamentos: o da 1ª parcela do 13º já foi depositado.
  const baseFgts = Math.max(0, verbas.filter((v) => inc.fgts.includes(v.grupo)).reduce((s, v) => s + v.valor, 0));
  const fgtsRescisorio = aplicarPercentual(baseFgts, tabelas.fgts.aliquota_deposito_mensal);
  const baseMulta = Math.max(0, entrada.fgtsDoContrato) + fgtsRescisorio;
  const percentualMulta = tabelas.fgts.multa_rescisoria[modalidade] ?? '0';
  const multaFgts = aplicarPercentual(baseMulta, percentualMulta);
  const percentualSaqueFgts = tabelas.fgts.saque_pelo_empregado?.[modalidade] ?? (regras.saque_fgts ? '100' : '0');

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
    sacaFgts: Number(percentualSaqueFgts) > 0,
    percentualSaqueFgts,
    seguroDesemprego: regras.seguro_desemprego ?? false,
  };
}
