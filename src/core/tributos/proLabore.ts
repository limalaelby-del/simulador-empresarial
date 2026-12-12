/**
 * Pró-labore do dono (D-008): INSS de contribuinte individual e IRRF.
 *
 * Os valores legais vêm das tabelas de data/legislacao/ (inss.json e
 * irrf.json), escolhidas pela vigência da competência. Nada aqui é fixo no código.
 */

import { aplicarPercentual, multiplicarPorDecimal, reaisParaCentavos, type Centavos } from '../dinheiro/dinheiro';
import type { VigenciaBase } from '../legislacao/tabelas';
import type { RegraDiaNaoUtil } from '../tempo/calendario';

export interface RegraRecolhimento {
  dia_do_mes_seguinte: number;
  regra_dia_nao_util: RegraDiaNaoUtil;
}

export interface VigenciaInss extends VigenciaBase {
  empregado: { faixas: { ate: string; aliquota: string }[]; teto_salario_contribuicao: string };
  contribuinte_individual_pro_labore: {
    aliquota_retida: string;
    recolhimento: RegraRecolhimento;
  };
}

export interface FaixaIrrf {
  ate: string | null;
  aliquota: string;
  parcela_a_deduzir: string;
}

export interface FaixaReducao {
  ate: string;
  tipo: 'fixa' | 'linear';
  reducao_maxima?: string;
  constante?: string;
  coeficiente?: string;
}

export interface VigenciaIrrf extends VigenciaBase {
  base_de_calculo: { deducao_por_dependente: string; desconto_simplificado_mensal: string };
  tabela_progressiva_mensal: FaixaIrrf[];
  reducao_lei_15270?: { faixas: FaixaReducao[] };
  recolhimento: RegraRecolhimento;
}

export interface VigenciaSalarioMinimo extends VigenciaBase {
  valor_mensal: string;
}

/** INSS retido do pró-labore: alíquota sobre o valor, limitado ao teto do salário de contribuição. */
export function inssDoProLabore(bruto: Centavos, inss: VigenciaInss): { base: Centavos; aliquota: string; valor: Centavos } {
  if (!Number.isInteger(bruto) || bruto < 0) throw new RangeError('Pró-labore deve ser um valor em centavos não negativo');
  const teto = reaisParaCentavos(inss.empregado.teto_salario_contribuicao);
  const base = Math.min(bruto, teto);
  const aliquota = inss.contribuinte_individual_pro_labore.aliquota_retida;
  return { base, aliquota, valor: aplicarPercentual(base, aliquota) };
}

export interface CalculoIrrf {
  /** Base de cálculo usada (a mais vantajosa entre deduções legais e desconto simplificado). */
  base: Centavos;
  metodo: 'deducoes_legais' | 'desconto_simplificado';
  aliquota: string;
  /** Imposto pela tabela progressiva, antes da redução. */
  impostoTabela: Centavos;
  /** Redução da Lei nº 15.270/2025 (0 quando não se aplica). */
  reducao: Centavos;
  /** Imposto a reter. */
  imposto: Centavos;
}

/**
 * IRRF mensal sobre rendimentos do trabalho.
 * - base = rendimento − (INSS + dependentes) ou rendimento − desconto simplificado, a menor;
 * - imposto = base × alíquota da faixa − parcela a deduzir;
 * - redução da Lei 15.270/2025, aferida sobre o rendimento tributável (A VALIDAR).
 */
export function calcularIrrf(
  entrada: { rendimento: Centavos; inssRetido: Centavos; dependentes?: number },
  irrf: VigenciaIrrf,
): CalculoIrrf {
  const { rendimento, inssRetido, dependentes = 0 } = entrada;
  if (rendimento < 0 || inssRetido < 0 || dependentes < 0) throw new RangeError('Valores do IRRF não podem ser negativos');

  const porDependente = reaisParaCentavos(irrf.base_de_calculo.deducao_por_dependente);
  const simplificado = reaisParaCentavos(irrf.base_de_calculo.desconto_simplificado_mensal);
  const baseDeducoes = Math.max(0, rendimento - inssRetido - dependentes * porDependente);
  const baseSimplificada = Math.max(0, rendimento - simplificado);
  const metodo = baseSimplificada < baseDeducoes ? 'desconto_simplificado' : 'deducoes_legais';
  const base = Math.min(baseDeducoes, baseSimplificada);

  const faixa = irrf.tabela_progressiva_mensal.find((f) => f.ate === null || base <= reaisParaCentavos(f.ate));
  if (!faixa) throw new RangeError('Tabela do IRRF sem faixa final');
  const impostoTabela = Math.max(0, aplicarPercentual(base, faixa.aliquota) - reaisParaCentavos(faixa.parcela_a_deduzir));

  const reducao = Math.min(impostoTabela, reducaoLei15270(rendimento, irrf));
  return { base, metodo, aliquota: faixa.aliquota, impostoTabela, reducao, imposto: impostoTabela - reducao };
}

function reducaoLei15270(rendimento: Centavos, irrf: VigenciaIrrf): Centavos {
  const faixas = irrf.reducao_lei_15270?.faixas ?? [];
  const faixa = faixas.find((f) => rendimento <= reaisParaCentavos(f.ate));
  if (!faixa) return 0;
  if (faixa.tipo === 'fixa') return reaisParaCentavos(faixa.reducao_maxima ?? '0');
  const constante = reaisParaCentavos(faixa.constante ?? '0');
  return Math.max(0, constante - multiplicarPorDecimal(rendimento, faixa.coeficiente ?? '0'));
}

export interface CalculoProLabore {
  bruto: Centavos;
  inss: Centavos;
  irrf: CalculoIrrf;
  /** O que o dono recebe na conta. */
  liquido: Centavos;
  /** INSS + IRRF que a empresa recolhe no dia 20 do mês seguinte. */
  retencoes: Centavos;
}

export function calcularProLabore(bruto: Centavos, inss: VigenciaInss, irrf: VigenciaIrrf): CalculoProLabore {
  const inssRetido = inssDoProLabore(bruto, inss).valor;
  const calculoIrrf = calcularIrrf({ rendimento: bruto, inssRetido }, irrf);
  const retencoes = inssRetido + calculoIrrf.imposto;
  return { bruto, inss: inssRetido, irrf: calculoIrrf, liquido: bruto - retencoes, retencoes };
}
