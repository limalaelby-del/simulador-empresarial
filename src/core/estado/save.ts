/**
 * Serialização, validação e migração de saves (D-010).
 *
 * Cada mudança no formato do estado ganha uma migração em MIGRACOES, de modo
 * que saves antigos continuem abrindo nas versões novas do jogo.
 */

import { ehDataValida } from '../datas/data';
import { ehVelocidadeValida } from '../tempo/relogio';
import { VERSAO_SAVE_ATUAL, type EstadoJogo } from './estado';

export type ResultadoCarga = { ok: true; estado: EstadoJogo } | { ok: false; erro: string };

/** Migração da versão N para N+1, indexada pela versão de origem. */
type Migracao = (dados: Record<string, unknown>) => Record<string, unknown>;
const MIGRACOES: Record<number, Migracao> = {
  // Versão 2 (etapa 3): a empresa passa a existir. Saves antigos abrem sem empresa e vão para a tela de criação.
  1: (d) => ({ ...d, versaoSave: 2, empresa: null }),
  2: migrarParaV3,
  // Versão 4 (etapa 4): vagas, candidatos, funcionários e folha. A empresa antiga começa sem equipe.
  3: (d) => ({
    ...d,
    versaoSave: 4,
    empresa: ehObjeto(d.empresa) ? { ...d.empresa, rh: { vagas: [], candidatos: [], funcionarios: [], folhas: [], proximoId: 1 } } : d.empresa,
  }),
  // Versão 5: desligamentos (rescisões concluídas) e aviso-prévio trabalhado. Ninguém foi desligado antes.
  4: (d) => ({
    ...d,
    versaoSave: 5,
    empresa:
      ehObjeto(d.empresa) && ehObjeto(d.empresa.rh) ? { ...d.empresa, rh: { ...d.empresa.rh, desligamentos: [] } } : d.empresa,
  }),
  5: migrarParaV6,
};

/**
 * Versão 6 (etapa 5): férias, ocorrências, horas extras, 13º em parcelas e
 * vale-transporte. Quem já estava contratado fica como prazo indeterminado
 * (a experiência só existe para contratações novas) e o aviso em curso era da empresa.
 */
function migrarParaV6(d: Record<string, unknown>): Record<string, unknown> {
  const empresa = d.empresa;
  if (!ehObjeto(empresa) || !ehObjeto(empresa.rh)) return { ...d, versaoSave: 6 };
  const rh = empresa.rh;
  const funcionario = (f: unknown) =>
    ehObjeto(f)
      ? {
          ...f,
          ...(ehObjeto(f.aviso) ? { aviso: { ...f.aviso, modalidade: 'sem_justa_causa' } } : {}),
          experiencia: null,
          ferias: [],
          ocorrencias: [],
          minutosExtras: 0,
          propostaExterna: null,
          semPropostaAte: null,
          semAcordoAte: null,
        }
      : f;
  const desligamentos = Array.isArray(rh.desligamentos)
    ? rh.desligamentos.map((x) => (ehObjeto(x) ? { ...x, funcionario: funcionario(x.funcionario) } : x))
    : rh.desligamentos;
  return {
    ...d,
    versaoSave: 6,
    empresa: {
      ...empresa,
      rh: {
        ...rh,
        funcionarios: Array.isArray(rh.funcionarios) ? rh.funcionarios.map(funcionario) : rh.funcionarios,
        desligamentos,
        horasExtrasPorDia: 0,
        decimos: [],
        valesTransporte: [],
      },
    },
  };
}

/** Reputação de quem já tinha empresa antes dos clientes existirem (a mesma de data/economia/comercial.json). */
const REPUTACAO_DE_SAVES_ANTIGOS = 50;

/**
 * Versão 3: clientes, projetos, notas fiscais e apuração do Simples.
 * A empresa antiga começa sem clientes (o primeiro aparece no dia seguinte) e
 * os meses já fechados entram no histórico fiscal com receita zero.
 */
function migrarParaV3(d: Record<string, unknown>): Record<string, unknown> {
  const empresa = d.empresa;
  if (!ehObjeto(empresa)) return { ...d, versaoSave: 3 };
  const tempo = ehObjeto(d.tempo) ? d.tempo : {};
  const dados = ehObjeto(empresa.dados) ? empresa.dados : {};
  const fechamentos = Array.isArray(empresa.fechamentos) ? empresa.fechamentos : [];
  const fiscal = fechamentos.filter(ehObjeto).map((f) => ({
    competencia: f.competencia,
    receita: 0,
    folha: dados.proLabore,
    rbt12: 0,
    fatorR: 0,
    anexo: 'V',
    faixa: 1,
    aliquotaNominal: '',
    aliquotaEfetiva: 0,
    das: 0,
    metodo: 'proprio_mes',
  }));
  return {
    ...d,
    versaoSave: 3,
    empresa: {
      ...empresa,
      fiscal,
      comercial: {
        reputacao: REPUTACAO_DE_SAVES_ANTIGOS,
        oportunidades: [],
        projetos: [],
        notas: [],
        proximaOportunidadeEm: typeof tempo.data === 'string' ? tempo.data : '2026-01-01',
        proximoId: 1,
        proximaNota: 1,
      },
    },
  };
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function ehNumeroFinito(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor);
}

