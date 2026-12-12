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
import type { Desligamento, FolhaMensal, Funcionario, ItemFolha, TipoAviso, Vaga } from '../rh/tipos';
import { calcularSalario, custoMensalDoFuncionario, diasNoMesDeAdmissao, salarioProporcional, type CustoMensal } from '../tributos/folha';
import { calcularRescisao, diasDeAvisoPrevio, type CalculoRescisao, type ModalidadeDesligamento } from '../tributos/rescisao';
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

function tabelasDaFolha(data: DataISO, ctx: ContextoEmpresa) {
  return {
    inss: vigenciaEm(ctx.legislacao.inss, data).vigencia,
    irrf: vigenciaEm(ctx.legislacao.irrf, data).vigencia,
    fgts: vigenciaEm(ctx.legislacao.fgts, data).vigencia,
    clt: vigenciaEm(ctx.legislacao.clt, data).vigencia,
  };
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

function itemDaFolha(f: Funcionario, competencia: string, tabelas: ReturnType<typeof tabelasDaFolha>): ItemFolha {
  const dias = competenciaDe(f.admissao) === competencia ? diasNoMesDeAdmissao(lerData(f.admissao).dia, tabelas.clt) : tabelas.clt.mes_comercial_dias;
  const calculo = calcularSalario(salarioProporcional(f.salario, dias, tabelas.clt), tabelas);
  return {
    funcionarioId: f.id,
    nome: f.nome,
    dias,
    bruto: calculo.bruto,
    inss: calculo.inss,
    irrf: calculo.irrf.imposto,
    liquido: calculo.liquido,
    fgts: calculo.fgts,
  };
}

/** Folha dos empregados na competência: salário proporcional no mês da admissão. */
export function calcularFolha(empresa: EstadoEmpresa, competencia: string, ctx: ContextoEmpresa): FolhaMensal {
  const tabelas = tabelasDaFolha(primeiroDia(competencia), ctx);
  const ultimo = diaDaCompetencia(competencia, 31);
  const itens: ItemFolha[] = empresa.rh.funcionarios
    .filter((f) => compararDatas(f.admissao, ultimo) <= 0)
    .map((f) => itemDaFolha(f, competencia, tabelas));
  return { competencia, itens };
}

/**
 * Contas da folha dos empregados: salários líquidos até o 5º dia útil do mês
 * seguinte, FGTS no dia 20 e INSS/IRRF retidos somados ao DARF do pró-labore.
 */
function contasDaFolha(contas: ContaAPagar[], folha: FolhaMensal, rescisoes: Desligamento[], ctx: ContextoEmpresa): ContaAPagar[] {
  if (folha.itens.length === 0 && rescisoes.length === 0) return contas;
  const { competencia } = folha;
  const nome = nomeDaCompetencia(competencia);
  const tabelas = tabelasDaFolha(primeiroDia(competencia), ctx);
  const proxima = proximaCompetencia(competencia);
  const { ano, mes } = lerData(primeiroDia(proxima));
  const regraSalario = tabelas.clt.pagamento_salario;
  const quintoDiaUtil = ctx.calendario.enesimoDiaUtil(ano, mes, regraSalario.dia_util_do_mes_seguinte);
  const soma = (campo: 'bruto' | 'inss' | 'irrf' | 'liquido' | 'fgts') => folha.itens.reduce((s, i) => s + i[campo], 0);
  const novas: ContaAPagar[] = folha.itens.length === 0 ? [] : [
    {
      id: `${competencia}:salarios`,
      descricao: `Salários ${nome} (líquido, ${folha.itens.length} ${folha.itens.length === 1 ? 'pessoa' : 'pessoas'})`,
      categoria: 'salarios',
      competencia,
      vencimento: ctx.calendario.ajustarVencimento(quintoDiaUtil, regraSalario.regra_dia_sem_banco),
      valor: soma('liquido'),
      pagaEm: null,
      detalhe: `Bruto ${formatarReais(soma('bruto'))} − INSS ${formatarReais(soma('inss'))} − IRRF ${formatarReais(soma('irrf'))}`,
      base: soma('bruto'),
    },
    {
      id: `${competencia}:fgts`,
      descricao: `FGTS ${nome} (8% dos salários)`,
      categoria: 'encargos',
      competencia,
      vencimento: ctx.calendario.ajustarVencimento(
        diaDaCompetencia(proxima, tabelas.fgts.vencimento.dia_do_mes_seguinte),
        tabelas.fgts.vencimento.regra_dia_nao_util,
      ),
      valor: soma('fgts'),
      pagaEm: null,
    },
  ];
  // INSS e IRRF dos empregados (folha e rescisões do mês) vão no mesmo DARF da DCTFWeb que o do pró-labore.
  const inssRetido = soma('inss') + rescisoes.reduce((s, d) => s + d.calculo.inss, 0);
  const irrfRetido = soma('irrf') + rescisoes.reduce((s, d) => s + d.calculo.irrf, 0);
  const retencoes = inssRetido + irrfRetido;
  const idDarf = `${competencia}:darf_pro_labore`;
  const darf = contas.find((c) => c.id === idDarf);
  const detalheEmpregados = `empregados: INSS ${formatarReais(inssRetido)} + IRRF ${formatarReais(irrfRetido)}`;
  let restantes = contas;
  if (retencoes > 0) {
    const inss = vigenciaEm(ctx.legislacao.inss, primeiroDia(competencia)).vigencia.contribuinte_individual_pro_labore.recolhimento;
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
          vencimento: ctx.calendario.ajustarVencimento(diaDaCompetencia(proxima, inss.dia_do_mes_seguinte), inss.regra_dia_nao_util),
          valor: retencoes,
          pagaEm: null,
          detalhe: detalheEmpregados,
        };
    restantes = darf ? contas.map((c) => (c.id === idDarf ? juntado : c)) : [...contas, juntado];
  }
  return [...restantes, ...novas];
}

