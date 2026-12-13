/**
 * Folha da empresa: a folha mensal de cada funcionário (salário pelos dias,
 * horas extras com o reflexo no repouso, faltas, suspensão, vale-transporte e
 * o INSS somado às férias pagas no mês), as guias (salários, FGTS e DARF), o
 * 13º em duas parcelas e a compra do vale-transporte.
 */

import { compararDatas, diasNoMes, formatarISO, lerData, type DataISO } from '../datas/data';
import { aplicarPercentual, formatarReais, reaisParaCentavos, type Centavos } from '../dinheiro/dinheiro';
import { diasDeFeriasNoMes, diasDeSuspensaoNoMes, faltasNoMes, minutosDeAtrasoNoMes } from '../rh/equipe';
import type { Desligamento, FeriasProgramadas, FolhaMensal, Funcionario, ItemDecimo, ItemFolha, ParcelaDecimo } from '../rh/tipos';
import { avosDeDecimoTerceiro, primeiraParcela, segundaParcela } from '../tributos/decimoTerceiro';
import { calcularIrrf } from '../tributos/proLabore';
import { diasNoMesDeAdmissao, inssDoEmpregado, salarioProporcional } from '../tributos/folha';
import {
  descontoDeDias,
  descontoValeTransporte,
  diasDoMesParaRepouso,
  optaPeloValeTransporte,
  repousoSobreHorasExtras,
  repousosPerdidos,
  valorHorasExtras,
} from '../tributos/remuneracao';
import {
  competenciaDe,
  diaDaCompetencia,
  minutosContratuaisPorSemana,
  nomeDaCompetencia,
  primeiroDia,
  proximaCompetencia,
  tabelasDaFolha,
  ultimoDiaDaCompetencia,
  type TabelasDaFolha,
} from './base';
import type { ContaAPagar, ContextoEmpresa, EstadoEmpresa, EventoEmpresa } from './tipos';

// ---- quem conta na competência -----------------------------------------------------

/** Funcionários atuais e os que saíram a partir do mês (as férias deles também entram nas guias). */
function pessoasDaCompetencia(empresa: EstadoEmpresa, competencia: string): Funcionario[] {
  const inicio = primeiroDia(competencia);
  const saidas = empresa.rh.desligamentos.filter((d) => compararDatas(d.calculo.ultimoDia, inicio) >= 0).map((d) => d.funcionario);
  return [...empresa.rh.funcionarios, ...saidas];
}

export function feriasPagasNaCompetencia(f: Funcionario, competencia: string): FeriasProgramadas[] {
  return f.ferias.filter((x) => competenciaDe(x.pagamento) === competencia);
}

export function rescisoesDaCompetencia(empresa: EstadoEmpresa, competencia: string): Desligamento[] {
  return empresa.rh.desligamentos.filter((d) => competenciaDe(d.calculo.ultimoDia) === competencia);
}

// ---- 13º ---------------------------------------------------------------------------

export function idContaDecimo(ano: number, parte: 1 | 2 | 'darf'): string {
  return `13:${ano}:${parte}`;
}

function parcelaPaga(empresa: EstadoEmpresa, ano: number, parcela: 1 | 2): boolean {
  const conta = empresa.contas.find((c) => c.id === idContaDecimo(ano, parcela));
  return conta !== undefined && conta.pagaEm !== null;
}

/** 13º já pago a cada funcionário, por ano (soma das parcelas pagas). */
export function decimoPagoDe(empresa: EstadoEmpresa, funcionarioId: number): Record<number, Centavos> {
  const pagos: Record<number, Centavos> = {};
  for (const p of empresa.rh.decimos) {
    if (!parcelaPaga(empresa, p.ano, p.parcela)) continue;
    const item = p.itens.find((i) => i.funcionarioId === funcionarioId);
    if (item) pagos[p.ano] = (pagos[p.ano] ?? 0) + item.bruto;
  }
  return pagos;
}

