/**
 * Pinta grades de pixel art (strings, uma letra por pixel) num buffer RGBA.
 * Puro e sem Phaser: o resultado vira textura na cena e é testado em tests/mundo.
 *
 * A arte em si fica em assets/pixelart/*.json (desenhada à mão, pixel a pixel);
 * este módulo só a transfere para a memória.
 */

export type Grade = readonly string[];
/** Letra → cor "#rrggbb". O ponto "." é sempre transparente. */
export type Paleta = Readonly<Record<string, string>>;

export interface ImagemPixels {
  largura: number;
  altura: number;
  /** RGBA, 4 bytes por pixel, linha a linha. */
  dados: Uint8ClampedArray;
}

export const TRANSPARENTE = '.';

export function criarImagem(largura: number, altura: number): ImagemPixels {
  return { largura, altura, dados: new Uint8ClampedArray(largura * altura * 4) };
}

const cacheCores = new Map<string, [number, number, number]>();

export function hexParaRgb(hex: string): [number, number, number] {
  let rgb = cacheCores.get(hex);
  if (!rgb) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!m) throw new Error(`Cor inválida: "${hex}"`);
    rgb = [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
    cacheCores.set(hex, rgb);
  }
  return rgb;
}

export function pintarPixel(imagem: ImagemPixels, x: number, y: number, hex: string): void {
  if (x < 0 || y < 0 || x >= imagem.largura || y >= imagem.altura) return;
  const [r, g, b] = hexParaRgb(hex);
  const i = (y * imagem.largura + x) * 4;
  imagem.dados[i] = r;
  imagem.dados[i + 1] = g;
  imagem.dados[i + 2] = b;
  imagem.dados[i + 3] = 255;
}

/** Pinta a grade com o canto superior esquerdo em (ox, oy). Pixels "." não alteram o destino. */
export function pintarGrade(imagem: ImagemPixels, grade: Grade, paleta: Paleta, ox = 0, oy = 0, espelhar = false): void {
  grade.forEach((linha, y) => {
    const largura = linha.length;
    for (let x = 0; x < largura; x++) {
      const letra = linha[x]!;
      if (letra === TRANSPARENTE) continue;
      const cor = paleta[letra];
      if (cor === undefined) throw new Error(`Letra "${letra}" sem cor na paleta`);
      pintarPixel(imagem, ox + (espelhar ? largura - 1 - x : x), oy + y, cor);
    }
  });
}

/** Sobrepõe uma grade a outra (letras de cima vencem, "." deixa passar). */
export function sobrepor(base: Grade, camada: Grade, oy = 0): string[] {
  const resultado = base.map((linha) => linha.split(''));
  camada.forEach((linha, y) => {
    const destino = resultado[y + oy];
    if (!destino) return;
    for (let x = 0; x < linha.length; x++) {
      if (linha[x] !== TRANSPARENTE) destino[x] = linha[x]!;
    }
  });
  return resultado.map((l) => l.join(''));
}

/** Letras usadas na grade (sem o "."). */
export function letrasUsadas(grade: Grade): Set<string> {
  const letras = new Set<string>();
  for (const linha of grade) for (const letra of linha) if (letra !== TRANSPARENTE) letras.add(letra);
  return letras;
}