/**
 * Folha do Fator R na competência: pró-labore bruto + salários brutos + FGTS.
 * (13º e férias entram na etapa 5; a CPP do Simples está no DAS e não conta.)
 * Saves antigos não guardam o bruto do pró-labore: usa o atual.
 */
function folhaDaCompetencia(empresa: EstadoEmpresa, competencia: string, folha: FolhaMensal | null): Centavos {
  const conta = empresa.contas.find((c) => c.id === `${competencia}:pro_labore`);
  const proLabore = conta ? (conta.base ?? empresa.dados.proLabore) : 0;
  const empregados = folha ? folha.itens.reduce((s, i) => s + i.bruto + i.fgts, 0) : 0;
  return proLabore + empregados + remuneracaoDasRescisoes(rescisoesDaCompetencia(empresa, competencia));
}

/**
 * Parte das rescisões que conta como folha no Fator R: saldo de salário, 13º
 * e o FGTS do mês. Indenizações (aviso indenizado, férias indenizadas) e a
 * multa do FGTS ficam de fora (A VALIDAR, D-041).
 */
function remuneracaoDasRescisoes(rescisoes: Desligamento[]): Centavos {
  return rescisoes.reduce(
    (s, d) => s + d.calculo.verbas.filter((v) => v.grupo === 'saldo_salario' || v.grupo === 'decimo_terceiro').reduce((t, v) => t + v.valor, 0) + d.calculo.fgtsRescisorio,
    0,
  );
}

function rescisoesDaCompetencia(empresa: EstadoEmpresa, competencia: string): Desligamento[] {
  return empresa.rh.desligamentos.filter((d) => competenciaDe(d.calculo.ultimoDia) === competencia);
}