function vencimentoDecimo(ano: number, parcela: 1 | 2, ctx: ContextoEmpresa): DataISO {
  const regras = tabelasDaFolha(`${ano}-01-01`, ctx).clt.decimo_terceiro;
  const ate = parcela === 1 ? regras.primeira_parcela.ate : regras.segunda_parcela.ate;
  return ctx.calendario.ajustarVencimento(formatarISO({ ano, mes: ate.mes, dia: ate.dia }), regras.regra_dia_nao_util);
}

function calcularParcela(empresa: EstadoEmpresa, ano: number, parcela: 1 | 2, data: DataISO, ctx: ContextoEmpresa): ParcelaDecimo {
  const tabelas = tabelasDaFolha(data, ctx);
  const regras = tabelas.clt.decimo_terceiro;
  const anterior = empresa.rh.decimos.find((p) => p.ano === ano && p.parcela === 1);
  const primeiraPaga = parcela === 2 && anterior && parcelaPaga(empresa, ano, 1) ? anterior : null;
  const itens: ItemDecimo[] = [];
  for (const f of empresa.rh.funcionarios) {
    if (compararDatas(f.admissao, data) > 0) continue;
    const avos = avosDeDecimoTerceiro(f.admissao, `${ano}-12-31`, ano, regras);
    if (avos === 0) continue;
    if (parcela === 1) {
      const bruto = primeiraParcela(f.salario, avos, regras);
      const fgts = aplicarPercentual(bruto, tabelas.fgts.aliquota_deposito_mensal);
      itens.push({ funcionarioId: f.id, nome: f.nome, avos, bruto, inss: 0, irrf: 0, liquido: bruto, fgts });
    } else {
      const primeira = primeiraPaga?.itens.find((i) => i.funcionarioId === f.id)?.bruto ?? 0;
      const s = segundaParcela({ salario: f.salario, avos, primeira }, { ...tabelas, decimo: regras });
      itens.push({ funcionarioId: f.id, nome: f.nome, avos, bruto: s.total - primeira, inss: s.inss, irrf: s.irrf, liquido: s.liquido, fgts: s.fgts });
    }
  }
  return { ano, parcela, itens };
}

function contasDaParcela(p: ParcelaDecimo, ctx: ContextoEmpresa): ContaAPagar[] {
  const soma = (campo: 'bruto' | 'inss' | 'irrf' | 'liquido') => p.itens.reduce((s, i) => s + i[campo], 0);
  const pessoas = `${p.itens.length} ${p.itens.length === 1 ? 'pessoa' : 'pessoas'}`;
  const vencimento = vencimentoDecimo(p.ano, p.parcela, ctx);
  const competencia = competenciaDe(vencimento);
  if (p.itens.length === 0) return [];
  const contas: ContaAPagar[] = [
    {
      id: idContaDecimo(p.ano, p.parcela),
      descricao: `13º salário ${p.ano}: ${p.parcela}ª parcela (${pessoas})`,
      categoria: 'salarios',
      competencia,
      vencimento,
      valor: soma('liquido'),
      pagaEm: null,
      detalhe:
        p.parcela === 1
          ? `Metade do 13º do ano, sem descontos: ${formatarReais(soma('bruto'))}`
          : `13º restante ${formatarReais(soma('bruto'))} − INSS ${formatarReais(soma('inss'))} − IRRF ${formatarReais(soma('irrf'))}`,
      base: soma('bruto'),
    },
  ];
  const retencoes = soma('inss') + soma('irrf');
  if (p.parcela === 2 && retencoes > 0) {
    contas.push({
      id: idContaDecimo(p.ano, 'darf'),
      descricao: `DARF do 13º ${p.ano}: INSS e IRRF`,
      categoria: 'tributos',
      competencia,
      vencimento,
      valor: retencoes,
      pagaEm: null,
      detalhe: `INSS ${formatarReais(soma('inss'))} + IRRF ${formatarReais(soma('irrf'))} (recolhidos à parte do salário)`,
    });
  }
  return contas;
}

/**
 * Cria e mantém em dia as parcelas do 13º: a 1ª aparece em novembro (vence
 * até 30/11) e a 2ª em dezembro (até 20/12, com o DARF do INSS e do IRRF).
 * Enquanto não vence nem é paga, a parcela acompanha contratações e saídas.
 */
