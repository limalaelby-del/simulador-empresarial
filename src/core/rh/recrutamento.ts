/**
 * Recrutamento: publicar vagas, receber candidatos coerentes, entrevistar,
 * fazer proposta e contratar. A aleatoriedade (quem se candidata, como é a
 * pessoa, como responde) vem do gerador do save (D-009).
 */

import { compararDatas, somarDias, type DataISO } from '../datas/data';
import { reaisParaCentavos, type Centavos } from '../dinheiro/dinheiro';
import { proximoAleatorio, proximoInteiro, type EstadoRng } from '../rng/rng';
import type {
  Candidato,
  ConfigRecrutamento,
  ContratoExperiencia,
  EmpregoAnterior,
  EstadoRh,
  EventoRh,
  Faixa,
  Funcionario,
  NivelCargo,
  PerguntaEntrevista,
  Vaga,
} from './tipos';

export interface CalendarioRh {
  ehDiaDeExpediente(data: DataISO): boolean;
}

export interface ContextoRh {
  config: ConfigRecrutamento;
  calendario: CalendarioRh;
  /** Menor salário permitido (salário mínimo vigente). */
  salarioMinimo: Centavos;
}

export function criarRh(): EstadoRh {
  return { vagas: [], candidatos: [], funcionarios: [], folhas: [], desligamentos: [], proximoId: 1, horasExtrasPorDia: 0, decimos: [], valesTransporte: [] };
}

export function nivelPorId(id: string, config: ConfigRecrutamento): NivelCargo {
  const nivel = config.niveis.find((n) => n.id === id);
  if (!nivel) throw new RangeError(`Nível desconhecido: ${id}`);
  return nivel;
}

export function salarioDeMercado(nivel: string, config: ConfigRecrutamento): Centavos {
  return reaisParaCentavos(nivelPorId(nivel, config).salario_mercado);
}

// ---- utilidades de sorteio ------------------------------------------------

function sortear(rng: EstadoRng, min: string | number, max: string | number): [number, EstadoRng] {
  const [v, novo] = proximoAleatorio(rng);
  const a = Number(min);
  return [a + v * (Number(max) - a), novo];
}

function escolher<T>(lista: readonly T[], rng: EstadoRng): [T, EstadoRng] {
  const [i, novo] = proximoInteiro(rng, 0, lista.length - 1);
  return [lista[i]!, novo];
}

/** Escolhe `n` itens distintos, na ordem sorteada. */
function escolherVarios<T>(lista: readonly T[], n: number, rngInicial: EstadoRng): [T[], EstadoRng] {
  const restantes = [...lista];
  const escolhidos: T[] = [];
  let rng = rngInicial;
  while (escolhidos.length < n && restantes.length > 0) {
    const [i, r] = proximoInteiro(rng, 0, restantes.length - 1);
    rng = r;
    escolhidos.push(restantes.splice(i, 1)[0]!);
  }
  return [escolhidos, rng];
}

