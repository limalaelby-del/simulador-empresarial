/**
 * Lado comercial da empresa: clientes pedem orçamento, o jogador aceita,
 * negocia ou recusa; o dono trabalha nos projetos; cada parcela gera uma nota
 * fiscal, que vira dinheiro quando o cliente paga.
 *
 * Tudo é determinístico: a aleatoriedade vem do estado do gerador (D-009),
 * passado e devolvido explicitamente. O gerador só decide o que acontece no
 * mundo (quem aparece, quanto aceita pagar, se atrasa); nenhum cálculo de
 * imposto usa aleatoriedade.
 */

import { compararDatas, somarDias, type DataISO } from '../datas/data';
import { aplicarPercentual, reaisParaCentavos, type Centavos } from '../dinheiro/dinheiro';
import { proximoAleatorio, proximoInteiro, type EstadoRng } from '../rng/rng';
import type { RegraDiaNaoUtil } from '../tempo/calendario';
import type {
  CondicaoDePagamento,
  ConfigComercial,
  EstadoComercial,
  EventoComercial,
  NotaFiscal,
  Oportunidade,
  ParcelaDePagamento,
  Projeto,
} from './tipos';

/** Consultas de calendário que o comercial usa (implementadas por `Calendario`). */
export interface CalendarioComercial {
  ehDiaDeExpediente(data: DataISO): boolean;
  ajustarVencimento(data: DataISO, regra: RegraDiaNaoUtil): DataISO;
}

export interface ContextoComercial {
  config: ConfigComercial;
  calendario: CalendarioComercial;
}

export function criarComercial(dataAbertura: DataISO, config: ConfigComercial): EstadoComercial {
  return {
    reputacao: config.reputacao.inicial,
    oportunidades: [],
    projetos: [],
    notas: [],
    proximaOportunidadeEm: somarDias(dataAbertura, config.oportunidades.primeira_apos_dias),
    proximoId: 1,
    proximaNota: 1,
  };
}

// ---- utilidades ---------------------------------------------------------

/** O n-ésimo dia de expediente depois de `inicio` (sem contar o próprio `inicio`). */
export function somarDiasDeExpediente(inicio: DataISO, n: number, calendario: CalendarioComercial): DataISO {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n deve ser um inteiro positivo');
  let atual = inicio;
  let contados = 0;
  while (contados < n) {
    atual = somarDias(atual, 1);
    if (calendario.ehDiaDeExpediente(atual)) contados += 1;
  }
  return atual;
}

function sortearEntre(rng: EstadoRng, min: string, max: string): [number, EstadoRng] {
  const [valor, novo] = proximoAleatorio(rng);
  const a = Number(min);
  const b = Number(max);
  return [a + valor * (b - a), novo];
}

function escolherPorPeso<T extends { peso: number }>(itens: T[], rng: EstadoRng): [T, EstadoRng] {
  const total = itens.reduce((s, i) => s + i.peso, 0);
  const [valor, novo] = proximoAleatorio(rng);
  let alvo = valor * total;
  for (const item of itens) {
    alvo -= item.peso;
    if (alvo < 0) return [item, novo];
  }
  return [itens[itens.length - 1]!, novo];
}

function limitar(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor));
}

export function condicaoPorId(id: string, config: ConfigComercial): CondicaoDePagamento {
  const condicao = config.condicoes_de_pagamento.find((c) => c.id === id);
  if (!condicao) throw new RangeError(`Condição de pagamento desconhecida: ${id}`);
  return condicao;
}

/**
 * Valor de cada parcela. A última parcela fica com a sobra do arredondamento,
 * para que a soma seja exatamente o valor do projeto.
 */
export function valoresDasParcelas(valor: Centavos, condicao: CondicaoDePagamento): Centavos[] {
  const valores = condicao.parcelas.map((p) => aplicarPercentual(valor, p.percentual));
  const soma = valores.slice(0, -1).reduce((s, v) => s + v, 0);
  valores[valores.length - 1] = valor - soma;
  return valores;
}