export function atualizarDecimos(empresaInicial: EstadoEmpresa, data: DataISO, ctx: ContextoEmpresa): { empresa: EstadoEmpresa; eventos: EventoEmpresa[] } {
  let empresa = empresaInicial;
  const eventos: EventoEmpresa[] = [];
  const { ano, mes } = lerData(data);
  const regras = tabelasDaFolha(data, ctx).clt.decimo_terceiro;
  for (const parcela of [1, 2] as const) {
    const mesDaParcela = parcela === 1 ? regras.primeira_parcela.ate.mes : regras.segunda_parcela.ate.mes;
    if (mes < mesDaParcela) continue;
    const existente = empresa.rh.decimos.find((p) => p.ano === ano && p.parcela === parcela);
    if (existente && (parcelaPaga(empresa, ano, parcela) || compararDatas(data, vencimentoDecimo(ano, parcela, ctx)) > 0)) continue;
    const nova = calcularParcela(empresa, ano, parcela, data, ctx);
    if (existente && JSON.stringify(existente) === JSON.stringify(nova)) continue;
    const ids = new Set([idContaDecimo(ano, parcela), ...(parcela === 2 ? [idContaDecimo(ano, 'darf')] : [])]);
    empresa = {
      ...empresa,
      rh: { ...empresa.rh, decimos: [...empresa.rh.decimos.filter((p) => p !== existente), nova] },
      contas: [...empresa.contas.filter((c) => !ids.has(c.id)), ...contasDaParcela(nova, ctx)],
    };
    if (!existente && nova.itens.length > 0) eventos.push({ tipo: 'decimo_terceiro', data, parcela: nova });
  }
  return { empresa, eventos };
}

/** Parcelas do 13º pagas na competência (a 1ª em novembro, a 2ª em dezembro). */
function decimosDaCompetencia(empresa: EstadoEmpresa, competencia: string, ctx: ContextoEmpresa): ParcelaDecimo[] {
  return empresa.rh.decimos.filter((p) => parcelaPaga(empresa, p.ano, p.parcela) && competenciaDe(vencimentoDecimo(p.ano, p.parcela, ctx)) === competencia);
}

// ---- vale-transporte -------------------------------------------------------------------

export function diasDeExpedienteNoMes(competencia: string, ctx: ContextoEmpresa): number {
  const { ano, mes } = lerData(primeiroDia(competencia));
  let n = 0;
  for (let dia = 1; dia <= diasNoMes(ano, mes); dia++) if (ctx.calendario.ehDiaDeExpediente(formatarISO({ ano, mes, dia }))) n++;
  return n;
}

/** Custo do vale-transporte do mês para um funcionário: 2 passagens por dia de expediente. */
export function custoValeTransporte(empresa: EstadoEmpresa, competencia: string, ctx: ContextoEmpresa): Centavos {
  const cidade = ctx.economia.cidades.find((c) => c.id === empresa.dados.cidade);
  if (!cidade) return 0;
  return reaisParaCentavos(cidade.tarifa_transporte) * 2 * diasDeExpedienteNoMes(competencia, ctx);
}

/**
 * Compra o vale-transporte do mês (no 1º dia útil) para quem já estava na
 * equipe e opta por ele: só compensa quando a passagem passa de 6% do salário.
 */
export function comprarValeTransporte(empresa: EstadoEmpresa, competencia: string, ctx: ContextoEmpresa): EstadoEmpresa {
  if (empresa.rh.valesTransporte.some((v) => v.competencia === competencia)) return empresa;
  const custo = custoValeTransporte(empresa, competencia, ctx);
  const percentual = tabelasDaFolha(primeiroDia(competencia), ctx).clt.vale_transporte.desconto_maximo_percentual_salario_base;
  const itens = empresa.rh.funcionarios
    .filter((f) => compararDatas(f.admissao, primeiroDia(competencia)) < 0 && optaPeloValeTransporte(f.salario, custo, percentual))
    .map((f) => ({ funcionarioId: f.id, valor: custo }));
  if (itens.length === 0) return empresa;
  const total = itens.reduce((s, i) => s + i.valor, 0);
  const conta: ContaAPagar = {
    id: `${competencia}:vale_transporte`,
    descricao: `Vale-transporte ${nomeDaCompetencia(competencia)} (${itens.length} ${itens.length === 1 ? 'pessoa' : 'pessoas'})`,
    categoria: 'beneficios',
    competencia,
    vencimento: ctx.calendario.ajustarVencimento(primeiroDia(competencia), 'prorroga'),
    valor: total,
    pagaEm: null,
    detalhe: `${formatarReais(custo)} por pessoa (2 passagens × ${diasDeExpedienteNoMes(competencia, ctx)} dias); até ${percentual}% do salário é descontado na folha`,
  };
  return {
    ...empresa,
    rh: { ...empresa.rh, valesTransporte: [...empresa.rh.valesTransporte, { competencia, itens }] },
    contas: [...empresa.contas, conta],
  };
}

