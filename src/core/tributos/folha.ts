/**
 * Folha do empregado CLT: INSS progressivo, IRRF, líquido, FGTS e o custo
 * real por mês (com provisões de férias e 13º, só informativas nesta etapa).
 * Tabelas em data/legislacao/ (inss.json, irrf.json, fgts.json, clt.json).
 */

import { aplicarPercentual, decimalParaFracao, dividirArredondando, reaisParaCentavos, type Centavos } from '../dinheiro/dinheiro';
import type { VigenciaBase } from '../legislacao/tabelas';
import { calcularIrrf, type CalculoIrrf, type RegraRecolhimento, type VigenciaInss, type VigenciaIrrf } from './proLabore';
import type { RegraDiaNaoUtil } from '../tempo/calendario';
import type { RegrasRescisao } from './rescisao';
import type { RegrasDisciplina, RegrasFaltas, RegrasHorasExtras } from './remuneracao';

export interface VigenciaFgts extends VigenciaBase {
  aliquota_deposito_mensal: string;
  vencimento: RegraRecolhimento;
  /** Multa rescisória por modalidade (percentual); a chave "base" é só descrição. */
  multa_rescisoria: Record<string, string>;
  /** Percentual do saldo que o empregado saca em cada modalidade de desligamento. */
  saque_pelo_empregado?: Record<string, string>;
}

export interface VigenciaClt extends VigenciaBase, RegrasRescisao {
  mes_comercial_dias: number;
  pagamento_salario: { dia_util_do_mes_seguinte: number; regra_dia_sem_banco: RegraDiaNaoUtil };
  provisoes: { decimo_terceiro_fracao_mensal: string; ferias_fracao_mensal: string; terco_ferias: string };
  contrato_experiencia: { duracao_maxima_dias: number; prorrogacoes_permitidas: number };
  vale_transporte: { desconto_maximo_percentual_salario_base: string };
  faltas: RegrasFaltas;
  disciplina: RegrasDisciplina;
  horas_extras: RegrasHorasExtras;
}

/** Lê "1/3", "1/12" ou um decimal ("0.5") como fração exata. */
export function lerFracao(texto: string): { num: bigint; den: bigint } {
  const partes = texto.split('/');
  if (partes.length === 2) {
    const a = decimalParaFracao(partes[0]!);
    const b = decimalParaFracao(partes[1]!);
    if (b.num === 0n) throw new RangeError(`Fração inválida: ${texto}`);
    return { num: a.num * b.den, den: a.den * b.num };
  }
  return decimalParaFracao(texto);
}

function multiplicarFracao(valor: Centavos, f: { num: bigint; den: bigint }): Centavos {
  return Number(dividirArredondando(BigInt(valor) * f.num, f.den));
}

/**
 * INSS do empregado, progressivo por faixa (EC 103/2019): cada alíquota incide
 * só sobre a parte do salário dentro da faixa, até o teto. As parcelas são
 * somadas sem arredondar e o total é arredondado ao centavo (A VALIDAR).
 */
export function inssDoEmpregado(bruto: Centavos, inss: VigenciaInss): Centavos {
  const teto = reaisParaCentavos(inss.empregado.teto_salario_contribuicao);
  const base = Math.min(bruto, teto);
  let anterior = 0;
  // Soma exata em frações: Σ parcela × alíquota ÷ 100, com denominador comum.
  let num = 0n;
  let den = 1n;
  for (const faixa of inss.empregado.faixas) {
    const limite = reaisParaCentavos(faixa.ate);
    if (base <= anterior) break;
    const parcela = Math.min(base, limite) - anterior;
    const aliq = decimalParaFracao(faixa.aliquota);
    // num/den + parcela × aliq.num / (aliq.den × 100)
    const d2 = aliq.den * 100n;
    num = num * d2 + BigInt(parcela) * aliq.num * den;
    den = den * d2;
    anterior = limite;
  }
  return Number(dividirArredondando(num, den));
}

export interface CalculoSalario {
  bruto: Centavos;
  inss: Centavos;
  irrf: CalculoIrrf;
  liquido: Centavos;
  /** Depósito do FGTS: custo da empresa, não sai do salário. */
  fgts: Centavos;
}

export function calcularSalario(
  bruto: Centavos,
  tabelas: { inss: VigenciaInss; irrf: VigenciaIrrf; fgts: VigenciaFgts },
  dependentes = 0,
): CalculoSalario {
  if (!Number.isSafeInteger(bruto) || bruto < 0) throw new RangeError('Salário inválido');
  const inss = inssDoEmpregado(bruto, tabelas.inss);
  const irrf = calcularIrrf({ rendimento: bruto, inssRetido: inss, dependentes }, tabelas.irrf);
  return {
    bruto,
    inss,
    irrf,
    liquido: bruto - inss - irrf.imposto,
    fgts: aplicarPercentual(bruto, tabelas.fgts.aliquota_deposito_mensal),
  };
}

/** Dias de contrato no mês comercial (30 dias): da admissão até o dia 30. */
export function diasNoMesDeAdmissao(diaAdmissao: number, clt: VigenciaClt): number {
  const dias = clt.mes_comercial_dias;
  return Math.max(1, dias - Math.min(diaAdmissao, dias) + 1);
}

export function salarioProporcional(salario: Centavos, dias: number, clt: VigenciaClt): Centavos {
  if (dias >= clt.mes_comercial_dias) return salario;
  return Number(dividirArredondando(BigInt(salario) * BigInt(dias), BigInt(clt.mes_comercial_dias)));
}

export interface CustoMensal {
  salario: CalculoSalario;
  /** Provisões mensais (dinheiro guardado para pagar depois). */
  decimoTerceiro: Centavos;
  ferias: Centavos;
  tercoFerias: Centavos;
  fgtsSobreProvisoes: Centavos;
  /** Salário bruto + FGTS + provisões. A CPP do Simples (Anexos III e V) está no DAS. */
  total: Centavos;
}

/** Quanto o funcionário custa de verdade por mês, separando o que é descontado dele do que é custo da empresa. */
export function custoMensalDoFuncionario(
  salario: Centavos,
  tabelas: { inss: VigenciaInss; irrf: VigenciaIrrf; fgts: VigenciaFgts; clt: VigenciaClt },
): CustoMensal {
  const calculo = calcularSalario(salario, tabelas);
  const p = tabelas.clt.provisoes;
  const decimoTerceiro = multiplicarFracao(salario, lerFracao(p.decimo_terceiro_fracao_mensal));
  const ferias = multiplicarFracao(salario, lerFracao(p.ferias_fracao_mensal));
  const tercoFerias = multiplicarFracao(ferias, lerFracao(p.terco_ferias));
  const fgtsSobreProvisoes = aplicarPercentual(decimoTerceiro + ferias + tercoFerias, tabelas.fgts.aliquota_deposito_mensal);
  return {
    salario: calculo,
    decimoTerceiro,
    ferias,
    tercoFerias,
    fgtsSobreProvisoes,
    total: salario + calculo.fgts + decimoTerceiro + ferias + tercoFerias + fgtsSobreProvisoes,
  };
}
