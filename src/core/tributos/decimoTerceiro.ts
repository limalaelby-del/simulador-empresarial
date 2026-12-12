/**
 * 13º salário (Leis nº 4.090/1962 e 4.749/1965): primeira parcela até 30/11,
 * sem descontos; segunda até 20/12, com INSS e IRRF sobre o total, calculados
 * em separado do salário. Regras em data/legislacao/clt.json.
 */

import { compararDatas, diasNoMes, diferencaEmDias, formatarISO, type DataISO } from '../datas/data';
import { aplicarPercentual, dividirArredondando, type Centavos } from '../dinheiro/dinheiro';
import { calcularIrrf, type VigenciaInss, type VigenciaIrrf } from './proLabore';
import { inssDoEmpregado, lerFracao, type VigenciaFgts } from './folha';
import type { RegraDiaNaoUtil } from '../tempo/calendario';

export interface RegrasDecimoTerceiro {
  avos_por_ano: number;
  dias_minimos_no_mes_para_contar_avo: number;
  primeira_parcela: { fracao_da_remuneracao: string; ate: { mes: number; dia: number } };
  segunda_parcela: { ate: { mes: number; dia: number } };
  regra_dia_nao_util: RegraDiaNaoUtil;
  recolhimento_inss_irrf: { mes: number; dia: number };
}

function maisTarde(a: DataISO, b: DataISO): DataISO {
  return compararDatas(a, b) >= 0 ? a : b;
}

function maisCedo(a: DataISO, b: DataISO): DataISO {
  return compararDatas(a, b) <= 0 ? a : b;
}

/** Avos de 13º no ano: cada mês com 15 dias ou mais de contrato conta 1/12. */
export function avosDeDecimoTerceiro(admissao: DataISO, fim: DataISO, ano: number, regras: Pick<RegrasDecimoTerceiro, 'avos_por_ano' | 'dias_minimos_no_mes_para_contar_avo'>): number {
  let avos = 0;
  for (let mes = 1; mes <= 12; mes++) {
    const inicio = maisTarde(formatarISO({ ano, mes, dia: 1 }), admissao);
    const ultimo = maisCedo(formatarISO({ ano, mes, dia: diasNoMes(ano, mes) }), fim);
    if (compararDatas(inicio, ultimo) > 0) continue;
    if (diferencaEmDias(inicio, ultimo) + 1 >= regras.dias_minimos_no_mes_para_contar_avo) avos++;
  }
  return Math.min(avos, regras.avos_por_ano);
}

/** 13º do ano inteiro (até dezembro): salário × avos ÷ 12. */
export function decimoTerceiroDoAno(salario: Centavos, avos: number, regras: RegrasDecimoTerceiro): Centavos {
  return Number(dividirArredondando(BigInt(salario) * BigInt(avos), BigInt(regras.avos_por_ano)));
}

/** Primeira parcela: metade do 13º esperado no ano, sem INSS nem IRRF. */
export function primeiraParcela(salario: Centavos, avos: number, regras: RegrasDecimoTerceiro): Centavos {
  const f = lerFracao(regras.primeira_parcela.fracao_da_remuneracao);
  return Number(dividirArredondando(BigInt(decimoTerceiroDoAno(salario, avos, regras)) * f.num, f.den));
}

export interface SegundaParcela {
  total: Centavos;
  primeira: Centavos;
  inss: Centavos;
  irrf: Centavos;
  /** O que o funcionário recebe agora: total − 1ª parcela − INSS − IRRF. */
  liquido: Centavos;
  /** FGTS desta parcela (o da 1ª foi depositado em novembro). */
  fgts: Centavos;
}

export function segundaParcela(
  entrada: { salario: Centavos; avos: number; primeira: Centavos; dependentes?: number },
  tabelas: { inss: VigenciaInss; irrf: VigenciaIrrf; fgts: VigenciaFgts; decimo: RegrasDecimoTerceiro },
): SegundaParcela {
  const total = decimoTerceiroDoAno(entrada.salario, entrada.avos, tabelas.decimo);
  const inss = total > 0 ? inssDoEmpregado(total, tabelas.inss) : 0;
  const irrf = total > 0 ? calcularIrrf({ rendimento: total, inssRetido: inss, dependentes: entrada.dependentes ?? 0 }, tabelas.irrf).imposto : 0;
  const restante = Math.max(0, total - entrada.primeira);
  return {
    total,
    primeira: entrada.primeira,
    inss,
    irrf,
    liquido: restante - inss - irrf,
    fgts: aplicarPercentual(restante, tabelas.fgts.aliquota_deposito_mensal),
  };
}