// ---- oportunidades ------------------------------------------------------

export function gerarOportunidade(
  comercial: EstadoComercial,
  data: DataISO,
  ctx: ContextoComercial,
  rngInicial: EstadoRng,
): [Oportunidade, EstadoRng] {
  const { config } = ctx;
  const op = config.oportunidades;
  let rng = rngInicial;

  const elegiveis = config.tipos_de_projeto.filter((t) => t.reputacao_minima <= comercial.reputacao);
  const [tipo, r1] = escolherPorPeso(elegiveis.length > 0 ? elegiveis : config.tipos_de_projeto, rng);
  rng = r1;
  const [dezenas, r2] = proximoInteiro(rng, Math.ceil(tipo.horas[0] / 10), Math.floor(tipo.horas[1] / 10));
  rng = r2;
  const horas = dezenas * 10;
  const [fatorPrazo, r3] = sortearEntre(rng, tipo.fator_prazo[0], tipo.fator_prazo[1]);
  rng = r3;
  const prazoDias = Math.max(1, Math.ceil(((horas * 60) / config.producao_do_dono_minutos_por_dia) * fatorPrazo));
  const [indiceCliente, r4] = proximoInteiro(rng, 0, config.clientes.length - 1);
  rng = r4;

  const base = horas * reaisParaCentavos(config.preco_hora_referencia);
  const passo = reaisParaCentavos(op.arredondar_valor_para);
  const [desconto, r5] = sortearEntre(rng, op.desconto_sugerido[0], op.desconto_sugerido[1]);
  rng = r5;
  const valorSugerido = Math.max(passo, Math.round((base * desconto) / passo) * passo);
  const [teto, r6] = sortearEntre(rng, op.teto_negociacao[0], op.teto_negociacao[1]);
  rng = r6;
  const bonus = (comercial.reputacao - 50) * Number(op.bonus_teto_por_ponto_de_reputacao);
  const valorMaximo = Math.max(valorSugerido, Math.round(base * (teto + bonus)));

  const [condicao, r7] = escolherPorPeso(config.condicoes_de_pagamento, rng);
  rng = r7;
  const [pontualidade, r8] = proximoInteiro(rng, op.pontualidade_do_cliente[0], op.pontualidade_do_cliente[1]);
  rng = r8;

  return [
    {
      id: comercial.proximoId,
      cliente: config.clientes[indiceCliente]!,
      tipo: tipo.id,
      nome: tipo.nome,
      horas,
      prazoDias,
      valorSugerido,
      valorMaximo,
      condicao: condicao.id,
      pontualidade,
      chegouEm: data,
      validaAte: somarDias(data, op.validade_dias),
    },
    rng,
  ];
}

/** Tira propostas vencidas e, quando chega a hora, traz um cliente novo. */
export function atualizarOportunidades(
  comercialInicial: EstadoComercial,
  data: DataISO,
  ctx: ContextoComercial,
  rngInicial: EstadoRng,
): { comercial: EstadoComercial; eventos: EventoComercial[]; rng: EstadoRng } {
  let comercial = comercialInicial;
  let rng = rngInicial;
  const eventos: EventoComercial[] = [];

  const vencidas = comercial.oportunidades.filter((o) => compararDatas(o.validaAte, data) < 0);
  if (vencidas.length > 0) {
    comercial = { ...comercial, oportunidades: comercial.oportunidades.filter((o) => !vencidas.includes(o)) };
    for (const o of vencidas) eventos.push({ tipo: 'oportunidade_expirada', data, cliente: o.cliente });
  }

  // Clientes só aparecem em dia de expediente; num fim de semana, a visita espera.
  if (compararDatas(data, comercial.proximaOportunidadeEm) >= 0 && ctx.calendario.ehDiaDeExpediente(data)) {
    const op = ctx.config.oportunidades;
    if (comercial.oportunidades.length < op.maximo_abertas) {
      const [nova, r] = gerarOportunidade(comercial, data, ctx, rng);
      rng = r;
      comercial = { ...comercial, oportunidades: [...comercial.oportunidades, nova], proximoId: comercial.proximoId + 1 };
      eventos.push({ tipo: 'oportunidade', data, oportunidade: nova });
    }
    const [intervalo, r] = proximoInteiro(rng, op.intervalo_dias[0], op.intervalo_dias[1]);
    rng = r;
    const dias = Math.max(1, Math.round(intervalo * (1.5 - comercial.reputacao / 100)));
    comercial = { ...comercial, proximaOportunidadeEm: somarDias(data, dias) };
  }
  return { comercial, eventos, rng };
}

