/**
 * Personagens em pixel art montados por partes: cabeça (penteado) + corpo
 * (calça ou saia) + acessórios, com cores trocadas por paleta (pele, cabelo,
 * roupa, calça). A mesma base gera o dono e, nas próximas fases, os
 * funcionários, candidatos e clientes.
 */

import dados from '../../../assets/pixelart/personagens.json';
import { criarImagem, pintarGrade, sobrepor, type Grade, type ImagemPixels, type Paleta } from './pintar';

export const LARGURA_PERSONAGEM = dados.largura;
export const ALTURA_PERSONAGEM = dados.altura;
const ALTURA_CABECA = dados.alturaCabeca;

export const DIRECOES_SPRITE = ['baixo', 'cima', 'lado'] as const;
export type DirecaoSprite = (typeof DIRECOES_SPRITE)[number];
/** 0 = parado; 1 e 2 = passos. */
export const QUADROS_POR_DIRECAO = 3;

type Penteados = typeof dados.cabecas;
export type Penteado = keyof Penteados;
export type TipoCorpo = keyof typeof dados.corpos;

export const PENTEADOS = Object.keys(dados.cabecas) as Penteado[];
export const TIPOS_DE_CORPO = Object.keys(dados.corpos) as TipoCorpo[];
export const PELES = dados.peles;
export const CORES_CABELO = dados.coresCabelo;
export const ROUPAS = dados.roupas;
export const CORES_CALCA = dados.coresCalca;

export interface Aparencia {
  penteado: Penteado;
  corpo: TipoCorpo;
  /** Índices nas listas acima. */
  pele: number;
  corCabelo: number;
  roupa: number;
  corCalca: number;
  oculos: boolean;
}

/** Aparência padrão do dono da empresa. */
export const APARENCIA_DONO: Aparencia = {
  penteado: 'curto',
  corpo: 'calca',
  pele: 2,
  corCabelo: 0,
  roupa: 6,
  corCalca: 0,
  oculos: false,
};

function item<T>(lista: readonly T[], indice: number, nome: string): T {
  const valor = lista[indice];
  if (valor === undefined) throw new RangeError(`${nome} inválido: ${indice}`);
  return valor;
}

export function paletaDe(a: Aparencia): Paleta {
  const { nome: _p, ...pele } = item(PELES, a.pele, 'Tom de pele');
  const { nome: _c, ...cabelo } = item(CORES_CABELO, a.corCabelo, 'Cor de cabelo');
  const { nome: _r, ...roupa } = item(ROUPAS, a.roupa, 'Roupa');
  const { nome: _k, ...calca } = item(CORES_CALCA, a.corCalca, 'Cor da calça');
  return { ...dados.paletaFixa, ...pele, ...cabelo, ...roupa, ...calca };
}

/** Grade 16×24 de um quadro. A direção "lado" olha para a direita. */
export function comporQuadro(a: Aparencia, direcao: DirecaoSprite, quadro: number): string[] {
  const cabeca: Grade = dados.cabecas[a.penteado][direcao];
  const corpos: Grade[] = dados.corpos[a.corpo][direcao];
  const corpo = item(corpos, quadro, 'Quadro');
  let grade = [...cabeca, ...corpo];

  const sobreCorpo = (dados.cabeloSobreCorpo as Partial<Record<Penteado, Record<DirecaoSprite, Grade>>>)[a.penteado];
  if (sobreCorpo) grade = sobrepor(grade, sobreCorpo[direcao], ALTURA_CABECA);

  if (a.oculos) {
    const oculos = (dados.oculos as Partial<Record<DirecaoSprite, (string | null)[]>>)[direcao];
    if (oculos) grade = sobrepor(grade, oculos.map((l) => l ?? '.'.repeat(LARGURA_PERSONAGEM)));
  }
  return grade;
}

/**
 * Folha de sprites: colunas = quadros (0, 1, 2); linhas = direções (baixo, cima, lado).
 * O índice do quadro na folha é `linha * 3 + coluna`.
 */
export function folhaDePersonagem(a: Aparencia): ImagemPixels {
  const imagem = criarImagem(LARGURA_PERSONAGEM * QUADROS_POR_DIRECAO, ALTURA_PERSONAGEM * DIRECOES_SPRITE.length);
  const paleta = paletaDe(a);
  DIRECOES_SPRITE.forEach((direcao, linha) => {
    for (let quadro = 0; quadro < QUADROS_POR_DIRECAO; quadro++) {
      pintarGrade(imagem, comporQuadro(a, direcao, quadro), paleta, quadro * LARGURA_PERSONAGEM, linha * ALTURA_PERSONAGEM);
    }
  });
  return imagem;
}

export function indiceNaFolha(direcao: DirecaoSprite, quadro: number): number {
  return DIRECOES_SPRITE.indexOf(direcao) * QUADROS_POR_DIRECAO + quadro;
}

/** Escolhe um item da lista a partir da semente e devolve a semente que sobra. */
function sortear(semente: number, tamanho: number): [number, number] {
  return [semente % tamanho, Math.floor(semente / tamanho)];
}

/**
 * Aparência determinística a partir de uma semente (o RH guarda só o número):
 * a mesma pessoa tem sempre a mesma cara, em qualquer save.
 */
export function aparenciaDaSemente(semente: number): Aparencia {
  // Embaralha os bits para sementes próximas não gerarem pessoas parecidas.
  let s = Math.abs(Math.trunc(semente)) >>> 0;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  s = (s ^ (s >>> 16)) >>> 0;
  let penteado: number, corpo: number, pele: number, corCabelo: number, roupa: number, corCalca: number, oculos: number;
  [penteado, s] = sortear(s, PENTEADOS.length);
  [corpo, s] = sortear(s, TIPOS_DE_CORPO.length);
  [pele, s] = sortear(s, PELES.length);
  [corCabelo, s] = sortear(s, CORES_CABELO.length);
  [roupa, s] = sortear(s, ROUPAS.length);
  [corCalca, s] = sortear(s, CORES_CALCA.length);
  [oculos] = sortear(s, 4);
  return {
    penteado: PENTEADOS[penteado]!,
    corpo: TIPOS_DE_CORPO[corpo]!,
    pele,
    corCabelo,
    roupa,
    corCalca,
    oculos: oculos === 0,
  };
}