/** Apura o Simples do mês que fechou e cria a conta do DAS (vence no mês seguinte). */
function apurarCompetencia(
  empresa: EstadoEmpresa,
  competencia: string,
  folha: FolhaMensal | null,
  ctx: ContextoEmpresa,
): { apuracao: ApuracaoMensal; conta: ContaAPagar | null } {
  const simples = vigenciaEm(ctx.legislacao.simples, primeiroDia(competencia)).vigencia;
  const atual = { competencia, receita: receitaDaCompetencia(empresa.comercial, competencia), folha: folhaDaCompetencia(empresa, competencia, folha) };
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

  // Trabalho de ontem: o dono mais quem já estava contratado (o funcionário começa no dia seguinte à admissão).
  const ontem = somarDias(data, -1);
  let minutosOntem = 0;
  if (ctx.calendario.ehDiaDeExpediente(ontem) && compararDatas(ontem, empresa.dataAbertura) >= 0) {
    const equipe = funcionariosNoDia(empresa.rh, ontem);
    const config = ctx.economia.recrutamento;
    minutosOntem = equipe.reduce((s, f) => s + producaoDiaria(f, config), ctx.economia.comercial.producao_do_dono_minutos_por_dia);
    if (equipe.length > 0) {
      const ids = new Set(equipe.map((f) => f.id));
      empresa = {
        ...empresa,
        rh: { ...empresa.rh, funcionarios: empresa.rh.funcionarios.map((f) => (ids.has(f.id) ? { ...f, diasTrabalhados: f.diasTrabalhados + 1 } : f)) },
      };
    }
  }
  const comercial = processarDiaComercial(empresa.comercial, data, contextoComercial(ctx), rngInicial, minutosOntem);
  if (comercial.comercial !== empresa.comercial) empresa = { ...empresa, comercial: comercial.comercial };
  const rh = processarDiaRh(empresa.rh, data, contextoRh(ctx, data), comercial.rng);
  if (rh.rh !== empresa.rh) empresa = { ...empresa, rh: rh.rh };

  // Quem terminou o aviso-prévio trabalhado ontem sai hoje (antes do fechamento do mês: o saldo de salário vai na rescisão).
  for (const f of empresa.rh.funcionarios.filter((x) => x.aviso && compararDatas(x.aviso.ultimoDia, data) < 0)) {
    const aviso = f.aviso!;
    const calculo = calcularRescisaoDe(empresa, f, 'sem_justa_causa', aviso.ultimoDia, aviso.diasIndenizados, ctx);
    const r = concluirDesligamento(empresa, f, 'sem_justa_causa', 'trabalhado', aviso.comunicadoEm, calculo, ctx);
    empresa = r.empresa;
    eventos.push({ tipo: 'desligamento', data, desligamento: r.desligamento });
  }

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
      rh: folha.itens.length > 0 ? { ...empresa.rh, folhas: [...empresa.rh.folhas, folha] } : empresa.rh,
      contas: [
        ...contasDaFolha(empresa.contas, folha, rescisoesDaCompetencia(empresa, fechada), ctx),
        ...(conta ? [conta] : []),
        ...gerarContasDaCompetencia(nova, empresa.dados, ctx),
      ],
      ultimaCompetenciaGerada: nova,
    };
    eventos.push({ tipo: 'mes_fechado', data, fechamento });
  }

  eventos.push(...rh.eventos);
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
  return { empresa, eventos, rng: rh.rng };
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

// ---- desligamento -------------------------------------------------------

/** FGTS do contrato já lançado nas folhas fechadas (base da multa rescisória). */
export function fgtsDoContrato(empresa: EstadoEmpresa, funcionarioId: number): Centavos {
  return empresa.rh.folhas.reduce((s, folha) => s + folha.itens.filter((i) => i.funcionarioId === funcionarioId).reduce((t, i) => t + i.fgts, 0), 0);
}

function tabelasDaRescisao(data: DataISO, ctx: ContextoEmpresa) {
  return tabelasDaFolha(data, ctx);
}

/** FGTS das folhas que ainda vão fechar antes do mês do último dia (para estimar a multa do aviso trabalhado). */
function fgtsAteOFim(empresa: EstadoEmpresa, f: Funcionario, ultimoDia: DataISO, ctx: ContextoEmpresa): Centavos {
  let total = fgtsDoContrato(empresa, f.id);
  const fim = competenciaDe(ultimoDia);
  for (let c = empresa.ultimaCompetenciaGerada; c < fim; c = proximaCompetencia(c)) {
    if (competenciaDe(f.admissao) > c) continue;
    total += itemDaFolha(f, c, tabelasDaFolha(primeiroDia(c), ctx)).fgts;
  }
  return total;
}

function calcularRescisaoDe(
  empresa: EstadoEmpresa,
  f: Funcionario,
  modalidade: ModalidadeDesligamento,
  ultimoDia: DataISO,
  diasAvisoIndenizado: number,
  ctx: ContextoEmpresa,
  fgts: Centavos = fgtsDoContrato(empresa, f.id),
): CalculoRescisao {
  return calcularRescisao(
    { salario: f.salario, admissao: f.admissao, ultimoDia, modalidade, diasAvisoIndenizado, fgtsDoContrato: fgts },
    tabelasDaRescisao(ultimoDia, ctx),
  );
}

