import { describe, expect, it } from 'vitest';
import { ErroTabelaLegal, validarTabelaLegal, vigenciaEm } from '../../src/core/legislacao/tabelas';

const valida = {
  tabela: 'exemplo',
  status: 'A VALIDAR',
  vigencias: [
    { inicio: '2025-01-01', fim: '2025-12-31', fonte: 'Lei A', valor: '1' },
    { inicio: '2026-01-01', fim: '2026-12-31', fonte: ['Lei B'], valor: '2' },
  ],
};

function problemas(dados: unknown): string[] {
  try {
    validarTabelaLegal(dados);
    return [];
  } catch (e) {
    if (e instanceof ErroTabelaLegal) return e.problemas;
    throw e;
  }
}

describe('validação de tabelas legais', () => {
  it('aceita uma tabela bem formada', () => {
    expect(problemas(valida)).toEqual([]);
  });

  it('exige status, fonte e datas válidas', () => {
    expect(problemas({ ...valida, status: 'OK' })).toContain('campo "status" deve ser "A VALIDAR" ou "VALIDADO"');
    expect(problemas({ ...valida, vigencias: [{ inicio: '2026-02-30', fim: null, fonte: 'x' }] })[0]).toMatch(/inicio/);
    expect(problemas({ ...valida, vigencias: [{ inicio: '2026-01-01', fim: null, fonte: '' }] })[0]).toMatch(/fonte/);
    expect(problemas({ ...valida, vigencias: [] })[0]).toMatch(/vigencias/);
  });

  it('rejeita fim antes do início e vigências sobrepostas', () => {
    expect(problemas({ ...valida, vigencias: [{ inicio: '2026-02-01', fim: '2026-01-01', fonte: 'x' }] })[0]).toMatch(/anterior/);
    const sobrepostas = {
      ...valida,
      vigencias: [
        { inicio: '2025-01-01', fim: null, fonte: 'x' },
        { inicio: '2026-01-01', fim: null, fonte: 'y' },
      ],
    };
    expect(problemas(sobrepostas)[0]).toMatch(/sobrepostas/);
  });

  it('confere o nome esperado da tabela', () => {
    expect(() => validarTabelaLegal(valida, 'inss')).toThrow(/deveria ser "inss"/);
  });
});

describe('escolha da vigência pela data', () => {
  const tabela = validarTabelaLegal<(typeof valida.vigencias)[number]>(valida);

  it('escolhe a vigência que cobre a data, inclusive nos limites', () => {
    expect(vigenciaEm(tabela, '2025-01-01').vigencia.valor).toBe('1');
    expect(vigenciaEm(tabela, '2025-12-31').vigencia.valor).toBe('1');
    expect(vigenciaEm(tabela, '2026-01-01').vigencia.valor).toBe('2');
    expect(vigenciaEm(tabela, '2026-06-15').desatualizada).toBe(false);
  });

  it('depois da última vigência, usa a última e avisa que está desatualizada (D-006)', () => {
    const r = vigenciaEm(tabela, '2027-03-01');
    expect(r.vigencia.valor).toBe('2');
    expect(r.desatualizada).toBe(true);
  });

  it('antes da primeira vigência é erro', () => {
    expect(() => vigenciaEm(tabela, '2024-12-31')).toThrow(RangeError);
  });
});
