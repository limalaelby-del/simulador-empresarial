/**
 * Movimento com colisão em grade e detecção de objetos interativos.
 * Funções puras (sem Phaser), testadas em tests/mundo.
 */

import type { Direcao } from '../core/estado/estado';
import { TAMANHO_TILE, tipoEm, type TipoTile } from './mapas/escritorio';

/** Caixa de colisão do personagem (metade da largura e da altura, em px). */
export const CAIXA_JOGADOR = { meiaLargura: 10, meiaAltura: 10 } as const;

function ehSolido(mapa: readonly string[], coluna: number, linha: number): boolean {
  const tipo = tipoEm(mapa, coluna, linha);
  return tipo === undefined || tipo.solido; // fora do mapa conta como parede
}

function colide(mapa: readonly string[], x: number, y: number): boolean {
  const { meiaLargura, meiaAltura } = CAIXA_JOGADOR;
  const c0 = Math.floor((x - meiaLargura) / TAMANHO_TILE);
  const c1 = Math.floor((x + meiaLargura - 0.001) / TAMANHO_TILE);
  const l0 = Math.floor((y - meiaAltura) / TAMANHO_TILE);
  const l1 = Math.floor((y + meiaAltura - 0.001) / TAMANHO_TILE);
  for (let l = l0; l <= l1; l++) {
    for (let c = c0; c <= c1; c++) {
      if (ehSolido(mapa, c, l)) return true;
    }
  }
  return false;
}

/**
 * Move resolvendo cada eixo separadamente: o personagem desliza ao longo
 * das paredes em vez de travar. Deslocamentos grandes são divididos em
 * passos menores que meio tile para não atravessar paredes finas.
 */
export function moverComColisao(
  mapa: readonly string[],
  x: number,
  y: number,
  dx: number,
  dy: number,
): { x: number; y: number } {
  const passoMaximo = TAMANHO_TILE / 4;
  const passos = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / passoMaximo));
  const { meiaLargura, meiaAltura } = CAIXA_JOGADOR;
  let px = x;
  let py = y;
  for (let i = 0; i < passos; i++) {
    if (dx !== 0) {
      const nx = px + dx / passos;
      if (!colide(mapa, nx, py)) px = nx;
      else px = encostar(mapa, px, nx, py, meiaLargura, 'x');
    }
    if (dy !== 0) {
      const ny = py + dy / passos;
      if (!colide(mapa, px, ny)) py = ny;
      else py = encostar(mapa, py, ny, px, meiaAltura, 'y');
    }
  }
  return { x: px, y: py };
}

/**
 * Quando o passo bate num tile sólido, encosta o personagem exatamente na
 * borda desse tile, em vez de parar a alguns pixels dele.
 */
function encostar(
  mapa: readonly string[],
  atual: number,
  destino: number,
  outroEixo: number,
  meia: number,
  eixo: 'x' | 'y',
): number {
  const encostado =
    destino > atual
      ? Math.floor((destino + meia) / TAMANHO_TILE) * TAMANHO_TILE - meia
      : (Math.floor((destino - meia) / TAMANHO_TILE) + 1) * TAMANHO_TILE + meia;
  const entreAtualEDestino = Math.min(atual, destino) <= encostado && encostado <= Math.max(atual, destino);
  const livre = eixo === 'x' ? !colide(mapa, encostado, outroEixo) : !colide(mapa, outroEixo, encostado);
  return entreAtualEDestino && livre ? encostado : atual;
}

export function posicaoLivre(mapa: readonly string[], x: number, y: number): boolean {
  return !colide(mapa, x, y);
}

export interface ObjetoNoMapa {
  coluna: number;
  linha: number;
  tipo: TipoTile & { interativo: NonNullable<TipoTile['interativo']> };
}

const VETOR: Record<Direcao, [number, number]> = {
  cima: [0, -1],
  baixo: [0, 1],
  esquerda: [-1, 0],
  direita: [1, 0],
};

function interativoEm(mapa: readonly string[], coluna: number, linha: number): ObjetoNoMapa | null {
  const tipo = tipoEm(mapa, coluna, linha);
  return tipo?.interativo ? { coluna, linha, tipo: tipo as ObjetoNoMapa['tipo'] } : null;
}

/** Distância do ponto à borda do tile (0 se estiver dentro). */
function distanciaAoTile(x: number, y: number, coluna: number, linha: number): number {
  const esquerda = coluna * TAMANHO_TILE;
  const topo = linha * TAMANHO_TILE;
  const dx = Math.max(esquerda - x, 0, x - (esquerda + TAMANHO_TILE));
  const dy = Math.max(topo - y, 0, y - (topo + TAMANHO_TILE));
  return Math.hypot(dx, dy);
}

/** Alcance: até onde o jogador consegue interagir, medido do centro do personagem. */
export const ALCANCE_INTERACAO = CAIXA_JOGADOR.meiaLargura + 10;

/**
 * Objeto interativo ao alcance. Prioriza o que está à frente do jogador;
 * se não houver, o mais próximo entre os vizinhos.
 */
export function objetoAoAlcance(mapa: readonly string[], x: number, y: number, direcao: Direcao): ObjetoNoMapa | null {
  const [vx, vy] = VETOR[direcao];
  const frente = interativoEm(
    mapa,
    Math.floor((x + vx * ALCANCE_INTERACAO) / TAMANHO_TILE),
    Math.floor((y + vy * ALCANCE_INTERACAO) / TAMANHO_TILE),
  );
  if (frente) return frente;

  const coluna = Math.floor(x / TAMANHO_TILE);
  const linha = Math.floor(y / TAMANHO_TILE);
  let melhor: ObjetoNoMapa | null = null;
  let melhorDistancia = Infinity;
  for (let l = linha - 1; l <= linha + 1; l++) {
    for (let c = coluna - 1; c <= coluna + 1; c++) {
      const objeto = interativoEm(mapa, c, l);
      if (!objeto) continue;
      const d = distanciaAoTile(x, y, c, l);
      if (d <= ALCANCE_INTERACAO && d < melhorDistancia) {
        melhor = objeto;
        melhorDistancia = d;
      }
    }
  }
  return melhor;
}