export function serializarSave(estado: EstadoJogo): string {
  return JSON.stringify(estado);
}

function validarEstado(d: Record<string, unknown>): string | null {
  if (!ehNumeroFinito(d.seed)) return 'seed ausente ou inválida';
  if (!ehNumeroFinito(d.rng) || !Number.isInteger(d.rng) || d.rng < 0 || d.rng > 0xffffffff) return 'estado do gerador aleatório inválido';
  const tempo = d.tempo;
  if (!ehObjeto(tempo)) return 'bloco "tempo" ausente';
  if (typeof tempo.data !== 'string' || !ehDataValida(tempo.data)) return 'data do jogo inválida';
  if (!ehNumeroFinito(tempo.fracaoDia) || tempo.fracaoDia < 0 || tempo.fracaoDia >= 1) return 'fração do dia inválida';
  if (!ehVelocidadeValida(tempo.velocidade)) return 'velocidade inválida';
  const mundo = d.mundo;
  if (!ehObjeto(mundo)) return 'bloco "mundo" ausente';
  const j = mundo.jogador;
  if (j !== null) {
    if (!ehObjeto(j)) return 'jogador inválido';
    if (!ehNumeroFinito(j.x) || !ehNumeroFinito(j.y)) return 'posição do jogador inválida';
    if (!['cima', 'baixo', 'esquerda', 'direita'].includes(j.direcao as string)) return 'direção do jogador inválida';
  }
  return validarEmpresa(d.empresa);
}

function ehCentavos(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor);
}

const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;

function validarEmpresa(e: unknown): string | null {
  if (e === null) return null;
  if (!ehObjeto(e)) return 'bloco "empresa" inválido';
  const dados = e.dados;
  if (!ehObjeto(dados)) return 'dados da empresa ausentes';
  for (const campo of ['razaoSocial', 'nomeFantasia', 'segmento', 'naturezaJuridica', 'cidade', 'objetivo']) {
    if (typeof dados[campo] !== 'string') return `campo "${campo}" da empresa inválido`;
  }
  if (!ehObjeto(dados.logotipo)) return 'logotipo da empresa inválido';
  if (!ehCentavos(dados.capitalInicial) || !ehCentavos(dados.proLabore)) return 'valores da empresa inválidos';
  if (typeof e.dataAbertura !== 'string' || !ehDataValida(e.dataAbertura)) return 'data de abertura inválida';
  if (!ehCentavos(e.saldo)) return 'saldo da empresa inválido';
  if (!Array.isArray(e.extrato) || !Array.isArray(e.contas) || !Array.isArray(e.fechamentos)) return 'registros financeiros inválidos';
  for (const l of e.extrato) {
    if (!ehObjeto(l) || !ehCentavos(l.valor) || !ehCentavos(l.saldoApos) || typeof l.data !== 'string') return 'lançamento do extrato inválido';
  }
  for (const c of e.contas) {
    if (!ehObjeto(c) || typeof c.id !== 'string' || !ehCentavos(c.valor) || typeof c.vencimento !== 'string') return 'conta a pagar inválida';
  }
  if (typeof e.ultimaCompetenciaGerada !== 'string' || !COMPETENCIA.test(e.ultimaCompetenciaGerada)) return 'competência da empresa inválida';
  if (!ehCentavos(e.proximoLancamento) || e.proximoLancamento < 1) return 'numeração do extrato inválida';
  if (!Array.isArray(e.fiscal)) return 'histórico fiscal inválido';
  for (const a of e.fiscal) {
    if (!ehObjeto(a) || typeof a.competencia !== 'string' || !ehCentavos(a.receita) || !ehCentavos(a.folha)) return 'apuração fiscal inválida';
  }
  return validarComercial(e.comercial) ?? validarRh(e.rh);
}