export interface SimulacaoDesligamento {
  funcionario: Funcionario;
  diasDeAviso: number;
  /** Sai hoje; o aviso é pago sem trabalho. */
  indenizado: CalculoRescisao;
  /** Trabalha mais 30 dias com jornada reduzida; a rescisão é estimada. */
  trabalhado: { ultimoDia: DataISO; diasTrabalhados: number; diasIndenizados: number; calculo: CalculoRescisao; salariosNoAviso: Centavos };
  /** O que a justa causa custaria (só é permitida com falta grave registrada). */
  justaCausa: CalculoRescisao;
  justaCausaPermitida: boolean;
  motivoSemJustaCausa: string;
}

function exigirFuncionario(empresa: EstadoEmpresa, funcionarioId: number): Funcionario {
  const f = empresa.rh.funcionarios.find((x) => x.id === funcionarioId);
  if (!f) throw new RangeError('Esse funcionário não está mais na empresa.');
  return f;
}

/**
 * A justa causa exige falta grave (CLT, art. 482) comprovada. O jogo ainda não
 * registra faltas, advertências nem suspensões, então ela nunca é permitida.
 */
export function justaCausaPermitida(f: Funcionario): { permitida: boolean; motivo: string } {
  return {
    permitida: false,
    motivo: `Não há nenhuma falta grave registrada para ${f.nome}. Sem falta grave comprovada, a justa causa é revertida na Justiça do Trabalho.`,
  };
}

/** Compara o que custaria desligar o funcionário hoje em cada modalidade. */
export function simularDesligamento(empresa: EstadoEmpresa, funcionarioId: number, data: DataISO, ctx: ContextoEmpresa): SimulacaoDesligamento {
  const f = exigirFuncionario(empresa, funcionarioId);
  if (f.aviso) throw new RangeError(`${f.nome} já está cumprindo aviso-prévio.`);
  const clt = tabelasDaRescisao(data, ctx).clt;
  const diasDeAviso = diasDeAvisoPrevio(f.admissao, data, clt);
  const diasTrabalhados = Math.min(diasDeAviso, clt.aviso_previo.dias_trabalhados_no_aviso);
  const ultimoDia = somarDias(data, diasTrabalhados);
  const diasIndenizados = diasDeAviso - diasTrabalhados;
  const trabalhado = calcularRescisaoDe(empresa, f, 'sem_justa_causa', ultimoDia, diasIndenizados, ctx, fgtsAteOFim(empresa, f, ultimoDia, ctx));
  const justa = justaCausaPermitida(f);
  return {
    funcionario: f,
    diasDeAviso,
    indenizado: calcularRescisaoDe(empresa, f, 'sem_justa_causa', data, diasDeAviso, ctx),
    trabalhado: {
      ultimoDia,
      diasTrabalhados,
      diasIndenizados,
      calculo: trabalhado,
      salariosNoAviso: Number(BigInt(f.salario) * BigInt(diasTrabalhados) / BigInt(clt.mes_comercial_dias)),
    },
    justaCausa: calcularRescisaoDe(empresa, f, 'justa_causa', data, 0, ctx),
    justaCausaPermitida: justa.permitida,
    motivoSemJustaCausa: justa.motivo,
  };
}

