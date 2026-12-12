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
  // Exemplo para o futuro: 1: (d) => ({ ...d, versaoSave: 2, empresa: null }),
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
