/**
 * Empresa do jogador: abertura, contas do mês, pagamentos automáticos,
 * fechamento mensal e pró-labore. Tudo determinístico e sem efeitos colaterais:
 * cada função recebe o estado e devolve um estado novo.
 */

import { compararDatas, diasNoMes, lerData, somarDias, type DataISO } from '../datas/data';

export { competenciaDe, nomeDaCompetencia, proximaCompetencia } from './base';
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
import {
  aceitarContraproposta as aceitarContrapropostaRh,
  cancelarVaga as cancelarVagaRh,
  criarRh,
  dispensarCandidato as dispensarCandidatoRh,
  entrevistar,
  estacaoLivre,
  fazerProposta,
  funcionariosNoDia,
  producaoDiaria,
  processarDiaRh,
  publicarVaga as publicarVagaRh,
  type ContextoRh,
  type NovaVaga,
  type ResultadoProposta as ResultadoPropostaRh,
} from '../rh/recrutamento';
import type { FolhaMensal, Vaga } from '../rh/tipos';
import { presencaNoDia, sortearOcorrencias, sortearPropostas } from '../rh/equipe';
import { calcularSalario, custoMensalDoFuncionario, type CustoMensal } from '../tributos/folha';
import {
  competenciaDe,
  diaDaCompetencia,
  lancar,
  nomeDaCompetencia,
  primeiroDia,
  proximaCompetencia,
  tabelasDaFolha,
  ultimoDiaBancario,
} from './base';
import { atualizarDecimos, calcularFolha, comprarValeTransporte, contasDaFolha, folhaDoFatorR } from './folhaEmpresa';
import { eventosDeFerias, processarContratos } from './pessoal';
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
    rh: criarRh(),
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

export function contextoRh(ctx: ContextoEmpresa, data: DataISO): ContextoRh {
  return { config: ctx.economia.recrutamento, calendario: ctx.calendario, salarioMinimo: salarioMinimoEm(data, ctx) };
}

/** Quanto um salário custa por mês para a empresa (bruto, descontos, FGTS e provisões). */
export function custoDoSalario(salario: Centavos, data: DataISO, ctx: ContextoEmpresa): CustoMensal {
  return custoMensalDoFuncionario(salario, tabelasDaFolha(data, ctx));
}

/** Gasto mensal em dinheiro com a equipe: salários brutos + FGTS (provisões não saem do caixa ainda). */
export function custoMensalDaEquipe(empresa: EstadoEmpresa, data: DataISO, ctx: ContextoEmpresa): Centavos {
  const tabelas = tabelasDaFolha(data, ctx);
  return empresa.rh.funcionarios.reduce((s, f) => s + f.salario + calcularSalario(f.salario, tabelas).fgts, 0);
}

/** Minutos de trabalho por dia de expediente: o dono mais a equipe (no ritmo atual). */
export function capacidadeDiaria(empresa: EstadoEmpresa, ctx: ContextoEmpresa): number {
  const config = ctx.economia.recrutamento;
  return empresa.rh.funcionarios.reduce(
    (s, f) => s + producaoDiaria(f, config),
    ctx.economia.comercial.producao_do_dono_minutos_por_dia,
  );
}

