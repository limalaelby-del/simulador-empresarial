import { describe, expect, it } from 'vitest';
import { moverComColisao, objetoAoAlcance, posicaoLivre } from '../../src/mundo/fisica';

// Mapa de teste 7 × 5. "c" = estação de trabalho (sólida e interativa).
const MAPA = [
  '#######',
  '#.....#',
  '#..c..#',
  '#.....#',
  '#######',
];
const T = 32;
const centro = (c: number, l: number) => ({ x: (c + 0.5) * T, y: (l + 0.5) * T });

describe('movimento com colisão', () => {
  it('anda livremente no piso', () => {
    const { x, y } = centro(1, 1);
    expect(moverComColisao(MAPA, x, y, 20, 0)).toEqual({ x: x + 20, y });
  });

  it('para encostado na parede', () => {
    const { x, y } = centro(1, 1);
    const r = moverComColisao(MAPA, x, y, -100, 0);
    expect(r.x).toBeCloseTo(T + 10); // borda da parede + meia largura do personagem
    expect(r.y).toBe(y);
  });

  it('não atravessa objetos sólidos mesmo com deslocamento grande', () => {
    const { x, y } = centro(1, 2);
    const r = moverComColisao(MAPA, x, y, 200, 0);
    expect(r.x).toBeLessThanOrEqual(3 * T - 10);
  });

  it('desliza ao longo da parede na diagonal', () => {
    const { x, y } = centro(2, 1);
    const r = moverComColisao(MAPA, x, y, 10, -30);
    expect(r.x).toBe(x + 10); // o eixo livre continua andando
    expect(r.y).toBeCloseTo(T + 10);
  });

  it('identifica posições livres e ocupadas', () => {
    expect(posicaoLivre(MAPA, centro(1, 1).x, centro(1, 1).y)).toBe(true);
    expect(posicaoLivre(MAPA, centro(3, 2).x, centro(3, 2).y)).toBe(false);
    expect(posicaoLivre(MAPA, -50, -50)).toBe(false); // fora do mapa
  });
});

describe('objeto ao alcance', () => {
  it('encontra o objeto à frente do jogador', () => {
    const { x, y } = centro(3, 1);
    expect(objetoAoAlcance(MAPA, x, y + 6, 'baixo')).toMatchObject({ coluna: 3, linha: 2 });
  });

  it('encontra o objeto ao lado mesmo olhando para outra direção, se estiver perto', () => {
    const { x, y } = centro(2, 2);
    expect(objetoAoAlcance(MAPA, x + 6, y, 'cima')).toMatchObject({ coluna: 3, linha: 2 });
  });

  it('não encontra nada longe dos objetos', () => {
    const { x, y } = centro(1, 3);
    expect(objetoAoAlcance(MAPA, x, y, 'direita')).toBeNull();
  });
});
