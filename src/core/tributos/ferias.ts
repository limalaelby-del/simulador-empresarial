/**
 * Férias CLT: período aquisitivo e concessivo, direito conforme as faltas,
 * programação (aviso, início, fracionamento, abono) e o recibo com 1/3.
 * Regras em data/legislacao/clt.json (ferias) e fgts.json.
 */

import { compararDatas, diaDaSemana, somarDias, somarMeses, type DataISO } from '../datas/data';
import { aplicarPercentual, dividirArredondando, type Centavos } from '../dinheiro/dinheiro';
import { calcularIrrf, type VigenciaInss, type VigenciaIrrf } from './proLabore';
import { inssDoEmpregado, lerFracao, type VigenciaFgts } from './folha';

export type ComponenteFerias = 'ferias' | 'terco' | 'dobra' | 'abono' | 'terco_abono';

export interface RegrasDeFerias {
  periodo_aquisitivo_meses: number;
  periodo_concessivo_meses: number;
  terco_constitucional: string;
  dias_por_faltas_injustificadas: { faltas_ate: number | null; dias: number }[];
  pagamento_antecedencia_dias: number;
  abono_pecuniario_fracao_maxima: string;
  fracionamento: { periodos_maximos: number; um_periodo_minimo_dias: number; demais_periodos_minimo_dias: number };
  dias_minimos_para_avo_proporcional: number;
  aviso_antecedencia_dias: number;
  inicio_proibido_dias_antes_de_descanso: number;
  incidencias: { inss: ComponenteFerias[]; irrf: ComponenteFerias[]; fgts: ComponenteFerias[] };
}

export interface PeriodoAquisitivo {
  /** 0 = primeiro ano do contrato. */
  indice: number;
  inicio: DataISO;
  fim: DataISO;
  /** Último dia para começar e terminar as férias sem pagar em dobro (fim do período concessivo). */
  limiteConcessao: DataISO;
}

export function periodoAquisitivo(admissao: DataISO, indice: number, regras: RegrasDeFerias): PeriodoAquisitivo {
  const m = regras.periodo_aquisitivo_meses;
  return {
    indice,
    inicio: somarMeses(admissao, m * indice),
    fim: somarDias(somarMeses(admissao, m * (indice + 1)), -1),
    limiteConcessao: somarDias(somarMeses(admissao, m * (indice + 1) + regras.periodo_concessivo_meses), -1),
  };
}

/** Índice do período aquisitivo que contém a data. */
export function indiceDoPeriodo(admissao: DataISO, data: DataISO, regras: RegrasDeFerias): number {
  let k = 0;
  while (compararDatas(periodoAquisitivo(admissao, k, regras).fim, data) < 0) k++;
  return k;
}

/** Dias de férias conforme as faltas sem justificativa no período aquisitivo (CLT, art. 130). */
export function diasDeFeriasPorFaltas(faltas: number, regras: RegrasDeFerias): number {
  const faixa = regras.dias_por_faltas_injustificadas.find((f) => f.faltas_ate === null || faltas <= f.faltas_ate);
  return faixa?.dias ?? 0;
}

/** Máximo de dias que podem ser vendidos (abono pecuniário: 1/3 do direito). */
export function abonoMaximo(direito: number, regras: RegrasDeFerias): number {
  const f = lerFracao(regras.abono_pecuniario_fracao_maxima);
  return Number((BigInt(direito) * f.num) / f.den);
}

// ---- recibo ----------------------------------------------------------------

export interface EntradaFerias {
  salario: Centavos;
  diasGozo: number;
  diasAbono: number;
  /** Dias de gozo depois do fim do período concessivo (pagos em dobro, art. 137). */
  diasEmDobro: number;
  dependentes?: number;
}

