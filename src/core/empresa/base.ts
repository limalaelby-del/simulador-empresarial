/**
 * Peças comuns aos módulos da empresa: competências ("AAAA-MM"), tabelas da
 * folha na data e o lançamento no livro caixa.
 */

import { diasNoMes, formatarISO, lerData, type DataISO } from '../datas/data';
import type { Centavos } from '../dinheiro/dinheiro';
import { vigenciaEm } from '../legislacao/tabelas';
import { ESCALA_DA_EMPRESA } from '../config/jogo';
import { minutosTrabalhadosPorSemana } from '../trabalho/escala';
import type { CategoriaLancamento, ContextoEmpresa, EstadoEmpresa, Lancamento } from './tipos';

// ---- competências -----------------------------------------------------------

export function competenciaDe(data: DataISO): string {
  return data.slice(0, 7);
}

export function proximaCompetencia(competencia: string): string {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, '0')}`;
}

export function primeiroDia(competencia: string): DataISO {
  return `${competencia}-01`;
}

/** O dia `dia` da competência (ou o último, se o mês for mais curto). */
export function diaDaCompetencia(competencia: string, dia: number): DataISO {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  return formatarISO({ ano, mes, dia: Math.min(dia, diasNoMes(ano, mes)) });
}

export function ultimoDiaDaCompetencia(competencia: string): DataISO {
  return diaDaCompetencia(competencia, 31);
}

/** Último dia do mês com expediente bancário. */
export function ultimoDiaBancario(competencia: string, ctx: ContextoEmpresa): DataISO {
  const { ano, mes } = lerData(primeiroDia(competencia));
  return ctx.calendario.ajustarVencimento(formatarISO({ ano, mes, dia: diasNoMes(ano, mes) }), 'antecipa');
}

export function nomeDaCompetencia(competencia: string): string {
  return `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`;
}

// ---- tabelas ----------------------------------------------------------------

export function tabelasDaFolha(data: DataISO, ctx: ContextoEmpresa) {
  return {
    inss: vigenciaEm(ctx.legislacao.inss, data).vigencia,
    irrf: vigenciaEm(ctx.legislacao.irrf, data).vigencia,
    fgts: vigenciaEm(ctx.legislacao.fgts, data).vigencia,
    clt: vigenciaEm(ctx.legislacao.clt, data).vigencia,
    jornada: vigenciaEm(ctx.legislacao.jornada, data).vigencia,
  };
}

export type TabelasDaFolha = ReturnType<typeof tabelasDaFolha>;

/** Minutos de trabalho por semana no contrato (a escala da empresa: base do divisor de horas). */
export function minutosContratuaisPorSemana(): number {
  return minutosTrabalhadosPorSemana(ESCALA_DA_EMPRESA);
}

// ---- livro caixa --------------------------------------------------------------

export function lancar(
  empresa: EstadoEmpresa,
  data: DataISO,
  descricao: string,
  valor: Centavos,
  categoria: CategoriaLancamento,
): EstadoEmpresa {
  const saldo = empresa.saldo + valor;
  const lancamento: Lancamento = { id: empresa.proximoLancamento, data, descricao, valor, categoria, saldoApos: saldo };
  return { ...empresa, saldo, extrato: [...empresa.extrato, lancamento], proximoLancamento: empresa.proximoLancamento + 1 };
}
