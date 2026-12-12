/**
 * Empresa do jogador: abertura, contas do mês, pagamentos automáticos,
 * fechamento mensal e pró-labore. Tudo determinístico e sem efeitos colaterais:
 * cada função recebe o estado e devolve um estado novo.
 */

import { compararDatas, diasNoMes, formatarISO, lerData, somarDias, type DataISO } from '../datas/data';
import { reaisParaCentavos, formatarReais, type Centavos } from '../dinheiro/dinheiro';
import { vigenciaEm } from '../legislacao/tabelas';
import { calcularProLabore, type CalculoProLabore } from '../tributos/proLabore';
import { apurarSimples } from '../tributos/simples';
import {
  criarComercial,
  processarDiaComercial,
  receitaDaCompetencia,
  recusarOportunidade,
  responderOportunidade,
  type ContextoComercial,
  type ResultadoProposta,
} from '../clientes/comercial';
import type { EstadoRng } from '../rng/rng';
import type {
  ApuracaoMensal,
  ContaAPagar,
  ContextoEmpresa,
  DadosEmpresa,
  EstadoEmpresa,
  EventoEmpresa,
  FechamentoMensal,
  Lancamento,
  CategoriaLancamento,
} from './tipos';

export const LIMITE_NOME = 60;

// ---- competências ("AAAA-MM") -------------------------------------------

export function competenciaDe(data: DataISO): string {
  return data.slice(0, 7);
}

