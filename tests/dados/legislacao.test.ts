import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { carregarLegislacao } from '../../src/app/legislacao';
import { validarTabelaLegal, vigenciaEm } from '../../src/core/legislacao/tabelas';

const PASTA = join(__dirname, '../../data/legislacao');
const arquivos = readdirSync(PASTA).filter((f) => f.endsWith('.json'));

describe('arquivos de data/legislacao', () => {
  it('existem as tabelas esperadas', () => {
    expect(arquivos.sort()).toEqual(
      ['clt', 'feriados_nacionais', 'fgts', 'inss', 'irrf', 'jornada', 'naturezas_juridicas', 'salario_minimo', 'simples_nacional'].map((n) => `${n}.json`),
    );
  });

  it.each(arquivos)('%s tem estrutura válida e o nome do arquivo bate com o campo "tabela"', (arquivo) => {
    const dados = JSON.parse(readFileSync(join(PASTA, arquivo), 'utf8'));
    const tabela = validarTabelaLegal(dados, arquivo.replace(/\.json$/, ''));
    // D-006: o jogo começa em 2026, então toda tabela precisa cobrir 01/01/2026.
    expect(vigenciaEm(tabela, '2026-01-01').desatualizada).toBe(false);
  });

  it('o carregador do jogo aceita todas as tabelas', () => {
    expect(Object.keys(carregarLegislacao().todas)).toHaveLength(arquivos.length);
  });
});
