import { describe, expect, it } from 'vitest';
import { criarEstadoRng, proximoAleatorio, proximoInteiro } from '../../src/core/rng/rng';

function sequencia(seed: number, n: number): number[] {
  let estado = criarEstadoRng(seed);
  const valores: number[] = [];
  for (let i = 0; i < n; i++) {
    const [v, novo] = proximoAleatorio(estado);
    valores.push(v);
    estado = novo;
  }
  return valores;
}

describe('gerador aleatório com seed', () => {
  it('mesma seed gera a mesma sequência', () => {
    expect(sequencia(42, 20)).toEqual(sequencia(42, 20));
  });

  it('seeds diferentes geram sequências diferentes', () => {
    expect(sequencia(42, 5)).not.toEqual(sequencia(43, 5));
  });

  it('valores ficam em [0, 1)', () => {
    for (const v of sequencia(7, 10_000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('inteiros respeitam o intervalo e cobrem todos os valores', () => {
    let estado = criarEstadoRng(123);
    const vistos = new Set<number>();
    for (let i = 0; i < 2_000; i++) {
      const [n, novo] = proximoInteiro(estado, 1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
      vistos.add(n);
      estado = novo;
    }
    expect(vistos.size).toBe(6);
  });

  it('o estado é um inteiro de 32 bits serializável', () => {
    const [, estado] = proximoAleatorio(criarEstadoRng(-1));
    expect(Number.isInteger(estado)).toBe(true);
    expect(estado).toBeGreaterThanOrEqual(0);
    expect(estado).toBeLessThanOrEqual(0xffffffff);
    expect(JSON.parse(JSON.stringify(estado))).toBe(estado);
  });

  it('rejeita intervalos inválidos', () => {
    expect(() => proximoInteiro(1, 5, 1)).toThrow();
  });
});