// ---- notas fiscais ------------------------------------------------------

function emitirNota(
  comercial: EstadoComercial,
  projeto: Projeto,
  parcela: ParcelaDePagamento,
  valor: Centavos,
  data: DataISO,
  ctx: ContextoComercial,
  rngInicial: EstadoRng,
): { comercial: EstadoComercial; rng: EstadoRng } {
  let rng = rngInicial;
  const vencimento = ctx.calendario.ajustarVencimento(somarDias(data, parcela.prazo_dias), 'prorroga');
  const [sorte, r1] = proximoAleatorio(rng);
  rng = r1;
  let recebimentoPrevisto = vencimento;
  if (sorte * 100 >= projeto.pontualidade) {
    const faixa = ctx.config.oportunidades.atraso_de_pagamento_dias;
    const [atraso, r2] = proximoInteiro(rng, faixa[0], faixa[1]);
    rng = r2;
    recebimentoPrevisto = ctx.calendario.ajustarVencimento(somarDias(vencimento, atraso), 'prorroga');
  }
  const rotulo = parcela.momento === 'assinatura' ? `entrada de ${parcela.percentual}%` : 'entrega';
  const nota: NotaFiscal = {
    numero: comercial.proximaNota,
    projetoId: projeto.id,
    cliente: projeto.cliente,
    descricao: `${projeto.nome} (${rotulo})`,
    data,
    competencia: data.slice(0, 7),
    valor,
    vencimento,
    recebimentoPrevisto,
    recebidaEm: null,
  };
  return { comercial: { ...comercial, notas: [...comercial.notas, nota], proximaNota: comercial.proximaNota + 1 }, rng };
}

function emitirNotasDoMomento(
  comercialInicial: EstadoComercial,
  projeto: Projeto,
  momento: ParcelaDePagamento['momento'],
  data: DataISO,
  ctx: ContextoComercial,
  rngInicial: EstadoRng,
  descontoPercentual: string | null,
): { comercial: EstadoComercial; rng: EstadoRng } {
  let comercial = comercialInicial;
  let rng = rngInicial;
  const condicao = condicaoPorId(projeto.condicao, ctx.config);
  const valores = valoresDasParcelas(projeto.valor, condicao);
  condicao.parcelas.forEach((parcela, i) => {
    if (parcela.momento !== momento) return;
    let valor = valores[i]!;
    if (descontoPercentual) valor -= aplicarPercentual(valor, descontoPercentual);
    const r = emitirNota(comercial, projeto, parcela, valor, data, ctx, rng);
    comercial = r.comercial;
    rng = r.rng;
  });
  return { comercial, rng };
}

// ---- decisões do jogador ------------------------------------------------

export type ResultadoProposta = { aceita: true; projeto: Projeto } | { aceita: false };

/**
 * O jogador fecha o projeto pelo valor sugerido ou faz uma contraproposta.
 * Se o valor passar do teto do cliente, ele desiste e a oportunidade se perde.
 */