// ---- horas extras -------------------------------------------------------------------------

/**
 * Estimativa do custo de um mês de horas extras para a equipe atual: valor das horas
 * (com o adicional) em todos os dias de expediente, mais o reflexo no repouso e o FGTS.
 * Quem cumpre aviso dado pela empresa não faz horas extras.
 */
export function custoMensalDeHorasExtras(empresa: EstadoEmpresa, minutosPorDia: number, competencia: string, ctx: ContextoEmpresa): Centavos {
  if (minutosPorDia <= 0) return 0;
  const tabelas = tabelasDaFolha(primeiroDia(competencia), ctx);
  const { ano, mes } = lerData(primeiroDia(competencia));
  const minutos = minutosPorDia * diasDeExpedienteNoMes(competencia, ctx);
  const repouso = diasDoMesParaRepouso(ano, mes, (d) => !ctx.calendario.ehDiaUtilTrabalhista(d));
  return empresa.rh.funcionarios
    .filter((f) => f.aviso?.modalidade !== 'sem_justa_causa')
    .reduce((s, f) => {
      const he = valorHorasExtras(f.salario, minutos, minutosContratuaisPorSemana(), tabelas.jornada.adicional_hora_extra);
      const bruto = he + repousoSobreHorasExtras(he, repouso.uteis, repouso.descanso);
      return s + bruto + aplicarPercentual(bruto, tabelas.fgts.aliquota_deposito_mensal);
    }, 0);
}

// ---- folha mensal -----------------------------------------------------------------------

/** Dias de salário no mês: proporcional na admissão; com férias, os dias fora delas (no máximo 30). */
function diasDeSalario(f: Funcionario, competencia: string, tabelas: TabelasDaFolha): number {
  const mesComercial = tabelas.clt.mes_comercial_dias;
  if (competenciaDe(f.admissao) === competencia) return diasNoMesDeAdmissao(lerData(f.admissao).dia, tabelas.clt);
  const ferias = diasDeFeriasNoMes(f, competencia);
  if (ferias === 0) return mesComercial;
  const { ano, mes } = lerData(primeiroDia(competencia));
  return Math.max(0, Math.min(mesComercial, diasNoMes(ano, mes) - ferias));
}

