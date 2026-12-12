import { describe, expect, it } from 'vitest';
import { MAPA_ESCRITORIO, TIPOS_DE_TILE } from '../../src/mundo/mapas/escritorio';
import {
  PALETA_ESCRITORIO,
  TAMANHO_TILE_ARTE,
  VISUAL_POR_CARACTERE,
  camadasDoTile,
  renderizarEscritorio,
} from '../../src/mundo/pixelart/escritorio';
import {
  ALTURA_PERSONAGEM,
  APARENCIA_DONO,
  CORES_CABELO,
  CORES_CALCA,
  DIRECOES_SPRITE,
  LARGURA_PERSONAGEM,
  PELES,
  PENTEADOS,
  QUADROS_POR_DIRECAO,
  ROUPAS,
  TIPOS_DE_CORPO,
  aparenciaDaSemente,
  comporQuadro,
  folhaDePersonagem,
  indiceNaFolha,
  paletaDe,
  type Aparencia,
} from '../../src/mundo/pixelart/personagens';
import { criarImagem, letrasUsadas, pintarGrade, sobrepor } from '../../src/mundo/pixelart/pintar';
import tiles from '../../assets/pixelart/escritorio.json';

function pixel(img: { largura: number; dados: Uint8ClampedArray }, x: number, y: number): number[] {
  const i = (y * img.largura + x) * 4;
  return [...img.dados.slice(i, i + 4)];
}