export function responderOportunidade(
  comercial: EstadoComercial,
  id: number,
  valorProposto: Centavos,
  data: DataISO,
  ctx: ContextoComercial,
  rngInicial: EstadoRng,
): { comercial: EstadoComercial; resultado: ResultadoProposta; rng: EstadoRng } {
  const oportunidade = comercial.oportunidades.find((o) => o.id === id);
  if (!oportunidade) throw new RangeError('Essa proposta não está mais disponível.');
  if (!Number.isSafeInteger(valorProposto) || valorProposto <= 0) throw new RangeError('Digite um valor maior que zero.');

  const semEla = { ...comercial, oportunidades: comercial.oportunidades.filter((o) => o.id !== id) };
  if (valorProposto > oportunidade.valorMaximo) {
    return { comercial: semEla, resultado: { aceita: false }, rng: rngInicial };
  }
  const projeto: Projeto = {
    id: oportunidade.id,
    cliente: oportunidade.cliente,
    nome: oportunidade.nome,
    valor: valorProposto,
    condicao: oportunidade.condicao,
    pontualidade: oportunidade.pontualidade,
    minutosTotais: oportunidade.horas * 60,
    minutosFeitos: 0,
    aceitoEm: data,
    prazo: somarDiasDeExpediente(data, oportunidade.prazoDias, ctx.calendario),
    entregueEm: null,
    atrasado: false,
  };
  const comProjeto = { ...semEla, projetos: [...semEla.projetos, projeto] };
  const { comercial: final, rng } = emitirNotasDoMomento(comProjeto, projeto, 'assinatura', data, ctx, rngInicial, null);
  return { comercial: final, resultado: { aceita: true, projeto }, rng };
}

export function recusarOportunidade(comercial: EstadoComercial, id: number): EstadoComercial {
  if (!comercial.oportunidades.some((o) => o.id === id)) throw new RangeError('Essa proposta não está mais disponível.');
  return { ...comercial, oportunidades: comercial.oportunidades.filter((o) => o.id !== id) };
}

// ---- trabalho -----------------------------------------------------------

/** Projetos em andamento, do prazo mais curto para o mais longo (é a ordem em que o trabalho é feito). */
export function projetosEmAndamento(comercial: EstadoComercial): Projeto[] {
  return comercial.projetos
    .filter((p) => p.entregueEm === null)
    .sort((a, b) => compararDatas(a.prazo, b.prazo) || a.id - b.id);
}

/**
 * Distribui `minutos` de trabalho do dia `dia` entre os projetos em andamento,
 * do prazo mais curto para o mais longo. Projeto aceito no próprio dia só
 * começa no dia seguinte. Projeto concluído é entregue e gera as notas da entrega.
 */
export function registrarTrabalho(
  comercialInicial: EstadoComercial,
  dia: DataISO,
  minutos: number,
  ctx: ContextoComercial,
  rngInicial: EstadoRng,
): { comercial: EstadoComercial; eventos: EventoComercial[]; rng: EstadoRng } {
  let comercial = comercialInicial;
  let rng = rngInicial;
  const eventos: EventoComercial[] = [];
  let restante = minutos;
  const concluidos: Projeto[] = [];
  const atualizados = new Map<number, Projeto>();

  for (const projeto of projetosEmAndamento(comercial)) {
    if (restante <= 0) break;
    if (compararDatas(projeto.aceitoEm, dia) >= 0) continue;
    const usado = Math.min(restante, projeto.minutosTotais - projeto.minutosFeitos);
    restante -= usado;
    const novo = { ...projeto, minutosFeitos: projeto.minutosFeitos + usado };
    if (novo.minutosFeitos >= novo.minutosTotais) concluidos.push(novo);
    atualizados.set(novo.id, novo);
  }
  if (atualizados.size === 0) return { comercial, eventos, rng };
  comercial = { ...comercial, projetos: comercial.projetos.map((p) => atualizados.get(p.id) ?? p) };

  const rep = ctx.config.reputacao;
  for (const projeto of concluidos) {
    const noPrazo = !projeto.atrasado && compararDatas(dia, projeto.prazo) <= 0;
    let reputacao = comercial.reputacao;
    if (noPrazo) reputacao += rep.entrega_no_prazo;
    else if (!projeto.atrasado) reputacao += rep.atraso; // atraso que não chegou a ser registrado antes
    const entregue: Projeto = { ...projeto, entregueEm: dia, atrasado: !noPrazo };
    comercial = {
      ...comercial,
      reputacao: limitar(reputacao, rep.minima, rep.maxima),
      projetos: comercial.projetos.map((p) => (p.id === entregue.id ? entregue : p)),
    };
    const r = emitirNotasDoMomento(comercial, entregue, 'entrega', dia, ctx, rng, noPrazo ? null : rep.desconto_por_atraso);
    comercial = r.comercial;
    rng = r.rng;
    eventos.push({ tipo: 'entrega', data: dia, projeto: entregue, noPrazo });
  }
  return { comercial, eventos, rng };
}