export function itemDaFolha(f: Funcionario, competencia: string, tabelas: TabelasDaFolha, ctx: ContextoEmpresa, valeTransporte: Centavos = 0): ItemFolha {
  const { clt } = tabelas;
  const { ano, mes } = lerData(primeiroDia(competencia));
  const semana = minutosContratuaisPorSemana();
  const dias = diasDeSalario(f, competencia, tabelas);
  const salarioBase = salarioProporcional(f.salario, dias, clt);

  // Horas extras do mês e o reflexo no repouso (domingos e feriados).
  const horasExtras = valorHorasExtras(f.salario, f.minutosExtras, semana, tabelas.jornada.adicional_hora_extra);
  const repouso = diasDoMesParaRepouso(ano, mes, (d) => !ctx.calendario.ehDiaUtilTrabalhista(d));
  const dsr = repousoSobreHorasExtras(horasExtras, repouso.uteis, repouso.descanso);

  // Faltas (com o domingo da semana), suspensão e atrasos acima da tolerância.
  const faltas = faltasNoMes(f, competencia);
  const diasDescontados = faltas.length * clt.faltas.falta_injustificada.desconto_dias + repousosPerdidos(faltas, clt.faltas).length + diasDeSuspensaoNoMes(f, competencia);
  const atraso = minutosDeAtrasoNoMes(f, competencia, clt.faltas.atrasos.tolerancia_minutos_diarios);
  const descontos = Math.min(salarioBase, descontoDeDias(f.salario, diasDescontados, clt.mes_comercial_dias) + valorHorasExtras(f.salario, atraso, semana, '0'));

  const bruto = salarioBase + horasExtras + dsr - descontos;
  // Férias pagas no mês: o INSS incide sobre a soma, descontado o que o recibo já reteve.
  const ferias = feriasPagasNaCompetencia(f, competencia);
  const baseInssFerias = ferias.reduce((s, x) => s + x.recibo.baseInss, 0);
  const inssFerias = ferias.reduce((s, x) => s + x.recibo.inss, 0);
  const inssTotal = bruto + baseInssFerias > 0 ? inssDoEmpregado(bruto + baseInssFerias, tabelas.inss) : 0;
  const inss = Math.max(0, inssTotal - inssFerias);
  const irrf = bruto > 0 ? calcularIrrf({ rendimento: bruto, inssRetido: inss, dependentes: 0 }, tabelas.irrf).imposto : 0;
  const vt = valeTransporte > 0 ? descontoValeTransporte(salarioBase, valeTransporte, clt.vale_transporte.desconto_maximo_percentual_salario_base) : 0;
  const item: ItemFolha = {
    funcionarioId: f.id,
    nome: f.nome,
    dias,
    bruto,
    inss,
    irrf,
    liquido: bruto - inss - irrf - vt,
    fgts: aplicarPercentual(bruto, tabelas.fgts.aliquota_deposito_mensal),
    salarioBase,
  };
  if (f.minutosExtras > 0) Object.assign(item, { minutosExtras: f.minutosExtras, horasExtras, dsr });
  if (descontos > 0) item.descontos = descontos;
  if (vt > 0) item.valeTransporte = vt;
  if (baseInssFerias > 0) item.baseInssFerias = baseInssFerias;
  return item;
}

/** Folha dos empregados na competência. */
export function calcularFolha(empresa: EstadoEmpresa, competencia: string, ctx: ContextoEmpresa): FolhaMensal {
  const tabelas = tabelasDaFolha(primeiroDia(competencia), ctx);
  const ultimo = ultimoDiaDaCompetencia(competencia);
  const vt = empresa.rh.valesTransporte.find((v) => v.competencia === competencia);
  const itens = empresa.rh.funcionarios
    .filter((f) => compararDatas(f.admissao, ultimo) <= 0)
    .map((f) => itemDaFolha(f, competencia, tabelas, ctx, vt?.itens.find((i) => i.funcionarioId === f.id)?.valor ?? 0));
  return { competencia, itens };
}

/**
 * Contas da folha: salários líquidos até o 5º dia útil do mês seguinte, FGTS
 * no dia 20 (folha, férias e 13º pagos no mês) e INSS/IRRF retidos (folha,
 * férias e rescisões) somados ao DARF do pró-labore.
 */