export function proximaCompetencia(competencia: string): string {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, '0')}`;
}

function primeiroDia(competencia: string): DataISO {
  return `${competencia}-01`;
}

function diaDaCompetencia(competencia: string, dia: number): DataISO {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  return formatarISO({ ano, mes, dia: Math.min(dia, diasNoMes(ano, mes)) });
}

/** Último dia do mês com expediente bancário. */
function ultimoDiaBancario(competencia: string, ctx: ContextoEmpresa): DataISO {
  const { ano, mes } = lerData(primeiroDia(competencia));
  return ctx.calendario.ajustarVencimento(formatarISO({ ano, mes, dia: diasNoMes(ano, mes) }), 'antecipa');
}

export function nomeDaCompetencia(competencia: string): string {
  return `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`;
}

// ---- consultas às tabelas -----------------------------------------------

export function salarioMinimoEm(data: DataISO, ctx: ContextoEmpresa): Centavos {
  return reaisParaCentavos(vigenciaEm(ctx.legislacao.salarioMinimo, data).vigencia.valor_mensal);
}

export function calcularProLaboreEm(bruto: Centavos, data: DataISO, ctx: ContextoEmpresa): CalculoProLabore {
  const inss = vigenciaEm(ctx.legislacao.inss, data).vigencia;
  const irrf = vigenciaEm(ctx.legislacao.irrf, data).vigencia;
  return calcularProLabore(bruto, inss, irrf);
}

export function cidadePorId(id: string, ctx: ContextoEmpresa) {
  return ctx.economia.cidades.find((c) => c.id === id);
}

/** Valor mensal de cada despesa fixa para a cidade escolhida. */
export function despesasFixasDaCidade(cidadeId: string, ctx: ContextoEmpresa): { id: string; descricao: string; valor: Centavos }[] {
  const cidade = cidadePorId(cidadeId, ctx);
  if (!cidade) throw new RangeError(`Cidade desconhecida: ${cidadeId}`);
  const area = ctx.economia.inicial.sala.area_m2;
  return ctx.economia.despesas.map((d) => {
    const valor =
      d.calculo === 'fixo'
        ? reaisParaCentavos(d.valor ?? '0')
        : reaisParaCentavos(cidade[d.campo_cidade ?? 'aluguel_m2']) * area;
    return { id: d.id, descricao: d.descricao, valor };
  });
}

/** Quanto a empresa gasta por mês sem faturar nada: despesas fixas + pró-labore bruto. */
export function custoMensalFixo(cidadeId: string, proLabore: Centavos, ctx: ContextoEmpresa): Centavos {
  return despesasFixasDaCidade(cidadeId, ctx).reduce((soma, d) => soma + d.valor, proLabore);
}

/** Por quantos meses o saldo cobre o custo fixo (arredondado para baixo). */
export function mesesDeFolego(saldo: Centavos, custoMensal: Centavos): number {
  if (custoMensal <= 0) return Infinity;
  return Math.max(0, Math.floor(saldo / custoMensal));
}

// ---- validação da criação -----------------------------------------------

export type ErrosEmpresa = Partial<Record<keyof DadosEmpresa, string>>;

export function validarDadosEmpresa(dados: DadosEmpresa, data: DataISO, ctx: ContextoEmpresa): ErrosEmpresa {
  const erros: ErrosEmpresa = {};
  const razao = dados.razaoSocial.trim();
  const fantasia = dados.nomeFantasia.trim();
  if (razao.length < 3) erros.razaoSocial = 'Digite a razão social (pelo menos 3 letras).';
  else if (razao.length > LIMITE_NOME) erros.razaoSocial = `Use no máximo ${LIMITE_NOME} caracteres.`;
  if (fantasia.length < 2) erros.nomeFantasia = 'Digite o nome fantasia (pelo menos 2 letras).';
  else if (fantasia.length > LIMITE_NOME) erros.nomeFantasia = `Use no máximo ${LIMITE_NOME} caracteres.`;

  const segmento = ctx.economia.segmentos.find((s) => s.segmento === dados.segmento);
  if (!segmento?.disponivel) erros.segmento = 'Escolha um segmento disponível.';

  const tipos = vigenciaEm(ctx.legislacao.naturezas, data).vigencia.tipos;
  if (!tipos.some((t) => t.codigo === dados.naturezaJuridica)) erros.naturezaJuridica = 'Escolha o tipo de empresa.';

  if (!cidadePorId(dados.cidade, ctx)) erros.cidade = 'Escolha uma cidade.';

  const { simbolos, cores } = ctx.economia.inicial.logotipos;
  if (!simbolos.includes(dados.logotipo.simbolo) || !cores.some((c) => c.id === dados.logotipo.cor)) {
    erros.logotipo = 'Escolha um logotipo.';
  }

  if (!ctx.economia.inicial.capitais.some((c) => reaisParaCentavos(c.valor) === dados.capitalInicial)) {
    erros.capitalInicial = 'Escolha o capital inicial.';
  }
  if (!ctx.economia.inicial.objetivos.some((o) => o.id === dados.objetivo)) erros.objetivo = 'Escolha um objetivo.';

  const minimo = salarioMinimoEm(data, ctx);
  if (!Number.isInteger(dados.proLabore) || dados.proLabore < minimo) {
    erros.proLabore = `O pró-labore deve ser de pelo menos um salário mínimo (${formatarReais(minimo)}).`;
  }
  return erros;
}

// ---- livro caixa --------------------------------------------------------

function lancar(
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

// ---- contas do mês ------------------------------------------------------

function contasDoProLabore(
  competencia: string,
  proLabore: Centavos,
  ctx: ContextoEmpresa,
): ContaAPagar[] {
  const calculo = calcularProLaboreEm(proLabore, primeiroDia(competencia), ctx);
  const inss = vigenciaEm(ctx.legislacao.inss, primeiroDia(competencia)).vigencia;
  const regra = inss.contribuinte_individual_pro_labore.recolhimento;
  const proxima = proximaCompetencia(competencia);
  const vencimentoDarf = ctx.calendario.ajustarVencimento(diaDaCompetencia(proxima, regra.dia_do_mes_seguinte), regra.regra_dia_nao_util);
  const nome = nomeDaCompetencia(competencia);
  const contas: ContaAPagar[] = [
    {
      id: `${competencia}:pro_labore`,
      descricao: `Pró-labore ${nome} (líquido)`,
      categoria: 'pro_labore',
      competencia,
      vencimento: ultimoDiaBancario(competencia, ctx),
      valor: calculo.liquido,
      pagaEm: null,
      detalhe: `Bruto ${formatarReais(calculo.bruto)} − INSS ${formatarReais(calculo.inss)} − IRRF ${formatarReais(calculo.irrf.imposto)}`,
      base: calculo.bruto,
    },
  ];
  if (calculo.retencoes > 0) {
    contas.push({
      id: `${competencia}:darf_pro_labore`,
      descricao: `DARF ${nome}: INSS e IRRF do pró-labore`,
      categoria: 'tributos',
      competencia,
      vencimento: vencimentoDarf,
      valor: calculo.retencoes,
      pagaEm: null,
      detalhe: `INSS ${formatarReais(calculo.inss)} + IRRF ${formatarReais(calculo.irrf.imposto)}`,
    });
  }
  return contas;
}

/** Contas de uma competência: despesas fixas (vencem no mês seguinte), pró-labore e DARF. */
export function gerarContasDaCompetencia(competencia: string, dados: DadosEmpresa, ctx: ContextoEmpresa): ContaAPagar[] {
  const proxima = proximaCompetencia(competencia);
  const nome = nomeDaCompetencia(competencia);
  const valores = new Map(despesasFixasDaCidade(dados.cidade, ctx).map((d) => [d.id, d.valor]));
  const fixas: ContaAPagar[] = ctx.economia.despesas.map((d) => ({
    id: `${competencia}:${d.id}`,
    descricao: `${d.descricao} ${nome}`,
    categoria: d.categoria,
    competencia,
    vencimento: ctx.calendario.ajustarVencimento(diaDaCompetencia(proxima, d.dia_vencimento), 'prorroga'),
    valor: valores.get(d.id) ?? 0,
    pagaEm: null,
  }));
  return [...fixas, ...contasDoProLabore(competencia, dados.proLabore, ctx)];
}

// ---- abertura -----------------------------------------------------------

export function abrirEmpresa(dados: DadosEmpresa, data: DataISO, ctx: ContextoEmpresa): EstadoEmpresa {
  const erros = validarDadosEmpresa(dados, data, ctx);
  const primeiro = Object.values(erros)[0];
  if (primeiro) throw new RangeError(primeiro);

  const limpos: DadosEmpresa = { ...dados, razaoSocial: dados.razaoSocial.trim(), nomeFantasia: dados.nomeFantasia.trim() };
  const competencia = competenciaDe(data);
  let empresa: EstadoEmpresa = {
    dados: limpos,
    dataAbertura: data,
    saldo: 0,
    extrato: [],
    contas: gerarContasDaCompetencia(competencia, limpos, ctx),
    fechamentos: [],
    ultimaCompetenciaGerada: competencia,
    proximoLancamento: 1,
    comercial: criarComercial(data, ctx.economia.comercial),
    fiscal: [],
  };
  empresa = lancar(empresa, data, 'Integralização do capital social', dados.capitalInicial, 'capital');
  const abertura = ctx.economia.inicial.custos_de_abertura;
  empresa = lancar(empresa, data, abertura.descricao, -reaisParaCentavos(abertura.valor), 'abertura');
  return empresa;
}

// ---- dia a dia ----------------------------------------------------------

function fecharCompetencia(empresa: EstadoEmpresa, competencia: string): FechamentoMensal {
  const anterior = empresa.fechamentos[empresa.fechamentos.length - 1];
  const doMes = empresa.extrato.filter((l) => competenciaDe(l.data) === competencia);
  const entradas = doMes.filter((l) => l.valor > 0).reduce((s, l) => s + l.valor, 0);
  const saidas = doMes.filter((l) => l.valor < 0).reduce((s, l) => s - l.valor, 0);
  const saldoInicial = anterior?.saldoFinal ?? 0;
  return { competencia, saldoInicial, entradas, saidas, saldoFinal: saldoInicial + entradas - saidas };
}

export function contextoComercial(ctx: ContextoEmpresa): ContextoComercial {
  return { config: ctx.economia.comercial, calendario: ctx.calendario };
}

/** Pró-labore bruto da competência (folha do Fator R). Saves antigos não guardam o bruto: usa o atual. */
function folhaDaCompetencia(empresa: EstadoEmpresa, competencia: string): Centavos {
  const conta = empresa.contas.find((c) => c.id === `${competencia}:pro_labore`);
  return conta ? (conta.base ?? empresa.dados.proLabore) : 0;
}

/** Apura o Simples do mês que fechou e cria a conta do DAS (vence no mês seguinte). */
function apurarCompetencia(
  empresa: EstadoEmpresa,
  competencia: string,
  ctx: ContextoEmpresa,
): { apuracao: ApuracaoMensal; conta: ContaAPagar | null } {
  const simples = vigenciaEm(ctx.legislacao.simples, primeiroDia(competencia)).vigencia;
  const atual = { competencia, receita: receitaDaCompetencia(empresa.comercial, competencia), folha: folhaDaCompetencia(empresa, competencia) };
  const apuracao: ApuracaoMensal = { ...apurarSimples(atual, empresa.fiscal, simples), folha: atual.folha };
  if (apuracao.das <= 0) return { apuracao, conta: null };
  const regra = simples.vencimento_das;
  const vencimento = ctx.calendario.ajustarVencimento(
    diaDaCompetencia(proximaCompetencia(competencia), regra.dia_do_mes_seguinte),
    regra.regra_dia_nao_util,
  );
  const percentual = (apuracao.aliquotaEfetiva * 100).toFixed(2).replace('.', ',');
  return {
    apuracao,
    conta: {
      id: `${competencia}:das`,
      descricao: `DAS ${nomeDaCompetencia(competencia)} (Simples Nacional)`,
      categoria: 'tributos',
      competencia,
      vencimento,
      valor: apuracao.das,
      pagaEm: null,
      detalhe: `Anexo ${apuracao.anexo}, alíquota efetiva ${percentual}% sobre ${formatarReais(apuracao.receita)}`,
    },
  };
}

export interface ResultadoDia {
  empresa: EstadoEmpresa;
  eventos: EventoEmpresa[];
  rng: EstadoRng;
}

/**
 * Processa a virada para o dia `data`:
 * 1. o lado comercial (trabalho do dono no dia anterior, entregas, clientes novos, recebimentos);
 * 2. no 1º dia do mês, fecha o mês anterior, apura o Simples e gera as contas do novo mês;
 * 3. lança no caixa o que os clientes pagaram;
 * 4. paga (débito automático) as contas vencidas.
 * Um saldo negativo é permitido (a conta entra no vermelho) e gera um aviso.
 */
export function processarDia(empresaInicial: EstadoEmpresa, data: DataISO, ctx: ContextoEmpresa, rngInicial: EstadoRng): ResultadoDia {
  let empresa = empresaInicial;
  const eventos: EventoEmpresa[] = [];
  const competencia = competenciaDe(data);
  const saldoAntes = empresa.saldo;

  const comercial = processarDiaComercial(empresa.comercial, data, contextoComercial(ctx), rngInicial);
  if (comercial.comercial !== empresa.comercial) empresa = { ...empresa, comercial: comercial.comercial };

  // Fecha meses e gera contas até alcançar a competência atual (também cobre saltos de vários meses).
  while (compararDatas(primeiroDia(empresa.ultimaCompetenciaGerada), primeiroDia(competencia)) < 0) {
    const fechada = empresa.ultimaCompetenciaGerada;
    const fechamento = fecharCompetencia(empresa, fechada);
    const { apuracao, conta } = apurarCompetencia(empresa, fechada, ctx);
    const nova = proximaCompetencia(fechada);
    empresa = {
      ...empresa,
      fechamentos: [...empresa.fechamentos, fechamento],
      fiscal: [...empresa.fiscal, apuracao],
      contas: [...empresa.contas, ...(conta ? [conta] : []), ...gerarContasDaCompetencia(nova, empresa.dados, ctx)],
      ultimaCompetenciaGerada: nova,
    };
    eventos.push({ tipo: 'mes_fechado', data, fechamento });
  }

  for (const evento of comercial.eventos) {
    if (evento.tipo === 'recebimento') {
      const n = evento.nota;
      empresa = lancar(empresa, data, `Recebido de ${n.cliente}: NF ${n.numero}, ${n.descricao}`, n.valor, 'receita');
    }
    eventos.push(evento);
  }

  const vencidas = empresa.contas
    .filter((c) => c.pagaEm === null && compararDatas(c.vencimento, data) <= 0)
    .sort((a, b) => compararDatas(a.vencimento, b.vencimento) || a.id.localeCompare(b.id));
  for (const conta of vencidas) {
    empresa = lancar(empresa, data, conta.descricao, -conta.valor, conta.categoria);
    empresa = { ...empresa, contas: empresa.contas.map((c) => (c.id === conta.id ? { ...c, pagaEm: data } : c)) };
    eventos.push({ tipo: 'pagamento', data, descricao: conta.descricao, valor: conta.valor });
  }
  if (empresa.saldo < 0 && saldoAntes >= 0) {
    eventos.push({ tipo: 'saldo_negativo', data, saldo: empresa.saldo });
  }
  return { empresa, eventos, rng: comercial.rng };
}

/** Processa todos os dias de `de` (exclusive) até `ate` (inclusive). */
export function processarPeriodo(
  empresa: EstadoEmpresa,
  de: DataISO,
  ate: DataISO,
  ctx: ContextoEmpresa,
  rngInicial: EstadoRng = 1,
): ResultadoDia {
  let atual = empresa;
  let rng = rngInicial;
  const eventos: EventoEmpresa[] = [];
  for (let dia = somarDias(de, 1); compararDatas(dia, ate) <= 0; dia = somarDias(dia, 1)) {
    const r = processarDia(atual, dia, ctx, rng);
    atual = r.empresa;
    rng = r.rng;
    eventos.push(...r.eventos);
  }
  return { empresa: atual, eventos, rng };
}

// ---- pró-labore ---------------------------------------------------------

/**
 * Muda o pró-labore. Vale para o mês atual se o pró-labore dele ainda não foi
 * pago; senão, a partir do mês seguinte.
 */
export function alterarProLabore(empresa: EstadoEmpresa, novo: Centavos, data: DataISO, ctx: ContextoEmpresa): EstadoEmpresa {
  const minimo = salarioMinimoEm(data, ctx);
  if (!Number.isInteger(novo) || novo < minimo) {
    throw new RangeError(`O pró-labore deve ser de pelo menos um salário mínimo (${formatarReais(minimo)}).`);
  }
  const dados = { ...empresa.dados, proLabore: novo };
  const competencia = empresa.ultimaCompetenciaGerada;
  const pagoNoMes = empresa.contas.some((c) => c.id === `${competencia}:pro_labore` && c.pagaEm !== null);
  if (pagoNoMes) return { ...empresa, dados };

  const ids = new Set([`${competencia}:pro_labore`, `${competencia}:darf_pro_labore`]);
  const contas = [...empresa.contas.filter((c) => !ids.has(c.id)), ...contasDoProLabore(competencia, novo, ctx)];
  return { ...empresa, dados, contas };
}

export function contasEmAberto(empresa: EstadoEmpresa): ContaAPagar[] {
  return empresa.contas
    .filter((c) => c.pagaEm === null)
    .sort((a, b) => compararDatas(a.vencimento, b.vencimento) || a.id.localeCompare(b.id));
}

// ---- clientes -----------------------------------------------------------

/** Fecha a proposta pelo valor dado (o sugerido ou uma contraproposta). */
export function responderProposta(
  empresa: EstadoEmpresa,
  id: number,
  valor: Centavos,
  data: DataISO,
  ctx: ContextoEmpresa,
  rng: EstadoRng,
): { empresa: EstadoEmpresa; resultado: ResultadoProposta; rng: EstadoRng } {
  const r = responderOportunidade(empresa.comercial, id, valor, data, contextoComercial(ctx), rng);
  return { empresa: { ...empresa, comercial: r.comercial }, resultado: r.resultado, rng: r.rng };
}

export function recusarProposta(empresa: EstadoEmpresa, id: number): EstadoEmpresa {
  return { ...empresa, comercial: recusarOportunidade(empresa.comercial, id) };
}
