/**
 * Logotipos da empresa: um símbolo 8x8 (assets/pixelart/logotipos.json)
 * sobre um fundo colorido com contorno, em 12x12.
 */

import dados from '../../../assets/pixelart/logotipos.json';
import { criarImagem, pintarGrade, pintarPixel, type ImagemPixels } from './pintar';

export const SIMBOLOS_DE_LOGOTIPO = Object.keys(dados.simbolos);

export function renderizarLogotipo(simbolo: string, corDeFundo: string): ImagemPixels {
  const grade = (dados.simbolos as Record<string, string[]>)[simbolo];
  if (!grade) throw new Error(`Símbolo de logotipo desconhecido: ${simbolo}`);
  const n = dados.tamanho;
  const imagem = criarImagem(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const borda = x === 0 || y === 0 || x === n - 1 || y === n - 1;
      const canto = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
      if (canto) continue; // cantos arredondados
      pintarPixel(imagem, x, y, borda ? dados.paleta.O : corDeFundo);
    }
  }
  const deslocamento = (n - dados.tamanho_simbolo) / 2;
  pintarGrade(imagem, grade, { X: dados.paleta.W }, deslocamento, deslocamento);
  return imagem;
}