/** Tira o funcionário da equipe, guarda o termo de rescisão e cria as contas (pagas em até 10 dias). */
function concluirDesligamento(
  empresa: EstadoEmpresa,
  f: Funcionario,
  modalidade: ModalidadeDesligamento,
  aviso: TipoAviso | null,
  comunicadoEm: DataISO,
  calculo: CalculoRescisao,
  ctx: ContextoEmpresa,
): { empresa: EstadoEmpresa; desligamento: Desligamento } {
  const { aviso: _aviso, ...semAviso } = f;
  void _aviso;
  const desligamento: Desligamento = { funcionario: semAviso, modalidade, aviso, comunicadoEm, calculo };
  const clt = tabelasDaRescisao(calculo.ultimoDia, ctx).clt;
  const vencimento = ctx.calendario.ajustarVencimento(calculo.prazoPagamento, clt.rescisao.regra_dia_nao_util);
  const competencia = competenciaDe(calculo.ultimoDia);
  const contas: ContaAPagar[] = [
    {
      id: `rescisao:${f.id}:verbas`,
      descricao: `Rescisão de ${f.nome} (líquido)`,
      categoria: 'salarios',
      competencia,
      vencimento,
      valor: calculo.liquido,
      pagaEm: null,
      detalhe: `Verbas ${formatarReais(calculo.bruto)} − INSS ${formatarReais(calculo.inss)} − IRRF ${formatarReais(calculo.irrf)}`,
      base: calculo.bruto,
    },
  ];
  const fgts = calculo.fgtsRescisorio + calculo.multaFgts;
  if (fgts > 0) {
    contas.push({
      id: `rescisao:${f.id}:fgts`,
      descricao: calculo.multaFgts > 0 ? `FGTS rescisório de ${f.nome} (com multa de ${calculo.percentualMulta}%)` : `FGTS rescisório de ${f.nome}`,
      categoria: 'encargos',
      competencia,
      vencimento,
      valor: fgts,
      pagaEm: null,
      detalhe:
        calculo.multaFgts > 0
          ? `FGTS do mês ${formatarReais(calculo.fgtsRescisorio)} + multa de ${calculo.percentualMulta}% sobre ${formatarReais(calculo.baseMulta)}`
          : `FGTS do mês ${formatarReais(calculo.fgtsRescisorio)}`,
    });
  }
  return {
    empresa: {
      ...empresa,
      rh: {
        ...empresa.rh,
        funcionarios: empresa.rh.funcionarios.filter((x) => x.id !== f.id),
        desligamentos: [...empresa.rh.desligamentos, desligamento],
      },
      contas: [...empresa.contas, ...contas],
    },
    desligamento,
  };
}

export type ResultadoDesligamento =
  | { tipo: 'desligado'; desligamento: Desligamento }
  | { tipo: 'cumprindo_aviso'; ultimoDia: DataISO };

/**
 * Desliga o funcionário. Sem justa causa: com aviso indenizado, sai hoje; com
 * aviso trabalhado, trabalha mais 30 dias (2 h a menos por dia) e a rescisão
 * acontece no dia seguinte ao último. A justa causa só com falta grave.
 */
export function desligarFuncionario(
  empresa: EstadoEmpresa,
  funcionarioId: number,
  modalidade: ModalidadeDesligamento,
  aviso: TipoAviso,
  data: DataISO,
  ctx: ContextoEmpresa,
): { empresa: EstadoEmpresa; resultado: ResultadoDesligamento } {
  const f = exigirFuncionario(empresa, funcionarioId);
  if (f.aviso) throw new RangeError(`${f.nome} já está cumprindo aviso-prévio.`);
  if (modalidade === 'justa_causa') {
    const justa = justaCausaPermitida(f);
    if (!justa.permitida) throw new RangeError(justa.motivo);
    const r = concluirDesligamento(empresa, f, modalidade, null, data, calcularRescisaoDe(empresa, f, modalidade, data, 0, ctx), ctx);
    return { empresa: r.empresa, resultado: { tipo: 'desligado', desligamento: r.desligamento } };
  }
  const sim = simularDesligamento(empresa, funcionarioId, data, ctx);
  if (aviso === 'indenizado') {
    const r = concluirDesligamento(empresa, f, modalidade, 'indenizado', data, sim.indenizado, ctx);
    return { empresa: r.empresa, resultado: { tipo: 'desligado', desligamento: r.desligamento } };
  }
  const t = sim.trabalhado;
  const comAviso: Funcionario = { ...f, aviso: { comunicadoEm: data, ultimoDia: t.ultimoDia, diasIndenizados: t.diasIndenizados } };
  return {
    empresa: { ...empresa, rh: { ...empresa.rh, funcionarios: empresa.rh.funcionarios.map((x) => (x.id === f.id ? comAviso : x)) } },
    resultado: { tipo: 'cumprindo_aviso', ultimoDia: t.ultimoDia },
  };
}