export interface ReciboFerias {
  ferias: Centavos;
  terco: Centavos;
  /** Parte extra da dobra (remuneração + 1/3 dos dias em dobro). */
  dobra: Centavos;
  abono: Centavos;
  tercoAbono: Centavos;
  bruto: Centavos;
  /** Base do INSS (férias gozadas + 1/3): entra na conta do INSS do mês. */
  baseInss: Centavos;
  inss: Centavos;
  irrf: Centavos;
  liquido: Centavos;
  fgts: Centavos;
}

function proporcao(valor: Centavos, num: number, den: number): Centavos {
  return Number(dividirArredondando(BigInt(valor) * BigInt(num), BigInt(den)));
}

function fracao(valor: Centavos, texto: string): Centavos {
  const f = lerFracao(texto);
  return Number(dividirArredondando(BigInt(valor) * f.num, f.den));
}

export function calcularFerias(
  e: EntradaFerias,
  tabelas: { inss: VigenciaInss; irrf: VigenciaIrrf; fgts: VigenciaFgts; ferias: RegrasDeFerias; mesComercialDias: number },
): ReciboFerias {
  const { ferias: regras, mesComercialDias: mes } = tabelas;
  if (e.diasGozo < 0 || e.diasAbono < 0 || e.diasEmDobro < 0 || e.diasEmDobro > e.diasGozo) throw new RangeError('Dias de férias inválidos');
  const ferias = proporcao(e.salario, e.diasGozo, mes);
  const terco = fracao(ferias, regras.terco_constitucional);
  const remuneracaoDobro = proporcao(e.salario, e.diasEmDobro, mes);
  const dobra = remuneracaoDobro + fracao(remuneracaoDobro, regras.terco_constitucional);
  const abono = proporcao(e.salario, e.diasAbono, mes);
  const tercoAbono = fracao(abono, regras.terco_constitucional);
  const partes: Record<ComponenteFerias, Centavos> = { ferias, terco, dobra, abono, terco_abono: tercoAbono };
  const base = (lista: ComponenteFerias[]) => lista.reduce((s, c) => s + partes[c], 0);
  const baseInss = base(regras.incidencias.inss);
  const inss = baseInss > 0 ? inssDoEmpregado(baseInss, tabelas.inss) : 0;
  const baseIr = base(regras.incidencias.irrf);
  const irrf = baseIr > 0 ? calcularIrrf({ rendimento: baseIr, inssRetido: inss, dependentes: e.dependentes ?? 0 }, tabelas.irrf).imposto : 0;
  const bruto = ferias + terco + dobra + abono + tercoAbono;
  return {
    ferias,
    terco,
    dobra,
    abono,
    tercoAbono,
    bruto,
    baseInss,
    inss,
    irrf,
    liquido: bruto - inss - irrf,
    fgts: aplicarPercentual(base(regras.incidencias.fgts), tabelas.fgts.aliquota_deposito_mensal),
  };
}

// ---- programação -------------------------------------------------------------

export interface PeriodoJaProgramado {
  inicio: DataISO;
  dias: number;
  abono: number;
}

export interface PedidoFerias {
  hoje: DataISO;
  admissao: DataISO;
  periodo: number;
  inicio: DataISO;
  dias: number;
  abono: number;
  /** Faltas sem justificativa no período aquisitivo. */
  faltas: number;
  /** Férias já programadas ou gozadas do mesmo período aquisitivo. */
  anteriores: PeriodoJaProgramado[];
}

export interface CalendarioFerias {
  ehDiaDeExpediente(data: DataISO): boolean;
  /** Repouso semanal (domingo) ou feriado. */
  ehDescanso(data: DataISO): boolean;
}

/** Último dia de gozo. */
export function fimDasFerias(inicio: DataISO, dias: number): DataISO {
  return somarDias(inicio, dias - 1);
}

/** Dias de gozo que caem depois do limite de concessão (pagos em dobro). */
export function diasAposLimite(inicio: DataISO, dias: number, limite: DataISO): number {
  let n = 0;
  for (let i = 0; i < dias; i++) if (compararDatas(somarDias(inicio, i), limite) > 0) n++;
  return n;
}