function validarRh(rh: unknown): string | null {
  if (!ehObjeto(rh)) return 'bloco "rh" ausente';
  if (
    !Array.isArray(rh.vagas) ||
    !Array.isArray(rh.candidatos) ||
    !Array.isArray(rh.funcionarios) ||
    !Array.isArray(rh.folhas) ||
    !Array.isArray(rh.desligamentos)
  ) {
    return 'registros de RH inválidos';
  }
  if (!ehCentavos(rh.proximoId) || rh.proximoId < 1) return 'numeração do RH inválida';
  for (const v of rh.vagas) {
    if (!ehObjeto(v) || !ehCentavos(v.id) || !ehCentavos(v.salario) || !ehData(v.encerraEm)) return 'vaga inválida';
    if (!['aberta', 'preenchida', 'expirada', 'cancelada'].includes(v.situacao as string)) return 'situação de vaga inválida';
  }
  for (const c of rh.candidatos) {
    if (!ehObjeto(c) || !ehCentavos(c.id) || !ehCentavos(c.pretensao) || !ehCentavos(c.pretensaoMinima) || !ehData(c.disponivelAte)) {
      return 'candidato inválido';
    }
    if (!Array.isArray(c.respostas) || !Array.isArray(c.historico)) return 'candidato inválido';
  }
  for (const f of rh.funcionarios) {
    if (!ehObjeto(f) || !ehCentavos(f.id) || !ehCentavos(f.salario) || !ehData(f.admissao) || !ehCentavos(f.estacao)) return 'funcionário inválido';
    if (!ehNumeroFinito(f.tecnica) || !ehNumeroFinito(f.comportamento) || !ehCentavos(f.diasTrabalhados)) return 'funcionário inválido';
    if (f.aviso !== undefined) {
      if (!ehObjeto(f.aviso) || !ehData(f.aviso.comunicadoEm) || !ehData(f.aviso.ultimoDia) || !ehCentavos(f.aviso.diasIndenizados)) {
        return 'aviso-prévio inválido';
      }
      if (!['sem_justa_causa', 'pedido_de_demissao'].includes(f.aviso.modalidade as string)) return 'aviso-prévio inválido';
    }
    const problema = validarContratoDoFuncionario(f);
    if (problema) return problema;
  }
  if (!ehCentavos(rh.horasExtrasPorDia) || rh.horasExtrasPorDia < 0) return 'horas extras inválidas';
  if (!Array.isArray(rh.decimos) || !Array.isArray(rh.valesTransporte)) return 'registros de RH inválidos';
  for (const p of rh.decimos) {
    if (!ehObjeto(p) || !ehCentavos(p.ano) || (p.parcela !== 1 && p.parcela !== 2) || !Array.isArray(p.itens)) return 'parcela do 13º inválida';
    for (const i of p.itens) if (!ehObjeto(i) || !ehCentavos(i.funcionarioId) || !ehCentavos(i.bruto) || !ehCentavos(i.liquido)) return 'parcela do 13º inválida';
  }
  for (const v of rh.valesTransporte) {
    if (!ehObjeto(v) || typeof v.competencia !== 'string' || !COMPETENCIA.test(v.competencia) || !Array.isArray(v.itens)) return 'vale-transporte inválido';
    for (const i of v.itens) if (!ehObjeto(i) || !ehCentavos(i.funcionarioId) || !ehCentavos(i.valor)) return 'vale-transporte inválido';
  }
  for (const d of rh.desligamentos) {
    if (!ehObjeto(d) || !ehObjeto(d.funcionario) || !ehData(d.comunicadoEm) || !MODALIDADES.includes(d.modalidade as string)) {
      return 'desligamento inválido';
    }
    const c = d.calculo;
    if (!ehObjeto(c) || !ehData(c.ultimoDia) || !Array.isArray(c.verbas) || !ehCentavos(c.bruto) || !ehCentavos(c.liquido) || !ehCentavos(c.custoTotal)) {
      return 'desligamento inválido';
    }
  }
  for (const folha of rh.folhas) {
    if (!ehObjeto(folha) || typeof folha.competencia !== 'string' || !Array.isArray(folha.itens)) return 'folha inválida';
    for (const i of folha.itens) if (!ehObjeto(i) || !ehCentavos(i.bruto) || !ehCentavos(i.liquido) || !ehCentavos(i.fgts)) return 'folha inválida';
  }
  return null;
}

const MODALIDADES = [
  'sem_justa_causa',
  'justa_causa',
  'pedido_de_demissao',
  'acordo_entre_as_partes',
  'termino_contrato_prazo_determinado',
  'rescisao_antecipada_experiencia',
];

const TIPOS_OCORRENCIA = ['falta', 'atraso', 'atestado', 'advertencia', 'suspensao'];

