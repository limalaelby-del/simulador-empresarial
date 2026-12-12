/**
 * Estado completo do jogo: dados puros e serializáveis em JSON.
 * Tudo o que precisa sobreviver a um recarregamento da página mora aqui.
 */

import { DATA_INICIAL_JOGO } from '../config/jogo';
import type { EstadoEmpresa } from '../empresa/tipos';
import { criarEstadoRng, type EstadoRng } from '../rng/rng';
import type { EstadoTempo } from '../tempo/relogio';

export const VERSAO_SAVE_ATUAL = 5;

export type Direcao = 'cima' | 'baixo' | 'esquerda' | 'direita';

export interface EstadoJogador {
  /** Posição em pixels do mundo (centro do personagem). */
  x: number;
  y: number;
  direcao: Direcao;
}

export interface EstadoJogo {
  versaoSave: number;
  seed: number;
  rng: EstadoRng;
  tempo: EstadoTempo;
  mundo: {
    /** null = ainda não posicionado; a cena usa o ponto inicial do mapa. */
    jogador: EstadoJogador | null;
  };
  /** null = a empresa ainda não foi criada; o relógio fica parado até lá. */
  empresa: EstadoEmpresa | null;
}

export function criarEstadoInicial(seed: number): EstadoJogo {
  return {
    versaoSave: VERSAO_SAVE_ATUAL,
    seed,
    rng: criarEstadoRng(seed),
    tempo: { data: DATA_INICIAL_JOGO, fracaoDia: 0, velocidade: 1 },
    mundo: { jogador: null },
    empresa: null,
  };
}
