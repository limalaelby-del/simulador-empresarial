/**
 * Gerador pseudoaleatório determinístico (mulberry32) com estado explícito.
 *
 * O estado (um inteiro de 32 bits) fica dentro do save. Mesma seed, mesma
 * sequência. Uso permitido apenas para gerar candidatos, clientes e eventos;
 * cálculos financeiros e legais nunca usam aleatoriedade (D-009).
 */

export type EstadoRng = number;

export function criarEstadoRng(seed: number): EstadoRng {
  if (!Number.isFinite(seed)) throw new RangeError('Seed inválida');
  return Math.trunc(seed) >>> 0;
}

/** Devolve um número em [0, 1) e o novo estado. */
export function proximoAleatorio(estado: EstadoRng): [number, EstadoRng] {
  const novoEstado = (estado + 0x6d2b79f5) >>> 0;
  let t = novoEstado;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const valor = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [valor, novoEstado];
}

/** Inteiro em [min, max], inclusive. */
export function proximoInteiro(estado: EstadoRng, min: number, max: number): [number, EstadoRng] {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError(`Intervalo inválido: [${min}, ${max}]`);
  }
  const [valor, novo] = proximoAleatorio(estado);
  return [min + Math.floor(valor * (max - min + 1)), novo];
}