function limitar(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function arredondarSalario(valor: number, config: ConfigRecrutamento): Centavos {
  const passo = reaisParaCentavos(config.candidato.arredondar_salario_para);
  return Math.max(passo, Math.round(valor / passo) * passo);
}

// ---- vagas ---------------------------------------------------------------

export interface NovaVaga {
  nivel: string;
  salario: Centavos;
  quantidade: number;
}

export function validarVaga(nova: NovaVaga, ctx: ContextoRh): string | null {
  if (!ctx.config.niveis.some((n) => n.id === nova.nivel)) return 'Escolha o nível da vaga.';
  if (!Number.isSafeInteger(nova.salario) || nova.salario < ctx.salarioMinimo) {
    return 'O salário não pode ser menor que o salário mínimo.';
  }
  if (!Number.isInteger(nova.quantidade) || nova.quantidade < 1 || nova.quantidade > ctx.config.vaga.quantidade_maxima) {
    return `Quantidade de vagas: de 1 a ${ctx.config.vaga.quantidade_maxima}.`;
  }
  return null;
}

export function publicarVaga(rh: EstadoRh, nova: NovaVaga, data: DataISO, ctx: ContextoRh): { rh: EstadoRh; vaga: Vaga } {
  const erro = validarVaga(nova, ctx);
  if (erro) throw new RangeError(erro);
  const vaga: Vaga = {
    id: rh.proximoId,
    nivel: nova.nivel,
    salario: nova.salario,
    quantidade: nova.quantidade,
    contratados: 0,
    publicadaEm: data,
    encerraEm: somarDias(data, ctx.config.vaga.validade_dias),
    situacao: 'aberta',
  };
  return { rh: { ...rh, vagas: [...rh.vagas, vaga], proximoId: rh.proximoId + 1 }, vaga };
}

/** Candidatos ainda no processo (podem ser entrevistados ou receber proposta). */
export function candidatoAtivo(c: Candidato): boolean {
  return c.situacao === 'inscrito' || c.situacao === 'entrevistado' || c.situacao === 'contraproposta';
}

export function cancelarVaga(rh: EstadoRh, vagaId: number): EstadoRh {
  const vaga = rh.vagas.find((v) => v.id === vagaId);
  if (!vaga || (vaga.situacao !== 'aberta' && vaga.situacao !== 'expirada')) throw new RangeError('Essa vaga não está aberta.');
  return {
    ...rh,
    vagas: rh.vagas.map((v) => (v.id === vagaId ? { ...v, situacao: 'cancelada' as const } : v)),
    candidatos: rh.candidatos.map((c) => (c.vagaId === vagaId && candidatoAtivo(c) ? { ...c, situacao: 'dispensado' as const } : c)),
  };
}

// ---- candidatos -----------------------------------------------------------

function cargoPelaExperiencia(meses: number): string {
  if (meses < 12) return 'Estagiário(a) de desenvolvimento';
  if (meses < 36) return 'Desenvolvedor(a) júnior';
  if (meses < 84) return 'Desenvolvedor(a) pleno';
  return 'Desenvolvedor(a) sênior';
}

/**
 * Gera um candidato coerente para a vaga: a experiência define idade,
 * histórico, número de competências, a técnica esperada e a pretensão.
 * Devolve null quando a pessoa pede bem mais do que a vaga paga (não se candidata).
 */
export function gerarCandidato(
  rh: EstadoRh,
  vaga: Vaga,
  data: DataISO,
  ctx: ContextoRh,
  rngInicial: EstadoRng,
): [Candidato | null, EstadoRng] {
  const { config } = ctx;
  const c = config.candidato;
  let rng = rngInicial;
  let r: number;

  // Nível: quase sempre o da vaga; às vezes alguém um nível abaixo ou acima.
  let indice = config.niveis.findIndex((n) => n.id === vaga.nivel);
  [r, rng] = proximoInteiro(rng, 0, 99);
  if (r < c.nivel_vizinho.abaixo && indice > 0) indice -= 1;
  else if (r >= c.nivel_vizinho.abaixo && r < c.nivel_vizinho.abaixo + c.nivel_vizinho.acima && indice < config.niveis.length - 1) indice += 1;
  const nivel = config.niveis[indice]!;

  let anos: number;
  [anos, rng] = proximoInteiro(rng, nivel.experiencia_anos[0], nivel.experiencia_anos[1]);
  let mesesExtras: number;
  [mesesExtras, rng] = proximoInteiro(rng, anos === 0 ? 3 : 0, 11);
  const mesesTotais = anos * 12 + mesesExtras;

  let formacao: { nome: string; anos: number };
  [formacao, rng] = escolher(config.formacoes, rng);
  let inicio: number;
  [inicio, rng] = proximoInteiro(rng, c.idade_inicio_carreira[0], c.idade_inicio_carreira[1]);
  const idade = Math.max(18, inicio + anos + (mesesExtras >= 6 ? 1 : 0));

  // Histórico: empregos anteriores + o atual (ou último), dividindo os meses de carreira.
  let anteriores: number;
  [anteriores, rng] = proximoInteiro(rng, nivel.empregos_anteriores[0], nivel.empregos_anteriores[1]);
  const quantidade = Math.max(1, Math.min(anteriores + 1, Math.floor(mesesTotais / 6) || 1));
  const cortes: number[] = [];
  for (let i = 0; i < quantidade - 1; i++) {
    let corte: number;
    [corte, rng] = proximoInteiro(rng, 1, Math.max(1, mesesTotais - 1));
    cortes.push(corte);
  }
  cortes.sort((a, b) => a - b);
  const limites = [0, ...cortes, mesesTotais];
  const historico: EmpregoAnterior[] = [];
  let empresas: string[];
  [empresas, rng] = escolherVarios(config.empresas_anteriores, quantidade, rng);
  for (let i = 0; i < quantidade; i++) {
    const meses = Math.max(1, limites[i + 1]! - limites[i]!);
    historico.push({ empresa: empresas[i] ?? empresas[0]!, cargo: cargoPelaExperiencia(limites[i + 1]!), meses });
  }

  // Atributos escondidos. A técnica acompanha o nível e a experiência, com variação individual.
  const meio = (nivel.experiencia_anos[0] + nivel.experiencia_anos[1]) / 2;
  let u1: number;
  let u2: number;
  [u1, rng] = proximoAleatorio(rng);
  [u2, rng] = proximoAleatorio(rng);
  const ruido = (u1 + u2 - 1) * c.ruido_tecnica;
  const tecnica = Math.round(limitar(nivel.tecnica_base + (anos - meio) * 2 + ruido, 5, 98));
  let comportamento: number;
  let interesse: number;
  [comportamento, rng] = proximoInteiro(rng, 25, 95);
  [interesse, rng] = proximoInteiro(rng, 25, 95);

  // Pretensão: mercado do nível × (0,85 + 0,30 × técnica), com variação de ±5%.
  let variacao: number;
  [variacao, rng] = sortear(rng, '0.95', '1.05');
  const base = reaisParaCentavos(nivel.salario_mercado);
  const fator = Number(c.pretensao_por_tecnica[0]) + Number(c.pretensao_por_tecnica[1]) * (tecnica / 100);
  const pretensao = Math.max(ctx.salarioMinimo, arredondarSalario(base * fator * variacao, config));
  let desconto: number;
  [desconto, rng] = sortear(rng, c.pretensao_minima[0], c.pretensao_minima[1]);
  const pretensaoMinima = Math.max(ctx.salarioMinimo, Math.min(pretensao, arredondarSalario(pretensao * desconto, config)));

  let competencias: string[];
  let k: number;
  [k, rng] = proximoInteiro(rng, nivel.competencias[0], nivel.competencias[1]);
  [competencias, rng] = escolherVarios(config.competencias_tecnicas, k, rng);
  let comportamentais: string[];
  [comportamentais, rng] = escolherVarios(config.competencias_comportamentais, 2, rng);
  let primeiro: string;
  let sobrenome: string;
  [primeiro, rng] = escolher(config.nomes.primeiros, rng);
  [sobrenome, rng] = escolher(config.nomes.sobrenomes, rng);
  let disponivel: number;
  [disponivel, rng] = proximoInteiro(rng, c.disponivel_dias[0], c.disponivel_dias[1]);
  let visual: number;
  [visual, rng] = proximoInteiro(rng, 0, 0x7fffffff);

  if (pretensaoMinima > vaga.salario * Number(config.vaga.tolerancia_pretensao)) return [null, rng];

  return [
    {
      id: rh.proximoId,
      vagaId: vaga.id,
      nome: `${primeiro} ${sobrenome}`,
      idade,
      nivel: nivel.id,
      anosExperiencia: anos,
      formacao: formacao.nome,
      historico,
      competencias,
      comportamentais,
      pretensao,
      chegouEm: data,
      disponivelAte: somarDias(data, disponivel + Math.round(interesse / 25)),
      situacao: 'inscrito',
      entrevistas: 0,
      respostas: [],
      contraproposta: null,
      visual,
      tecnica,
      comportamento,
      interesse,
      pretensaoMinima,
    },
    rng,
  ];
}

/** Chance de alguém se candidatar hoje: cresce com o salário oferecido em relação ao mercado. */
export function chanceDeCandidatura(vaga: Vaga, config: ConfigRecrutamento): number {
  const razao = vaga.salario / salarioDeMercado(vaga.nivel, config);
  return Math.min(1, Number(config.vaga.chance_por_dia) * limitar(razao, 0.3, 1.6));
}

/**
 * Um dia do RH: vagas vencem, candidatos que esperaram demais desistem
 * (aceitam outra proposta) e, em dia de expediente, novos candidatos chegam.
 */
export function processarDiaRh(
  rhInicial: EstadoRh,
  data: DataISO,
  ctx: ContextoRh,
  rngInicial: EstadoRng,
): { rh: EstadoRh; eventos: EventoRh[]; rng: EstadoRng } {
  let rh = rhInicial;
  let rng = rngInicial;
  const eventos: EventoRh[] = [];

  const vencidas = rh.vagas.filter((v) => v.situacao === 'aberta' && compararDatas(v.encerraEm, data) < 0);
  if (vencidas.length > 0) {
    const ids = new Set(vencidas.map((v) => v.id));
    rh = { ...rh, vagas: rh.vagas.map((v) => (ids.has(v.id) ? { ...v, situacao: 'expirada' as const } : v)) };
    for (const v of vencidas) eventos.push({ tipo: 'vaga_expirada', data, vaga: { ...v, situacao: 'expirada' } });
  }

  const desistentes = rh.candidatos.filter((c) => candidatoAtivo(c) && compararDatas(c.disponivelAte, data) < 0);
  if (desistentes.length > 0) {
    const ids = new Set(desistentes.map((c) => c.id));
    rh = { ...rh, candidatos: rh.candidatos.map((c) => (ids.has(c.id) ? { ...c, situacao: 'desistiu' as const } : c)) };
    for (const c of desistentes) eventos.push({ tipo: 'candidato_desistiu', data, candidato: { ...c, situacao: 'desistiu' } });
  }

  if (ctx.calendario.ehDiaDeExpediente(data)) {
    for (const vaga of rh.vagas) {
      if (vaga.situacao !== 'aberta') continue;
      const inscritos = rh.candidatos.filter((c) => c.vagaId === vaga.id).length;
      if (inscritos >= ctx.config.vaga.maximo_candidatos) continue;
      const [sorte, r1] = proximoAleatorio(rng);
      rng = r1;
      if (sorte >= chanceDeCandidatura(vaga, ctx.config)) continue;
      const [candidato, r2] = gerarCandidato(rh, vaga, data, ctx, rng);
      rng = r2;
      if (!candidato) continue;
      rh = { ...rh, candidatos: [...rh.candidatos, candidato], proximoId: rh.proximoId + 1 };
      eventos.push({ tipo: 'candidatura', data, candidato, vaga });
    }
  }
  return { rh, eventos, rng };
}

// ---- entrevista -----------------------------------------------------------

/** Flexibilidade (0 a 100): quanto a pretensão mínima fica abaixo da pedida, na escala da configuração. */
export function flexibilidade(c: Candidato, config: ConfigRecrutamento): number {
  const folga = c.pretensao > 0 ? (c.pretensao - c.pretensaoMinima) / c.pretensao : 0;
  const menor = 1 - Number(config.candidato.pretensao_minima[1]);
  const maior = 1 - Number(config.candidato.pretensao_minima[0]);
  return Math.round(limitar(((folga - menor) / (maior - menor)) * 100, 0, 100));
}

function faixaDe(valor: number, config: ConfigRecrutamento): Faixa {
  const { fraco_ate, medio_ate } = config.entrevista.faixas;
  return valor <= fraco_ate ? 'fraco' : valor <= medio_ate ? 'medio' : 'bom';
}

export function perguntasDisponiveis(c: Candidato, config: ConfigRecrutamento): PerguntaEntrevista[] {
  const feitas = new Set(c.respostas.map((r) => r.pergunta));
  return config.perguntas.filter((p) => !feitas.has(p.id));
}

/** Entrevista (até 2 por candidato): cada pergunta revela uma pista sobre um atributo escondido. */
export function entrevistar(
  rh: EstadoRh,
  candidatoId: number,
  perguntas: string[],
  ctx: ContextoRh,
  rngInicial: EstadoRng,
): { rh: EstadoRh; rng: EstadoRng } {
  const { config } = ctx;
  const candidato = rh.candidatos.find((c) => c.id === candidatoId);
  if (!candidato || (candidato.situacao !== 'inscrito' && candidato.situacao !== 'entrevistado')) {
    throw new RangeError('Esse candidato não está mais no processo.');
  }
  if (candidato.entrevistas >= 2) throw new RangeError('Já foram feitas duas entrevistas com esse candidato.');
  if (perguntas.length < 1 || perguntas.length > config.entrevista.perguntas_por_entrevista) {
    throw new RangeError(`Escolha de 1 a ${config.entrevista.perguntas_por_entrevista} perguntas.`);
  }
  const disponiveis = new Map(perguntasDisponiveis(candidato, config).map((p) => [p.id, p]));
  let rng = rngInicial;
  const respostas = [...candidato.respostas];
  for (const id of perguntas) {
    const pergunta = disponiveis.get(id);
    if (!pergunta) throw new RangeError('Pergunta inválida ou já feita.');
    disponiveis.delete(id);
    const real =
      pergunta.atributo === 'flexibilidade' ? flexibilidade(candidato, config) : candidato[pergunta.atributo];
    const ruido = config.entrevista.ruido_avaliacao;
    const [desvio, r1] = proximoInteiro(rng, -ruido, ruido);
    rng = r1;
    const impressao = faixaDe(real + desvio, config);
    const [resposta, r2] = escolher(pergunta.respostas[impressao], rng);
    rng = r2;
    respostas.push({ pergunta: id, resposta, impressao });
  }
  const atualizado: Candidato = { ...candidato, respostas, entrevistas: candidato.entrevistas + 1, situacao: 'entrevistado' };
  return { rh: { ...rh, candidatos: rh.candidatos.map((c) => (c.id === candidatoId ? atualizado : c)) }, rng };
}

// ---- proposta e contratação ----------------------------------------------

export type ResultadoProposta =
  | { tipo: 'aceitou'; funcionario: Funcionario }
  | { tipo: 'contraproposta'; valor: Centavos }
  | { tipo: 'recusou' };

/** Salário que o candidato exige: quem está pouco interessado só aceita a pretensão cheia. */
export function salarioExigido(c: Candidato, config: ConfigRecrutamento): Centavos {
  return c.interesse < config.candidato.interesse_baixo ? c.pretensao : c.pretensaoMinima;
}

function vagaComLugar(rh: EstadoRh, c: Candidato): Vaga {
  const vaga = rh.vagas.find((v) => v.id === c.vagaId);
  if (!vaga || vaga.situacao === 'cancelada' || vaga.situacao === 'preenchida' || vaga.contratados >= vaga.quantidade) {
    throw new RangeError('Essa vaga já foi preenchida ou cancelada.');
  }
  return vaga;
}

/** Contrato de experiência: 45 dias, prorrogáveis uma vez por mais 45 (o limite legal de 90 está em clt.json). */
export function contratoDeExperiencia(admissao: DataISO, config: ConfigRecrutamento): ContratoExperiencia {
  const e = config.pessoal.experiencia;
  return {
    termino: somarDias(admissao, e.dias - 1),
    prorrogacao: e.prorrogacao_dias > 0 ? somarDias(admissao, e.dias + e.prorrogacao_dias - 1) : null,
    encerrarNoTermino: false,
  };
}

function contratar(rh: EstadoRh, c: Candidato, salario: Centavos, data: DataISO, estacao: number, config: ConfigRecrutamento): { rh: EstadoRh; funcionario: Funcionario } {
  const vaga = vagaComLugar(rh, c);
  const funcionario: Funcionario = {
    id: c.id,
    nome: c.nome,
    nivel: c.nivel,
    cargo: `${config.cargo} ${nivelPorId(c.nivel, config).nome.toLowerCase()}`,
    salario,
    admissao: data,
    estacao,
    visual: c.visual,
    tecnica: c.tecnica,
    comportamento: c.comportamento,
    diasTrabalhados: 0,
    experiencia: contratoDeExperiencia(data, config),
    ferias: [],
    ocorrencias: [],
    minutosExtras: 0,
    propostaExterna: null,
    semPropostaAte: null,
    semAcordoAte: null,
  };
  const contratados = vaga.contratados + 1;
  const preenchida = contratados >= vaga.quantidade;
  return {
    rh: {
      ...rh,
      funcionarios: [...rh.funcionarios, funcionario],
      vagas: rh.vagas.map((v) => (v.id === vaga.id ? { ...v, contratados, situacao: preenchida ? ('preenchida' as const) : v.situacao } : v)),
      candidatos: rh.candidatos.map((x) => {
        if (x.id === c.id) return { ...x, situacao: 'contratado' as const, contraproposta: null };
        if (preenchida && x.vagaId === vaga.id && candidatoAtivo(x)) return { ...x, situacao: 'dispensado' as const };
        return x;
      }),
    },
    funcionario,
  };
}

/**
 * Proposta formal. Aceita se o salário chega ao que o candidato exige; se
 * ficar perto (a partir de 90%), ele faz uma contraproposta; abaixo disso, recusa.
 * `estacao` é a mesa livre que o funcionário vai ocupar.
 */
export function fazerProposta(
  rh: EstadoRh,
  candidatoId: number,
  salario: Centavos,
  data: DataISO,
  estacao: number | null,
  ctx: ContextoRh,
): { rh: EstadoRh; resultado: ResultadoProposta } {
  const { config } = ctx;
  const c = rh.candidatos.find((x) => x.id === candidatoId);
  if (!c || c.situacao !== 'entrevistado') throw new RangeError('Só dá para fazer proposta depois da entrevista.');
  if (!Number.isSafeInteger(salario) || salario < ctx.salarioMinimo) throw new RangeError('O salário não pode ser menor que o salário mínimo.');
  vagaComLugar(rh, c);
  if (estacao === null) throw new RangeError('Não há mesa livre no escritório.');

  const exigido = salarioExigido(c, config);
  if (salario >= exigido) {
    const r = contratar(rh, c, salario, data, estacao, config);
    return { rh: r.rh, resultado: { tipo: 'aceitou', funcionario: r.funcionario } };
  }
  const atualizar = (x: Partial<Candidato>) => ({
    ...rh,
    candidatos: rh.candidatos.map((y) => (y.id === c.id ? { ...y, ...x } : y)),
  });
  if (salario >= exigido * Number(config.candidato.contraproposta_faixa)) {
    return { rh: atualizar({ situacao: 'contraproposta', contraproposta: exigido }), resultado: { tipo: 'contraproposta', valor: exigido } };
  }
  return { rh: atualizar({ situacao: 'recusou' }), resultado: { tipo: 'recusou' } };
}

export function aceitarContraproposta(
  rh: EstadoRh,
  candidatoId: number,
  data: DataISO,
  estacao: number | null,
  ctx: ContextoRh,
): { rh: EstadoRh; funcionario: Funcionario } {
  const c = rh.candidatos.find((x) => x.id === candidatoId);
  if (!c || c.situacao !== 'contraproposta' || c.contraproposta === null) throw new RangeError('Não há contraproposta deste candidato.');
  if (estacao === null) throw new RangeError('Não há mesa livre no escritório.');
  return contratar(rh, c, c.contraproposta, data, estacao, ctx.config);
}

export function dispensarCandidato(rh: EstadoRh, candidatoId: number): EstadoRh {
  const c = rh.candidatos.find((x) => x.id === candidatoId);
  if (!c || !candidatoAtivo(c)) throw new RangeError('Esse candidato não está mais no processo.');
  return { ...rh, candidatos: rh.candidatos.map((x) => (x.id === candidatoId ? { ...x, situacao: 'dispensado' as const } : x)) };
}

// ---- trabalho -------------------------------------------------------------

/** Minutos que o funcionário produz num dia de expediente (técnica, comportamento e adaptação). */
export function producaoDiaria(f: Funcionario, config: ConfigRecrutamento): number {
  const nivel = nivelPorId(f.nivel, config);
  const t = config.trabalho;
  const fatorTecnica = Number(t.fator_tecnica[0]) + Number(t.fator_tecnica[1]) * (f.tecnica / 100);
  const fatorComportamento = Number(t.fator_comportamento[0]) + Number(t.fator_comportamento[1]) * (f.comportamento / 100);
  const adaptacao = f.diasTrabalhados < t.adaptacao_dias ? Number(t.adaptacao_fator) : 1;
  const aviso = f.aviso?.modalidade === 'sem_justa_causa' ? Number(t.aviso_trabalhado_fator) : 1;
  return Math.round(nivel.producao_minutos_por_dia * fatorTecnica * fatorComportamento * adaptacao * aviso);
}

/** Funcionários que trabalharam no dia (admitidos antes dele). */
export function funcionariosNoDia(rh: EstadoRh, dia: DataISO): Funcionario[] {
  return rh.funcionarios.filter((f) => compararDatas(f.admissao, dia) < 0);
}

export function estacaoLivre(rh: EstadoRh, total: number): number | null {
  const ocupadas = new Set(rh.funcionarios.map((f) => f.estacao));
  for (let i = 0; i < total; i++) if (!ocupadas.has(i)) return i;
  return null;
}