export function contasDaFolha(empresa: EstadoEmpresa, folha: FolhaMensal, ctx: ContextoEmpresa): ContaAPagar[] {
  const contas = empresa.contas;
  const { competencia } = folha;
  const rescisoes = rescisoesDaCompetencia(empresa, competencia);
  const ferias = pessoasDaCompetencia(empresa, competencia).flatMap((f) => feriasPagasNaCompetencia(f, competencia));
  const decimos = decimosDaCompetencia(empresa, competencia, ctx);
  if (folha.itens.length === 0 && rescisoes.length === 0 && ferias.length === 0 && decimos.length === 0) return contas;
  const nome = nomeDaCompetencia(competencia);
  const tabelas = tabelasDaFolha(primeiroDia(competencia), ctx);
  const proxima = proximaCompetencia(competencia);
  const { ano, mes } = lerData(primeiroDia(proxima));
  const regraSalario = tabelas.clt.pagamento_salario;
  const quintoDiaUtil = ctx.calendario.enesimoDiaUtil(ano, mes, regraSalario.dia_util_do_mes_seguinte);
  const soma = (campo: 'bruto' | 'inss' | 'irrf' | 'liquido' | 'fgts') => folha.itens.reduce((s, i) => s + i[campo], 0);
  const vt = folha.itens.reduce((s, i) => s + (i.valeTransporte ?? 0), 0);
  const novas: ContaAPagar[] = [];
  if (folha.itens.length > 0) {
    novas.push({
      id: `${competencia}:salarios`,
      descricao: `Salários ${nome} (líquido, ${folha.itens.length} ${folha.itens.length === 1 ? 'pessoa' : 'pessoas'})`,
      categoria: 'salarios',
      competencia,
      vencimento: ctx.calendario.ajustarVencimento(quintoDiaUtil, regraSalario.regra_dia_sem_banco),
      valor: soma('liquido'),
      pagaEm: null,
      detalhe: `Bruto ${formatarReais(soma('bruto'))} − INSS ${formatarReais(soma('inss'))} − IRRF ${formatarReais(soma('irrf'))}${vt > 0 ? ` − vale-transporte ${formatarReais(vt)}` : ''}`,
      base: soma('bruto'),
    });
  }
  const fgtsFerias = ferias.reduce((s, x) => s + x.recibo.fgts, 0);
  const fgtsDecimo = decimos.reduce((s, p) => s + p.itens.reduce((t, i) => t + i.fgts, 0), 0);
  const fgts = soma('fgts') + fgtsFerias + fgtsDecimo;
  if (fgts > 0) {
    const partes = [`salários ${formatarReais(soma('fgts'))}`];
    if (fgtsFerias > 0) partes.push(`férias ${formatarReais(fgtsFerias)}`);
    if (fgtsDecimo > 0) partes.push(`13º ${formatarReais(fgtsDecimo)}`);
    novas.push({
      id: `${competencia}:fgts`,
      descricao: `FGTS ${nome} (8% da remuneração)`,
      categoria: 'encargos',
      competencia,
      vencimento: ctx.calendario.ajustarVencimento(
        diaDaCompetencia(proxima, tabelas.fgts.vencimento.dia_do_mes_seguinte),
        tabelas.fgts.vencimento.regra_dia_nao_util,
      ),
      valor: fgts,
      pagaEm: null,
      detalhe: partes.join(' + '),
    });
  }
  // INSS e IRRF dos empregados (folha, férias e rescisões do mês) vão no mesmo DARF da DCTFWeb que o do pró-labore.
  const inssRetido = soma('inss') + rescisoes.reduce((s, d) => s + d.calculo.inss, 0) + ferias.reduce((s, x) => s + x.recibo.inss, 0);
  const irrfRetido = soma('irrf') + rescisoes.reduce((s, d) => s + d.calculo.irrf, 0) + ferias.reduce((s, x) => s + x.recibo.irrf, 0);
  const retencoes = inssRetido + irrfRetido;
  const idDarf = `${competencia}:darf_pro_labore`;
  const darf = contas.find((c) => c.id === idDarf);
  const detalheEmpregados = `empregados: INSS ${formatarReais(inssRetido)} + IRRF ${formatarReais(irrfRetido)}`;
  let restantes = contas;
  if (retencoes > 0) {
    const regra = tabelas.inss.contribuinte_individual_pro_labore.recolhimento;
    const juntado: ContaAPagar = darf
      ? {
          ...darf,
          descricao: `DARF ${nome}: INSS e IRRF (pró-labore e salários)`,
          valor: darf.valor + retencoes,
          detalhe: `pró-labore: ${darf.detalhe ?? formatarReais(darf.valor)}; ${detalheEmpregados}`,
        }
      : {
          id: idDarf,
          descricao: `DARF ${nome}: INSS e IRRF dos salários`,
          categoria: 'tributos',
          competencia,
          vencimento: ctx.calendario.ajustarVencimento(diaDaCompetencia(proxima, regra.dia_do_mes_seguinte), regra.regra_dia_nao_util),
          valor: retencoes,
          pagaEm: null,
          detalhe: detalheEmpregados,
        };
    restantes = darf ? contas.map((c) => (c.id === idDarf ? juntado : c)) : [...contas, juntado];
  }
  return [...restantes, ...novas];
}