describe('pintura de grades', () => {
  it('pinta cores da paleta e deixa "." transparente', () => {
    const img = criarImagem(3, 1);
    pintarGrade(img, ['A.B'], { A: '#ff0000', B: '#0000ff' });
    expect(pixel(img, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(img, 1, 0)).toEqual([0, 0, 0, 0]);
    expect(pixel(img, 2, 0)).toEqual([0, 0, 255, 255]);
  });

  it('espelha na horizontal', () => {
    const img = criarImagem(3, 1);
    pintarGrade(img, ['A..'], { A: '#ff0000' }, 0, 0, true);
    expect(pixel(img, 2, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(img, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  it('recusa letra sem cor (erro de desenho não passa despercebido)', () => {
    expect(() => pintarGrade(criarImagem(1, 1), ['Z'], {})).toThrow(/Letra "Z"/);
  });

  it('sobrepõe camadas respeitando a transparência', () => {
    expect(sobrepor(['AAA', 'AAA'], ['.B.'], 1)).toEqual(['AAA', 'ABA']);
  });
});

describe('personagens', () => {
  const todasAsAparencias: Aparencia[] = [];
  for (const penteado of PENTEADOS)
    for (const corpo of TIPOS_DE_CORPO)
      for (const oculos of [false, true]) todasAsAparencias.push({ ...APARENCIA_DONO, penteado, corpo, oculos });

  it('cada combinação de penteado, corpo e óculos gera quadros 16×24 em todas as direções', () => {
    for (const a of todasAsAparencias) {
      for (const direcao of DIRECOES_SPRITE) {
        for (let q = 0; q < QUADROS_POR_DIRECAO; q++) {
          const grade = comporQuadro(a, direcao, q);
          expect(grade, `${a.penteado}/${a.corpo}/${direcao}/${q}`).toHaveLength(ALTURA_PERSONAGEM);
          for (const linha of grade) expect(linha).toHaveLength(LARGURA_PERSONAGEM);
        }
      }
    }
  });

  it('todas as letras usadas nos desenhos têm cor em qualquer paleta', () => {
    for (const a of todasAsAparencias) {
      for (let pele = 0; pele < PELES.length; pele++) {
        const paleta = paletaDe({ ...a, pele, corCabelo: pele % CORES_CABELO.length, roupa: pele % ROUPAS.length, corCalca: pele % CORES_CALCA.length });
        for (const direcao of DIRECOES_SPRITE) {
          for (const letra of letrasUsadas(comporQuadro(a, direcao, 0))) expect(paleta[letra], `letra ${letra}`).toBeDefined();
        }
      }
    }
  });

  it('a folha tem 3 quadros por direção e o personagem é opaco no centro', () => {
    const folha = folhaDePersonagem(APARENCIA_DONO);
    expect(folha.largura).toBe(LARGURA_PERSONAGEM * 3);
    expect(folha.altura).toBe(ALTURA_PERSONAGEM * 3);
    expect(pixel(folha, 8, 12)[3]).toBe(255); // rosto, olhando para baixo
    expect(pixel(folha, 0, 0)[3]).toBe(0); // canto transparente
    expect(indiceNaFolha('lado', 2)).toBe(8);
  });

  it('aparências diferentes geram pixels diferentes, e a mesma aparência gera sempre os mesmos', () => {
    const a = folhaDePersonagem(APARENCIA_DONO).dados;
    const b = folhaDePersonagem(APARENCIA_DONO).dados;
    const c = folhaDePersonagem({ ...APARENCIA_DONO, pele: 4, penteado: 'cacheado' }).dados;
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('a aparência de um funcionário vem da semente: válida, estável e variada', () => {
    const vistas = new Set<string>();
    for (let semente = 0; semente < 200; semente++) {
      const a = aparenciaDaSemente(semente * 7919);
      expect(a).toEqual(aparenciaDaSemente(semente * 7919));
      expect(() => folhaDePersonagem(a)).not.toThrow();
      vistas.add(JSON.stringify(a));
    }
    expect(vistas.size).toBeGreaterThan(150);
    const comOculos = [...vistas].filter((v) => v.includes('"oculos":true')).length;
    expect(comOculos).toBeGreaterThan(20);
    expect(comOculos).toBeLessThan(90);
    expect(() => folhaDePersonagem(aparenciaDaSemente(0x7fffffff))).not.toThrow();
  });

  it('recusa índice de cor inexistente', () => {
    expect(() => paletaDe({ ...APARENCIA_DONO, pele: 99 })).toThrow(/pele/);
  });
});

describe('escritório em pixel art', () => {
  it('todo tile tem 16×16 e só usa cores da paleta', () => {
    for (const [nome, grade] of Object.entries(tiles.tiles)) {
      expect(grade, nome).toHaveLength(TAMANHO_TILE_ARTE);
      for (const linha of grade) expect(linha, nome).toHaveLength(TAMANHO_TILE_ARTE);
      for (const letra of letrasUsadas(grade)) expect(PALETA_ESCRITORIO[letra], `${nome}: ${letra}`).toBeDefined();
    }
  });

  it('todo caractere com regra no mapa tem aparência, e vice-versa', () => {
    expect(Object.keys(VISUAL_POR_CARACTERE).sort()).toEqual(Object.keys(TIPOS_DE_TILE).sort());
  });

  it('paredes mostram a face da frente só quando há piso abaixo', () => {
    const mapa = ['###', '#.#', '###'];
    expect(camadasDoTile(mapa, 1, 0)[0]).toBe(tiles.tiles.parede_frente);
    expect(camadasDoTile(mapa, 0, 0)[0]).toBe(tiles.tiles.parede_topo);
  });

  it('mesas vizinhas se unem: contorno só nas pontas', () => {
    const mapa = ['.....', '.mmm.', '.....'];
    const esquerda = camadasDoTile(mapa, 1, 1)[1]!;
    const meio = camadasDoTile(mapa, 2, 1)[1]!;
    const direita = camadasDoTile(mapa, 3, 1)[1]!;
    const linhaDoTampo = 6;
    expect(esquerda[linhaDoTampo]![0]).toBe('O');
    expect(esquerda[linhaDoTampo]![15]).not.toBe('O');
    expect(meio[linhaDoTampo]![0]).not.toBe('O');
    expect(meio[linhaDoTampo]![15]).not.toBe('O');
    expect(direita[linhaDoTampo]![15]).toBe('O');
  });

  it('mesa de reunião em duas fileiras não tem emenda no meio', () => {
    const mapa = [',,,', ',M,', ',M,', ',,,'];
    const cima = camadasDoTile(mapa, 1, 1)[1]!;
    const baixo = camadasDoTile(mapa, 1, 2)[1]!;
    expect(cima[15]).toBe(cima[6]); // base da peça de cima continua o miolo
    expect(baixo[0]).toBe(baixo[6]); // topo da peça de baixo continua o miolo
  });

  it('renderiza o mapa inteiro, sem buracos transparentes', () => {
    const img = renderizarEscritorio(MAPA_ESCRITORIO);
    expect(img.largura).toBe(MAPA_ESCRITORIO[0]!.length * 16);
    expect(img.altura).toBe(MAPA_ESCRITORIO.length * 16);
    let transparentes = 0;
    for (let i = 3; i < img.dados.length; i += 4) if (img.dados[i] === 0) transparentes++;
    // A porta de entrada tem uma linha transparente na base; o resto é opaco.
    expect(transparentes).toBeLessThanOrEqual(2 * 16);
  });
});
