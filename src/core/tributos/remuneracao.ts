/**
 * Partes variáveis da folha mensal: horas extras e o reflexo no repouso,
 * descontos de faltas e suspensão, e o vale-transporte. Regras em
 * data/legislacao/clt.json e jornada.json.
 */

import { compararDatas, diaDaSemana, diasNoMes, formatarISO, somarDias, type DataISO } from '../datas/data';
import { aplicarPercentual, decimalParaFracao, dividirArredondando, type Centavos } from '../dinheiro/dinheiro';

export interface RegrasFaltas {
  falta_injustificada: { desconto_dias: number; perde_repouso_da_semana: boolean };
  atestado_medico: { empresa_paga_primeiros_dias: number };
  atrasos: { tolerancia_minutos_diarios: number };
}

export interface RegrasDisciplina {
  suspensao_dias_maximos: number;
  suspensao_desconta_dias: boolean;
  imediatidade_dias: number;
}

export interface RegrasHorasExtras {
  limite_diario_horas: number;
}

/** Divisor de horas do mês: horas semanais do contrato × 5 (42 h → 210). */
export function divisorDeHoras(minutosPorSemana: number): number {
  return (minutosPorSemana / 60) * 5;
}

/**
 * Valor das horas extras: salário ÷ divisor × (1 + adicional) por hora, com
 * divisor = horas semanais × 5. Em minutos: salário × minutos × (100 + adicional) ÷ (minutos por semana × 5 × 100).
 */
export function valorHorasExtras(salario: Centavos, minutos: number, minutosPorSemana: number, adicionalPercentual: string): Centavos {
  if (minutos <= 0) return 0;
  const adicional = decimalParaFracao(adicionalPercentual);
  const num = BigInt(salario) * BigInt(minutos) * (100n * adicional.den + adicional.num);
  const den = BigInt(minutosPorSemana) * 5n * 100n * adicional.den;
  return Number(dividirArredondando(num, den));
}

/** Dias úteis (segunda a sábado, fora feriados) e de descanso (domingos e feriados) do mês. */
export function diasDoMesParaRepouso(ano: number, mes: number, ehFeriado: (data: DataISO) => boolean): { uteis: number; descanso: number } {
  let uteis = 0;
  let descanso = 0;
  for (let dia = 1; dia <= diasNoMes(ano, mes); dia++) {
    const data = formatarISO({ ano, mes, dia });
    if (diaDaSemana(data) === 0 || ehFeriado(data)) descanso++;
    else uteis++;
  }
  return { uteis, descanso };
}

/** Reflexo das horas extras no repouso remunerado (Súmula 172 do TST). */
export function repousoSobreHorasExtras(valorHorasExtras: Centavos, uteis: number, descanso: number): Centavos {
  if (valorHorasExtras <= 0 || uteis <= 0) return 0;
  return Number(dividirArredondando(BigInt(valorHorasExtras) * BigInt(descanso), BigInt(uteis)));
}

/** Desconto de dias (falta, repouso perdido, suspensão): salário ÷ 30 por dia. */
export function descontoDeDias(salario: Centavos, dias: number, mesComercialDias: number): Centavos {
  if (dias <= 0) return 0;
  return Number(dividirArredondando(BigInt(salario) * BigInt(dias), BigInt(mesComercialDias)));
}

/**
 * Repousos perdidos: o domingo da semana de cada falta sem justificativa,
 * uma vez por semana (Lei nº 605/1949, art. 6º).
 */
export function repousosPerdidos(faltas: DataISO[], regras: RegrasFaltas): DataISO[] {
  if (!regras.falta_injustificada.perde_repouso_da_semana) return [];
  const domingos = new Set(faltas.map((f) => somarDias(f, (7 - diaDaSemana(f)) % 7)));
  return [...domingos].sort(compararDatas);
}

/** Vale-transporte: o empregado paga até 6% do salário-base; a empresa, o resto. */
export function descontoValeTransporte(salarioBase: Centavos, custo: Centavos, percentual: string): Centavos {
  return Math.min(custo, aplicarPercentual(salarioBase, percentual));
}

/** Quem opta pelo vale: só compensa quando a passagem custa mais que o desconto de 6%. */
export function optaPeloValeTransporte(salario: Centavos, custoMensal: Centavos, percentual: string): boolean {
  return custoMensal > aplicarPercentual(salario, percentual);
}