/** Experiência, férias, ocorrências e propostas do funcionário (versão 6). */
function validarContratoDoFuncionario(f: Record<string, unknown>): string | null {
  const e = f.experiencia;
  if (e !== null) {
    if (!ehObjeto(e) || !ehData(e.termino) || (e.prorrogacao !== null && !ehData(e.prorrogacao)) || typeof e.encerrarNoTermino !== 'boolean') {
      return 'contrato de experiência inválido';
    }
  }
  if (!Array.isArray(f.ferias) || !Array.isArray(f.ocorrencias)) return 'funcionário inválido';
  for (const x of f.ferias) {
    if (!ehObjeto(x) || !ehCentavos(x.id) || !ehCentavos(x.periodo) || !ehData(x.inicio) || !ehData(x.pagamento)) return 'férias inválidas';
    if (!ehCentavos(x.dias) || !ehCentavos(x.abono) || !ehCentavos(x.diasEmDobro) || !ehObjeto(x.recibo)) return 'férias inválidas';
    const r = x.recibo;
    for (const campo of ['ferias', 'terco', 'dobra', 'abono', 'tercoAbono', 'bruto', 'baseInss', 'inss', 'irrf', 'liquido', 'fgts']) {
      if (!ehCentavos(r[campo])) return 'recibo de férias inválido';
    }
  }
  for (const o of f.ocorrencias) {
    if (!ehObjeto(o) || !ehCentavos(o.id) || !TIPOS_OCORRENCIA.includes(o.tipo as string) || !ehData(o.data)) return 'ocorrência inválida';
    if (o.medida !== undefined && !['advertencia', 'suspensao', 'relevada'].includes(o.medida as string)) return 'ocorrência inválida';
  }
  if (!ehCentavos(f.minutosExtras) || f.minutosExtras < 0) return 'horas extras inválidas';
  const p = f.propostaExterna;
  if (p !== null && (!ehObjeto(p) || !ehCentavos(p.salario) || !ehData(p.respostaAte) || !ehData(p.recebidaEm))) return 'proposta externa inválida';
  for (const campo of ['semPropostaAte', 'semAcordoAte']) if (f[campo] !== null && !ehData(f[campo])) return 'funcionário inválido';
  return null;
}

function ehData(valor: unknown): valor is string {
  return typeof valor === 'string' && ehDataValida(valor);
}

function validarComercial(c: unknown): string | null {
  if (!ehObjeto(c)) return 'bloco "comercial" ausente';
  if (!ehNumeroFinito(c.reputacao) || c.reputacao < 0 || c.reputacao > 100) return 'reputação inválida';
  if (!Array.isArray(c.oportunidades) || !Array.isArray(c.projetos) || !Array.isArray(c.notas)) return 'registros comerciais inválidos';
  if (!ehData(c.proximaOportunidadeEm)) return 'data do próximo cliente inválida';
  if (!ehCentavos(c.proximoId) || !ehCentavos(c.proximaNota)) return 'numeração comercial inválida';
  for (const o of c.oportunidades) {
    if (!ehObjeto(o) || !ehCentavos(o.id) || !ehCentavos(o.valorSugerido) || !ehCentavos(o.valorMaximo) || !ehData(o.validaAte)) {
      return 'proposta de cliente inválida';
    }
  }
  for (const p of c.projetos) {
    if (!ehObjeto(p) || !ehCentavos(p.id) || !ehCentavos(p.valor) || !ehCentavos(p.minutosTotais) || !ehCentavos(p.minutosFeitos)) {
      return 'projeto inválido';
    }
    if (!ehData(p.prazo) || !ehData(p.aceitoEm) || (p.entregueEm !== null && !ehData(p.entregueEm))) return 'datas de projeto inválidas';
  }
  for (const n of c.notas) {
    if (!ehObjeto(n) || !ehCentavos(n.numero) || !ehCentavos(n.valor) || !ehData(n.vencimento) || !ehData(n.recebimentoPrevisto)) {
      return 'nota fiscal inválida';
    }
    if (typeof n.competencia !== 'string' || !COMPETENCIA.test(n.competencia)) return 'competência de nota fiscal inválida';
  }
  return null;
}

export function carregarSave(texto: string): ResultadoCarga {
  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch {
    return { ok: false, erro: 'o arquivo de save não é um JSON válido' };
  }
  if (!ehObjeto(dados)) return { ok: false, erro: 'o save não contém um objeto' };

  let versao = dados.versaoSave;
  if (!ehNumeroFinito(versao) || !Number.isInteger(versao) || versao < 1) {
    return { ok: false, erro: 'versão do save ausente ou inválida' };
  }
  if (versao > VERSAO_SAVE_ATUAL) {
    return { ok: false, erro: `o save é de uma versão mais nova do jogo (${versao}); atualize o jogo` };
  }

  let atual: Record<string, unknown> = dados;
  while (versao < VERSAO_SAVE_ATUAL) {
    const migrar = MIGRACOES[versao];
    if (!migrar) return { ok: false, erro: `não há migração da versão ${versao} do save` };
    atual = migrar(atual);
    versao += 1;
  }

  const problema = validarEstado(atual);
  if (problema) return { ok: false, erro: problema };
  return { ok: true, estado: atual as unknown as EstadoJogo };
}
