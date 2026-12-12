import { describe, expect, it } from 'vitest';
import {
  deDias,
  diaDaSemana,
  diasNoMes,
  diferencaEmDias,
  ehDataValida,
  formatarCurta,
  formatarPorExtenso,
  paraDias,
  somarDias,
} from '../../src/core/datas/data';

describe('datas civis', () => {
  it('converte para dias desde 1970-01-01 e de volta', () => {
    expect(paraDias('1970-01-01')).toBe(0);
    expect(paraDias('1970-01-02')).toBe(1);
    expect(paraDias('1969-12-31')).toBe(-1);
    expect(paraDias('2000-03-01')).toBe(11017);
    for (const data of ['1900-02-28', '2000-02-29', '2024-02-29', '2026-01-01', '2026-12-31', '2100-03-01']) {
      expect(deDias(paraDias(data))).toBe(data);
    }
  });

  it('valida datas, incluindo anos bissextos', () => {
    expect(ehDataValida('2024-02-29')).toBe(true);
    expect(ehDataValida('2026-02-29')).toBe(false);
    expect(ehDataValida('1900-02-29')).toBe(false); // 1900 não é bissexto
    expect(ehDataValida('2000-02-29')).toBe(true); // 2000 é
    expect(ehDataValida('2026-13-01')).toBe(false);
    expect(ehDataValida('2026-04-31')).toBe(false);
    expect(ehDataValida('2026-1-1')).toBe(false);
    expect(ehDataValida('abc')).toBe(false);
    expect(diasNoMes(2026, 2)).toBe(28);
    expect(diasNoMes(2028, 2)).toBe(29);
  });

  it('soma dias atravessando meses e anos', () => {
    expect(somarDias('2026-01-31', 1)).toBe('2026-02-01');
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(somarDias('2028-03-01', -1)).toBe('2028-02-29');
    expect(diferencaEmDias('2026-01-01', '2027-01-01')).toBe(365);
    expect(diferencaEmDias('2028-01-01', '2029-01-01')).toBe(366);
  });

  it('calcula o dia da semana (0 = domingo)', () => {
    expect(diaDaSemana('1970-01-01')).toBe(4); // quinta-feira
    expect(diaDaSemana('2026-01-01')).toBe(4); // quinta-feira
    expect(diaDaSemana('2026-01-03')).toBe(6); // sábado
    expect(diaDaSemana('2026-01-04')).toBe(0); // domingo
    expect(diaDaSemana('2026-12-25')).toBe(5); // sexta-feira
  });

  it('formata em português', () => {
    expect(formatarPorExtenso('2026-01-05')).toBe('segunda-feira, 5 de janeiro de 2026');
    expect(formatarCurta('2026-01-05')).toBe('05/01/2026');
  });
});