// ---- Fator R ----------------------------------------------------------------------------

/**
 * Parte das rescisões que conta como folha no Fator R: saldo de salário, 13º
 * e o FGTS do mês. Indenizações (aviso indenizado, férias indenizadas, art.
 * 479) e a multa do FGTS ficam de fora (A VALIDAR, D-041).
 */
function remuneracaoDasRescisoes(rescisoes: Desligamento[]): Centavos {
  return rescisoes.reduce(
    (s, d) => s + d.calculo.verbas.filter((v) => v.grupo === 'saldo_salario' || v.grupo === 'decimo_terceiro').reduce((t, v) => t + v.valor, 0) + d.calculo.fgtsRescisorio,
    0,
  );
}

/**
 * Folha do Fator R na competência: pró-labore + salários + FGTS, férias
 * gozadas com 1/3 (o abono vendido não entra) e o 13º pagos no mês, e a parte
 * remuneratória das rescisões. A CPP do Simples está no DAS e não conta.
 * Saves antigos não guardam o bruto do pró-labore: usa o atual.
 */
export function folhaDoFatorR(empresa: EstadoEmpresa, competencia: string, folha: FolhaMensal | null, ctx: ContextoEmpresa): Centavos {
  const conta = empresa.contas.find((c) => c.id === `${competencia}:pro_labore`);
  const proLabore = conta ? (conta.base ?? empresa.dados.proLabore) : 0;
  const empregados = folha ? folha.itens.reduce((s, i) => s + i.bruto + i.fgts, 0) : 0;
  const ferias = pessoasDaCompetencia(empresa, competencia)
    .flatMap((f) => feriasPagasNaCompetencia(f, competencia))
    .reduce((s, x) => s + x.recibo.ferias + x.recibo.terco + x.recibo.dobra + x.recibo.fgts, 0);
  const decimos = decimosDaCompetencia(empresa, competencia, ctx).reduce((s, p) => s + p.itens.reduce((t, i) => t + i.bruto + i.fgts, 0), 0);
  return proLabore + empregados + ferias + decimos + remuneracaoDasRescisoes(rescisoesDaCompetencia(empresa, competencia));
}

// ---- FGTS do contrato -------------------------------------------------------------------

/** FGTS do contrato até a data (folhas fechadas, férias e 13º pagos): base da multa rescisória. */
export function fgtsDoContrato(empresa: EstadoEmpresa, funcionarioId: number, ate: DataISO): Centavos {
  const folhas = empresa.rh.folhas.reduce((s, folha) => s + folha.itens.filter((i) => i.funcionarioId === funcionarioId).reduce((t, i) => t + i.fgts, 0), 0);
  const f = empresa.rh.funcionarios.find((x) => x.id === funcionarioId);
  const ferias = f ? f.ferias.filter((x) => compararDatas(x.pagamento, ate) <= 0).reduce((s, x) => s + x.recibo.fgts, 0) : 0;
  const decimos = empresa.rh.decimos
    .filter((p) => parcelaPaga(empresa, p.ano, p.parcela))
    .reduce((s, p) => s + (p.itens.find((i) => i.funcionarioId === funcionarioId)?.fgts ?? 0), 0);
  return folhas + ferias + decimos;
}

/** FGTS das folhas que ainda vão fechar antes do mês do último dia (para estimar a multa do aviso trabalhado). */
export function fgtsAteOFim(empresa: EstadoEmpresa, f: Funcionario, ultimoDia: DataISO, ctx: ContextoEmpresa): Centavos {
  let total = fgtsDoContrato(empresa, f.id, ultimoDia);
  const fim = competenciaDe(ultimoDia);
  for (let c = empresa.ultimaCompetenciaGerada; c < fim; c = proximaCompetencia(c)) {
    if (competenciaDe(f.admissao) > c) continue;
    total += itemDaFolha({ ...f, minutosExtras: 0 }, c, tabelasDaFolha(primeiroDia(c), ctx), ctx).fgts;
  }
  return total;
}