/** Marca como atrasados os projetos cujo prazo passou sem entrega (a reputação cai uma vez). */
export function verificarAtrasos(
  comercial: EstadoComercial,
  data: DataISO,
  ctx: ContextoComercial,
): { comercial: EstadoComercial; eventos: EventoComercial[] } {
  const novos = comercial.projetos.filter((p) => p.entregueEm === null && !p.atrasado && compararDatas(p.prazo, data) < 0);
  if (novos.length === 0) return { comercial, eventos: [] };
  const rep = ctx.config.reputacao;
  const ids = new Set(novos.map((p) => p.id));
  const projetos = comercial.projetos.map((p) => (ids.has(p.id) ? { ...p, atrasado: true } : p));
  return {
    comercial: {
      ...comercial,
      projetos,
      reputacao: limitar(comercial.reputacao + rep.atraso * novos.length, rep.minima, rep.maxima),
    },
    eventos: novos.map((p) => ({ tipo: 'atraso' as const, data, projeto: { ...p, atrasado: true } })),
  };
}

// ---- o dia --------------------------------------------------------------

/**
 * Um dia do lado comercial, processado na virada para `data`:
 * 1. credita o trabalho do dia anterior, do dono e da equipe (se foi dia de expediente);
 * 2. registra atrasos;
 * 3. tira propostas vencidas e traz clientes novos;
 * 4. recebe as notas cujo pagamento chegou.
 * As notas recebidas vêm nos eventos `recebimento`; quem chama lança o dinheiro no caixa.
 */
export function processarDiaComercial(
  comercialInicial: EstadoComercial,
  data: DataISO,
  ctx: ContextoComercial,
  rngInicial: EstadoRng,
  /** Minutos trabalhados no dia anterior (dono + equipe). */
  minutosOntem: number = ctx.config.producao_do_dono_minutos_por_dia,
): { comercial: EstadoComercial; eventos: EventoComercial[]; rng: EstadoRng } {
  let comercial = comercialInicial;
  let rng = rngInicial;
  const eventos: EventoComercial[] = [];

  const ontem = somarDias(data, -1);
  if (minutosOntem > 0 && ctx.calendario.ehDiaDeExpediente(ontem)) {
    const r = registrarTrabalho(comercial, ontem, minutosOntem, ctx, rng);
    comercial = r.comercial;
    rng = r.rng;
    eventos.push(...r.eventos);
  }

  const atrasos = verificarAtrasos(comercial, data, ctx);
  comercial = atrasos.comercial;
  eventos.push(...atrasos.eventos);

  const ops = atualizarOportunidades(comercial, data, ctx, rng);
  comercial = ops.comercial;
  rng = ops.rng;
  eventos.push(...ops.eventos);

  const chegando = comercial.notas.filter((n) => n.recebidaEm === null && compararDatas(n.recebimentoPrevisto, data) <= 0);
  if (chegando.length > 0) {
    const numeros = new Set(chegando.map((n) => n.numero));
    comercial = { ...comercial, notas: comercial.notas.map((n) => (numeros.has(n.numero) ? { ...n, recebidaEm: data } : n)) };
    for (const nota of chegando) eventos.push({ tipo: 'recebimento', data, nota: { ...nota, recebidaEm: data } });
  }
  return { comercial, eventos, rng };
}

// ---- consultas para a interface e para os impostos ----------------------

export function receitaDaCompetencia(comercial: EstadoComercial, competencia: string): Centavos {
  return comercial.notas.filter((n) => n.competencia === competencia).reduce((s, n) => s + n.valor, 0);
}

