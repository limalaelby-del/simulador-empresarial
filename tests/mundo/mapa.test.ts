import { describe, expect, it } from 'vitest';
import {
  MAPA_ESCRITORIO,
  TAMANHO_TILE,
  TIPOS_DE_TILE,
  estacoesDeTrabalho,
  mapaComAssentosOcupados,
  pontoInicial,
  tipoEm,
} from '../../src/mundo/mapas/escritorio';
import empresaInicial from '../../data/economia/empresa_inicial.json';
import { posicaoLivre } from '../../src/mundo/fisica';

const linhas = MAPA_ESCRITORIO.length;
const colunas = MAPA_ESCRITORIO[0]!.length;

/** Tiles de piso alcançáveis a partir do ponto inicial (busca em largura). */
function alcancaveis(mapa: readonly string[] = MAPA_ESCRITORIO): Set<string> {
  const inicio = pontoInicial(mapa);
  const vistos = new Set([`${inicio.coluna},${inicio.linha}`]);
  const fila = [inicio];
  while (fila.length > 0) {
    const { coluna, linha } = fila.shift()!;
    for (const [dc, dl] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const c = coluna + dc;
      const l = linha + dl;
      const chave = `${c},${l}`;
      const tipo = tipoEm(mapa, c, l);
      if (!tipo || tipo.solido || vistos.has(chave)) continue;
      vistos.add(chave);
      fila.push({ coluna: c, linha: l });
    }
  }
  return vistos;
}

describe('mapa do escritório', () => {
  it('é retangular e usa só caracteres da legenda', () => {
    for (const linha of MAPA_ESCRITORIO) {
      expect(linha).toHaveLength(colunas);
      for (const caractere of linha) expect(TIPOS_DE_TILE[caractere], `caractere "${caractere}"`).toBeDefined();
    }
  });

  it('é cercado por tiles sólidos', () => {
    for (let c = 0; c < colunas; c++) {
      expect(tipoEm(MAPA_ESCRITORIO, c, 0)!.solido).toBe(true);
      expect(tipoEm(MAPA_ESCRITORIO, c, linhas - 1)!.solido).toBe(true);
    }
    for (let l = 0; l < linhas; l++) {
      expect(tipoEm(MAPA_ESCRITORIO, 0, l)!.solido).toBe(true);
      expect(tipoEm(MAPA_ESCRITORIO, colunas - 1, l)!.solido).toBe(true);
    }
  });

  it('tem exatamente um ponto inicial, e ele é livre para o personagem', () => {
    expect(MAPA_ESCRITORIO.join('').split('j').length - 1).toBe(1);
    const { coluna, linha } = pontoInicial(MAPA_ESCRITORIO);
    expect(posicaoLivre(MAPA_ESCRITORIO, (coluna + 0.5) * TAMANHO_TILE, (linha + 0.5) * TAMANHO_TILE)).toBe(true);
  });

  it('todo piso é alcançável a partir do ponto inicial (nenhuma sala trancada)', () => {
    const vistos = alcancaveis();
    for (let l = 0; l < linhas; l++) {
      for (let c = 0; c < colunas; c++) {
        if (!tipoEm(MAPA_ESCRITORIO, c, l)!.solido) expect(vistos.has(`${c},${l}`), `tile ${c},${l}`).toBe(true);
      }
    }
  });

  it('todo objeto interativo tem um piso alcançável ao lado', () => {
    const vistos = alcancaveis();
    for (let l = 0; l < linhas; l++) {
      for (let c = 0; c < colunas; c++) {
        if (!tipoEm(MAPA_ESCRITORIO, c, l)!.interativo) continue;
        const vizinhos = [`${c + 1},${l}`, `${c - 1},${l}`, `${c},${l + 1}`, `${c},${l - 1}`];
        expect(vizinhos.some((v) => vistos.has(v)), `objeto em ${c},${l}`).toBe(true);
      }
    }
  });

  it('tem uma estação de trabalho para cada mesa prevista na economia, com assento livre abaixo', () => {
    const estacoes = estacoesDeTrabalho(MAPA_ESCRITORIO);
    expect(estacoes).toHaveLength(empresaInicial.sala.estacoes_de_trabalho);
    const vistos = alcancaveis();
    for (const e of estacoes) {
      expect(MAPA_ESCRITORIO[e.linha]![e.coluna]).toBe('c');
      expect(vistos.has(`${e.assento.coluna},${e.assento.linha}`), `assento ${e.assento.coluna},${e.assento.linha}`).toBe(true);
    }
    // Ordem de leitura: o número da estação é estável.
    const ordem = estacoes.map((e) => e.linha * 1000 + e.coluna);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
  });

  it('com todas as mesas ocupadas, nenhum cômodo fica trancado', () => {
    const estacoes = estacoesDeTrabalho(MAPA_ESCRITORIO);
    const cheio = mapaComAssentosOcupados(MAPA_ESCRITORIO, estacoes.map((e) => e.assento));
    expect(cheio.join('').split('f').length - 1).toBe(estacoes.length);
    const vistos = alcancaveis(cheio);
    for (let l = 0; l < linhas; l++) {
      for (let c = 0; c < colunas; c++) {
        if (!tipoEm(cheio, c, l)!.solido) expect(vistos.has(`${c},${l}`), `tile ${c},${l}`).toBe(true);
      }
    }
    for (const e of estacoes) {
      const vizinhos = [`${e.coluna - 1},${e.linha + 1}`, `${e.coluna + 1},${e.linha + 1}`, `${e.coluna},${e.linha - 1}`];
      expect(vizinhos.some((v) => vistos.has(v)), `funcionário da mesa ${e.coluna},${e.linha}`).toBe(true);
    }
  });

  it('ocupar assentos não altera o mapa original', () => {
    const copia = [...MAPA_ESCRITORIO];
    mapaComAssentosOcupados(MAPA_ESCRITORIO, [{ coluna: 11, linha: 4 }, { coluna: 99, linha: 99 }]);
    expect(MAPA_ESCRITORIO).toEqual(copia);
  });
});
