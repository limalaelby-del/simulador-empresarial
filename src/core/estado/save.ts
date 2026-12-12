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
};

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