export function faturamentoAcumulado(comercial: EstadoComercial): Centavos {
  return comercial.notas.reduce((s, n) => s + n.valor, 0);
}

export function notasEmAberto(comercial: EstadoComercial): NotaFiscal[] {
  return comercial.notas
    .filter((n) => n.recebidaEm === null)
    .sort((a, b) => compararDatas(a.vencimento, b.vencimento) || a.numero - b.numero);
}

export function totalAReceber(comercial: EstadoComercial): Centavos {
  return notasEmAberto(comercial).reduce((s, n) => s + n.valor, 0);
}

interface TrabalhoNaFila {
  id: number;
  aceitoEm: DataISO;
  prazo: DataISO;
  restante: number;
}

/**
 * Simula o trabalho do dono a partir de `data` (inclusive) e devolve o dia em
 * que cada projeto ficaria pronto, na mesma ordem usada pelo jogo.
 */
function simularEntregas(fila: TrabalhoNaFila[], data: DataISO, ctx: ContextoComercial, producao: number): Map<number, DataISO> {
  const pendentes = fila.map((t) => ({ ...t })).sort((a, b) => compararDatas(a.prazo, b.prazo) || a.id - b.id);
  const entregas = new Map<number, DataISO>();
  if (producao <= 0) return entregas;
  let dia = data;
  for (let i = 0; i < 1500 && entregas.size < pendentes.length; i++, dia = somarDias(dia, 1)) {
    if (!ctx.calendario.ehDiaDeExpediente(dia)) continue;
    let restante = producao;
    for (const t of pendentes) {
      if (restante <= 0) break;
      if (entregas.has(t.id) || compararDatas(t.aceitoEm, dia) >= 0) continue;
      const usado = Math.min(restante, t.restante);
      t.restante -= usado;
      restante -= usado;
      if (t.restante <= 0) entregas.set(t.id, dia);
    }
  }
  return entregas;
}

function filaAtual(comercial: EstadoComercial): TrabalhoNaFila[] {
  return projetosEmAndamento(comercial).map((p) => ({
    id: p.id,
    aceitoEm: p.aceitoEm,
    prazo: p.prazo,
    restante: p.minutosTotais - p.minutosFeitos,
  }));
}

/** Data prevista de entrega de cada projeto em andamento, com a capacidade diária atual (minutos). */
export function previsaoDeEntregas(
  comercial: EstadoComercial,
  data: DataISO,
  ctx: ContextoComercial,
  capacidade: number = ctx.config.producao_do_dono_minutos_por_dia,
): Map<number, DataISO> {
  return simularEntregas(filaAtual(comercial), data, ctx, capacidade);
}

/** Se o jogador aceitar a proposta hoje: quando ela ficaria pronta e quais projetos atuais passariam a atrasar. */
export function simularAceite(
  comercial: EstadoComercial,
  oportunidade: Oportunidade,
  data: DataISO,
  ctx: ContextoComercial,
  capacidade: number = ctx.config.producao_do_dono_minutos_por_dia,
): { prazo: DataISO; entrega: DataISO | null; atrasariaOutros: string[] } {
  const prazo = somarDiasDeExpediente(data, oportunidade.prazoDias, ctx.calendario);
  const fila = filaAtual(comercial);
  const antes = simularEntregas(fila, data, ctx, capacidade);
  const depois = simularEntregas([...fila, { id: -1, aceitoEm: data, prazo, restante: oportunidade.horas * 60 }], data, ctx, capacidade);
  const atrasariaOutros = projetosEmAndamento(comercial)
    .filter((p) => {
      const a = antes.get(p.id);
      const d = depois.get(p.id);
      const atrasaAntes = !a || compararDatas(a, p.prazo) > 0;
      const atrasaDepois = !d || compararDatas(d, p.prazo) > 0;
      return !atrasaAntes && atrasaDepois;
    })
    .map((p) => p.cliente);
  return { prazo, entrega: depois.get(-1) ?? null, atrasariaOutros };
}