/** Repouso semanal: domingo. */
export function ehDomingo(data: DataISO): boolean {
  return diaDaSemana(data) === 0;
}

/**
 * Confere a programação contra a CLT (arts. 134, 135 e 143): período
 * aquisitivo completo, aviso de 30 dias, início fora dos 2 dias antes de
 * descanso, fracionamento em até 3 partes (uma com 14 dias ou mais, as outras
 * com 5 ou mais) e abono de até 1/3. Devolve o problema ou null.
 */
export function validarProgramacaoDeFerias(p: PedidoFerias, regras: RegrasDeFerias, cal: CalendarioFerias): string | null {
  const periodo = periodoAquisitivo(p.admissao, p.periodo, regras);
  const direito = diasDeFeriasPorFaltas(p.faltas, regras);
  const fr = regras.fracionamento;
  if (direito === 0) return 'Com mais de 32 faltas sem justificativa no período, o funcionário perde o direito a essas férias.';
  if (compararDatas(p.inicio, periodo.fim) <= 0) return 'As férias só podem começar depois de completado o período aquisitivo.';
  if (compararDatas(p.inicio, somarDias(p.hoje, regras.aviso_antecedencia_dias)) < 0) {
    return `O funcionário precisa ser avisado com pelo menos ${regras.aviso_antecedencia_dias} dias de antecedência.`;
  }
  if (!cal.ehDiaDeExpediente(p.inicio)) return 'As férias precisam começar num dia de expediente.';
  for (let i = 1; i <= regras.inicio_proibido_dias_antes_de_descanso; i++) {
    if (cal.ehDescanso(somarDias(p.inicio, i))) {
      return `As férias não podem começar nos ${regras.inicio_proibido_dias_antes_de_descanso} dias antes de um domingo ou feriado.`;
    }
  }
  if (!Number.isInteger(p.dias) || !Number.isInteger(p.abono) || p.dias < 1 || p.abono < 0) return 'Dias inválidos.';
  if (p.anteriores.length + 1 > fr.periodos_maximos) return `As férias podem ser divididas em no máximo ${fr.periodos_maximos} partes.`;
  if (p.dias < fr.demais_periodos_minimo_dias) return `Cada parte das férias precisa ter pelo menos ${fr.demais_periodos_minimo_dias} dias.`;
  const abonoUsado = p.anteriores.reduce((s, a) => s + a.abono, 0);
  if (abonoUsado + p.abono > abonoMaximo(direito, regras)) return `Só dá para vender até ${abonoMaximo(direito, regras)} dias (1/3 das férias).`;
  const usados = p.anteriores.reduce((s, a) => s + a.dias + a.abono, 0);
  const restante = direito - usados - p.dias - p.abono;
  if (restante < 0) return `O funcionário só tem mais ${direito - usados} dias de férias nesse período.`;
  const temLonga = p.dias >= fr.um_periodo_minimo_dias || p.anteriores.some((a) => a.dias >= fr.um_periodo_minimo_dias);
  if (restante > 0 && restante < fr.demais_periodos_minimo_dias) {
    return `Sobrariam ${restante} dias: cada parte precisa ter pelo menos ${fr.demais_periodos_minimo_dias}. Ajuste os dias ou o abono.`;
  }
  if (!temLonga && restante < fr.um_periodo_minimo_dias) return `Uma das partes precisa ter pelo menos ${fr.um_periodo_minimo_dias} dias.`;
  if (restante > 0 && p.anteriores.length + 2 > fr.periodos_maximos) {
    return `Esta seria a última parte possível: programe os ${direito - usados - p.abono} dias restantes.`;
  }
  const fim = fimDasFerias(p.inicio, p.dias);
  for (const a of p.anteriores) {
    const fimA = fimDasFerias(a.inicio, a.dias);
    if (compararDatas(p.inicio, fimA) <= 0 && compararDatas(a.inicio, fim) <= 0) return 'Essas datas se sobrepõem a férias já programadas.';
  }
  return null;
}