/** Apura o Simples do mês que fechou e cria a conta do DAS (vence no mês seguinte). */
function apurarCompetencia(
  empresa: EstadoEmpresa,
  competencia: string,
  folha: FolhaMensal | null,
  ctx: ContextoEmpresa,
): { apuracao: ApuracaoMensal; conta: ContaAPagar | null } {
  const simples = vigenciaEm(ctx.legislacao.simples, primeiroDia(competencia)).vigencia;
  const atual = { competencia, receita: receitaDaCompetencia(empresa.comercial, competencia), folha: folhaDoFatorR(empresa, competencia, folha, ctx) };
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

  // Trabalho de ontem: o dono mais quem estava no escritório (o funcionário começa no dia seguinte à admissão;
  // férias, faltas, atestados e suspensões não produzem; atrasos tiram minutos; horas extras somam com rendimento menor).
  const ontem = somarDias(data, -1);
  let minutosOntem = 0;
  if (ctx.calendario.ehDiaDeExpediente(ontem) && compararDatas(ontem, empresa.dataAbertura) >= 0) {
    const config = ctx.economia.recrutamento;
    const extras = empresa.rh.horasExtrasPorDia;
    const presentes = funcionariosNoDia(empresa.rh, ontem).filter((f) => presencaNoDia(f, ontem) === 'trabalhando');
    const extrasDe = new Map(presentes.map((f) => [f.id, f.aviso?.modalidade === 'sem_justa_causa' ? 0 : extras]));
    minutosOntem = presentes.reduce((s, f) => {
      const atraso = f.ocorrencias.filter((o) => o.tipo === 'atraso' && o.data === ontem).reduce((t, o) => t + (o.minutos ?? 0), 0);
      const extra = Math.round((extrasDe.get(f.id) ?? 0) * Number(config.pessoal.horas_extras.rendimento));
      return s + Math.max(0, producaoDiaria(f, config) - atraso) + extra;
    }, ctx.economia.comercial.producao_do_dono_minutos_por_dia);
    if (presentes.length > 0) {
      empresa = {
        ...empresa,
        rh: {
          ...empresa.rh,
          funcionarios: empresa.rh.funcionarios.map((f) =>
            extrasDe.has(f.id) ? { ...f, diasTrabalhados: f.diasTrabalhados + 1, minutosExtras: f.minutosExtras + (extrasDe.get(f.id) ?? 0) } : f,
          ),
        },
      };
    }
  }
  const comercial = processarDiaComercial(empresa.comercial, data, contextoComercial(ctx), rngInicial, minutosOntem);
  if (comercial.comercial !== empresa.comercial) empresa = { ...empresa, comercial: comercial.comercial };
  const rh = processarDiaRh(empresa.rh, data, contextoRh(ctx, data), comercial.rng);
  if (rh.rh !== empresa.rh) empresa = { ...empresa, rh: rh.rh };
  eventos.push(...rh.eventos);

  // Contratos: fim do aviso (a rescisão sai antes do fechamento do mês), fim da experiência e propostas sem resposta.
  const contratos = processarContratos(empresa, data, ctx);
  empresa = contratos.empresa;
  eventos.push(...contratos.eventos);

  // Fecha meses e gera contas até alcançar a competência atual (também cobre saltos de vários meses).
  while (compararDatas(primeiroDia(empresa.ultimaCompetenciaGerada), primeiroDia(competencia)) < 0) {
    const fechada = empresa.ultimaCompetenciaGerada;
    const fechamento = fecharCompetencia(empresa, fechada);
    const folha = calcularFolha(empresa, fechada, ctx);
    const { apuracao, conta } = apurarCompetencia(empresa, fechada, folha, ctx);
    const nova = proximaCompetencia(fechada);
    empresa = {
      ...empresa,
      fechamentos: [...empresa.fechamentos, fechamento],
      fiscal: [...empresa.fiscal, apuracao],
      rh: {
        ...empresa.rh,
        folhas: folha.itens.length > 0 ? [...empresa.rh.folhas, folha] : empresa.rh.folhas,
        // As horas extras do mês foram pagas nesta folha.
        funcionarios: empresa.rh.funcionarios.map((f) => (f.minutosExtras > 0 ? { ...f, minutosExtras: 0 } : f)),
      },
      contas: [
        ...contasDaFolha(empresa, folha, ctx),
        ...(conta ? [conta] : []),
        ...gerarContasDaCompetencia(nova, empresa.dados, ctx),
      ],
      ultimaCompetenciaGerada: nova,
    };
    empresa = comprarValeTransporte(empresa, nova, ctx);
    eventos.push({ tipo: 'mes_fechado', data, fechamento });
  }

  const decimos = atualizarDecimos(empresa, data, ctx);
  empresa = decimos.empresa;
  eventos.push(...decimos.eventos, ...eventosDeFerias(empresa, data));

  // Hoje: quem falta, se atrasa ou traz atestado, e quem recebe proposta de outra empresa.
  let rng = rh.rng;
  if (ctx.calendario.ehDiaDeExpediente(data)) {
    const config = ctx.economia.recrutamento;
    const ocorrencias = sortearOcorrencias(empresa.rh, data, config, rng);
    const propostas = sortearPropostas(ocorrencias.rh, data, config, ocorrencias.rng);
    rng = propostas.rng;
    if (propostas.rh !== empresa.rh) empresa = { ...empresa, rh: propostas.rh };
    eventos.push(...ocorrencias.eventos, ...propostas.eventos);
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
  return { empresa, eventos, rng };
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

// ---- equipe -------------------------------------------------------------

/** Publica a vaga e paga o anúncio. */
export function publicarVaga(empresa: EstadoEmpresa, nova: NovaVaga, data: DataISO, ctx: ContextoEmpresa): { empresa: EstadoEmpresa; vaga: Vaga } {
  const r = publicarVagaRh(empresa.rh, nova, data, contextoRh(ctx, data));
  const custo = reaisParaCentavos(ctx.economia.recrutamento.custo_publicacao);
  let nova2 = { ...empresa, rh: r.rh };
  if (custo > 0) nova2 = lancar(nova2, data, `Anúncio da vaga: ${ctx.economia.recrutamento.cargo} (${r.vaga.nivel})`, -custo, 'recrutamento');
  return { empresa: nova2, vaga: r.vaga };
}

export function cancelarVaga(empresa: EstadoEmpresa, vagaId: number): EstadoEmpresa {
  return { ...empresa, rh: cancelarVagaRh(empresa.rh, vagaId) };
}

export function entrevistarCandidato(
  empresa: EstadoEmpresa,
  candidatoId: number,
  perguntas: string[],
  data: DataISO,
  ctx: ContextoEmpresa,
  rng: EstadoRng,
): { empresa: EstadoEmpresa; rng: EstadoRng } {
  const r = entrevistar(empresa.rh, candidatoId, perguntas, contextoRh(ctx, data), rng);
  return { empresa: { ...empresa, rh: r.rh }, rng: r.rng };
}

export function estacaoLivreDaEmpresa(empresa: EstadoEmpresa, ctx: ContextoEmpresa): number | null {
  return estacaoLivre(empresa.rh, ctx.economia.inicial.sala.estacoes_de_trabalho);
}

export function proporSalario(
  empresa: EstadoEmpresa,
  candidatoId: number,
  salario: Centavos,
  data: DataISO,
  ctx: ContextoEmpresa,
): { empresa: EstadoEmpresa; resultado: ResultadoPropostaRh } {
  const r = fazerProposta(empresa.rh, candidatoId, salario, data, estacaoLivreDaEmpresa(empresa, ctx), contextoRh(ctx, data));
  return { empresa: { ...empresa, rh: r.rh }, resultado: r.resultado };
}

export function aceitarContraproposta(empresa: EstadoEmpresa, candidatoId: number, data: DataISO, ctx: ContextoEmpresa) {
  const r = aceitarContrapropostaRh(empresa.rh, candidatoId, data, estacaoLivreDaEmpresa(empresa, ctx), contextoRh(ctx, data));
  return { empresa: { ...empresa, rh: r.rh }, funcionario: r.funcionario };
}

export function dispensarCandidato(empresa: EstadoEmpresa, candidatoId: number): EstadoEmpresa {
  return { ...empresa, rh: dispensarCandidatoRh(empresa.rh, candidatoId) };
}

// ---- pessoal (férias, disciplina, desligamentos) ---------------------------

export {
  aceitarPedidoDeDemissao,
  cancelarFerias,
  chanceDeAcordo,
  cobrirProposta,
  darAumento,
  definirHorasExtrasDaEquipe,
  desligarFuncionario,
  manterExperiencia,
  programarFerias,
  proporAcordo,
  simularDesligamento,
  simularFerias,
  tratarOcorrencia,
  type PedidoDeFerias,
  type ResultadoDesligamento,
  type SimulacaoDesligamento,
  type SimulacaoFerias,
} from './pessoal';
export { calcularFolha, custoMensalDeHorasExtras, custoValeTransporte, decimoPagoDe, fgtsDoContrato } from './folhaEmpresa';
