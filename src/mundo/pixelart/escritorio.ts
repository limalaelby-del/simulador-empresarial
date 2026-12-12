/**
 * Aparência do escritório: transforma o mapa (letras) numa imagem de pixel art
 * usando os tiles de assets/pixelart/escritorio.json.
 *
 * Cada caractere do mapa vira: piso + camadas de móveis. Paredes e móveis
 * contínuos (mesas, balcão) escolhem a variante pelos vizinhos, para que
 * várias peças lado a lado formem um único móvel com contorno só nas pontas.
 */

import dados from '../../../assets/pixelart/escritorio.json';
import { criarImagem, pintarGrade, type Grade, type ImagemPixels, type Paleta } from './pintar';

export const TAMANHO_TILE_ARTE = dados.tamanho;
export type NomeTile = keyof typeof dados.tiles;
const TILES = dados.tiles as Record<NomeTile, Grade>;
export const PALETA_ESCRITORIO: Paleta = dados.paleta;

type Piso = 'madeira' | 'carpete' | 'copa' | 'banheiro';

interface Visual {
  piso?: Piso;
  /** Camadas desenhadas sobre o piso, em ordem. */
  camadas: NomeTile[];
  /** Peças do mesmo grupo vizinhas se unem (sem contorno entre elas). */
  grupo?: string;
  /** Camadas extras que aparecem em algumas peças, escolhidas pela posição (sempre as mesmas). */
  detalhe?: NomeTile;
}

/** Aparência de cada caractere do mapa (as regras ficam em mapas/escritorio.ts). */
export const VISUAL_POR_CARACTERE: Record<string, Visual> = {
  '#': { camadas: [] }, // parede: variante escolhida pelo vizinho de baixo
  '.': { piso: 'madeira', camadas: [] },
  ',': { piso: 'carpete', camadas: [] },
  j: { piso: 'carpete', camadas: [] },
  ';': { piso: 'copa', camadas: [] },
  x: { piso: 'banheiro', camadas: [] },
  '=': { camadas: ['porta'] },
  m: { piso: 'madeira', camadas: ['mesa'], grupo: 'mesa', detalhe: 'papeis' },
  n: { piso: 'carpete', camadas: ['mesa'], grupo: 'mesa', detalhe: 'papeis' },
  c: { piso: 'madeira', camadas: ['mesa', 'computador'], grupo: 'mesa' },
  f: { piso: 'madeira', camadas: [] }, // assento ocupado: o funcionário é um sprite à parte
  C: { piso: 'carpete', camadas: ['mesa', 'computador_dono'], grupo: 'mesa' },
  r: { piso: 'madeira', camadas: ['recepcao'], grupo: 'recepcao', detalhe: 'campainha' },
  k: { piso: 'copa', camadas: ['cafeteira'] },
  g: { piso: 'copa', camadas: ['geladeira'] },
  M: { piso: 'carpete', camadas: ['mesa_reuniao'], grupo: 'reuniao' },
  T: { piso: 'copa', camadas: ['mesa_copa'], grupo: 'copa' },
  t: { piso: 'carpete', camadas: ['quadro'] },
  a: { piso: 'carpete', camadas: ['arquivo'] },
  p: { piso: 'madeira', camadas: ['planta'] },
  P: { piso: 'carpete', camadas: ['planta'] },
  s: { piso: 'carpete', camadas: ['sofa'] },
  v: { piso: 'banheiro', camadas: ['vaso'] },
  E: { camadas: ['entrada'] },
};

const TILE_DO_PISO: Record<Piso, NomeTile> = {
  madeira: 'madeira',
  carpete: 'carpete',
  copa: 'copa',
  banheiro: 'banheiro',
};

/** Linha usada para "esticar" o miolo de móveis que continuam na vertical. */
const LINHA_DE_MIOLO = 6;

function caractereEm(mapa: readonly string[], coluna: number, linha: number): string | undefined {
  return mapa[linha]?.[coluna];
}

function mesmoGrupo(mapa: readonly string[], coluna: number, linha: number, grupo: string | undefined): boolean {
  if (!grupo) return false;
  const c = caractereEm(mapa, coluna, linha);
  return c !== undefined && VISUAL_POR_CARACTERE[c]?.grupo === grupo;
}

/**
 * Ajusta uma camada de móvel conforme os vizinhos do mesmo grupo:
 * - sem vizinho à esquerda/direita: contorno vertical na ponta;
 * - com vizinho acima/abaixo: o miolo continua, sem borda entre as peças.
 */
function ajustarAosVizinhos(grade: Grade, esquerda: boolean, direita: boolean, acima: boolean, abaixo: boolean): string[] {
  const miolo = grade[LINHA_DE_MIOLO]!;
  return grade.map((linhaOriginal, y) => {
    let linha = linhaOriginal;
    if (acima && y < LINHA_DE_MIOLO) linha = miolo;
    if (abaixo && y > LINHA_DE_MIOLO) linha = miolo;
    const letras = linha.split('');
    if (!esquerda && letras[0] !== '.') letras[0] = 'O';
    const ultima = letras.length - 1;
    if (!direita && letras[ultima] !== '.') letras[ultima] = 'O';
    return letras.join('');
  });
}

/** Escolha estável (sem aleatoriedade) de onde aparecem os detalhes, como papéis nas mesas. */
function temDetalhe(coluna: number, linha: number): boolean {
  return (coluna * 7 + linha * 13) % 3 === 0;
}

/** Grades a pintar, em ordem, para o tile (coluna, linha). */
export function camadasDoTile(mapa: readonly string[], coluna: number, linha: number): Grade[] {
  const caractere = caractereEm(mapa, coluna, linha);
  if (caractere === undefined) return [];
  const visual = VISUAL_POR_CARACTERE[caractere];
  if (!visual) throw new Error(`Caractere do mapa sem aparência: "${caractere}"`);

  if (caractere === '#') {
    const abaixo = caractereEm(mapa, coluna, linha + 1);
    const frente = abaixo !== undefined && abaixo !== '#' && abaixo !== 'E';
    return [TILES[frente ? 'parede_frente' : 'parede_topo']];
  }

  const camadas: Grade[] = [];
  if (visual.piso) camadas.push(TILES[TILE_DO_PISO[visual.piso]]);
  const { grupo } = visual;
  for (const nome of visual.camadas) {
    const grade = TILES[nome];
    camadas.push(
      grupo
        ? ajustarAosVizinhos(
            grade,
            mesmoGrupo(mapa, coluna - 1, linha, grupo),
            mesmoGrupo(mapa, coluna + 1, linha, grupo),
            mesmoGrupo(mapa, coluna, linha - 1, grupo),
            mesmoGrupo(mapa, coluna, linha + 1, grupo),
          )
        : grade,
    );
  }
  if (visual.detalhe && temDetalhe(coluna, linha)) camadas.push(TILES[visual.detalhe]);
  return camadas;
}

/** Imagem do mapa inteiro, 16 pixels de arte por tile. */
export function renderizarEscritorio(mapa: readonly string[]): ImagemPixels {
  const T = TAMANHO_TILE_ARTE;
  const imagem = criarImagem(mapa[0]!.length * T, mapa.length * T);
  mapa.forEach((linhaDoMapa, linha) => {
    for (let coluna = 0; coluna < linhaDoMapa.length; coluna++) {
      for (const grade of camadasDoTile(mapa, coluna, linha)) {
        pintarGrade(imagem, grade, PALETA_ESCRITORIO, coluna * T, linha * T);
      }
    }
  });
  return imagem;
}
