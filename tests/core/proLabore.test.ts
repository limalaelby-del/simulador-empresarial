import { describe, expect, it } from 'vitest';
import inssJson from '../../data/legislacao/inss.json';
import irrfJson from '../../data/legislacao/irrf.json';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { validarTabelaLegal, vigenciaEm } from '../../src/core/legislacao/tabelas';
import {
  calcularIrrf,
  calcularProLabore,
  inssDoProLabore,
  type VigenciaInss,
  type VigenciaIrrf,
} from '../../src/core/tributos/proLabore';

const inss = vigenciaEm(validarTabelaLegal<VigenciaInss>(inssJson, 'inss'), '2026-01-01').vigencia;
const irrf = vigenciaEm(validarTabelaLegal<VigenciaIrrf>(irrfJson, 'irrf'), '2026-01-01').vigencia;

// Casos conferíveis à mão com as tabelas de 2026 (A VALIDAR) de data/legislacao/.
describe('INSS do pró-labore (11%, limitado ao teto)', () => {
  it('um salário mínimo: 11% de R$ 1.621,00 = R$ 178,31', () => {
    expect(inssDoProLabore(r('1621.00'), inss).valor).toBe(r('178.31'));
  });

  it('acima do teto, incide só sobre R$ 8.475,55 (R$ 932,31)', () => {
    const calculo = inssDoProLabore(r('10000.00'), inss);
    expect(calculo.base).toBe(r('8475.55'));
    expect(calculo.valor).toBe(r('932.31'));
  });

  it('recusa valores negativos', () => {
    expect(() => inssDoProLabore(-1, inss)).toThrow(RangeError);
  });
});

describe('IRRF com a redução da Lei 15.270/2025', () => {
  it('R$ 1.621,00: isento (base simplificada R$ 1.013,80)', () => {
    const c = calcularIrrf({ rendimento: r('1621.00'), inssRetido: r('178.31') }, irrf);
    expect(c.metodo).toBe('desconto_simplificado');
    expect(c.base).toBe(r('1013.80'));
    expect(c.imposto).toBe(0);
  });

  it('R$ 5.000,00: imposto de tabela R$ 312,89, zerado pela redução', () => {
    const c = calcularIrrf({ rendimento: r('5000.00'), inssRetido: r('550.00') }, irrf);
    expect(c.base).toBe(r('4392.80')); // 5.000,00 − 607,20 (simplificado é melhor que 550,00 de INSS)
    expect(c.aliquota).toBe('22.5');
    expect(c.impostoTabela).toBe(r('312.89')); // 4.392,80 × 22,5% − 675,49
    expect(c.reducao).toBe(r('312.89'));
    expect(c.imposto).toBe(0);
  });

  it('R$ 6.000,00: redução parcial de R$ 179,75 e imposto de R$ 380,02', () => {
    const c = calcularIrrf({ rendimento: r('6000.00'), inssRetido: r('660.00') }, irrf);
    expect(c.metodo).toBe('deducoes_legais');
    expect(c.base).toBe(r('5340.00'));
    expect(c.impostoTabela).toBe(r('559.77')); // 5.340,00 × 27,5% − 908,73
    expect(c.reducao).toBe(r('179.75')); // 978,62 − 0,133145 × 6.000,00
    expect(c.imposto).toBe(r('380.02'));
  });

  it('R$ 7.350,00: a redução chega a zero', () => {
    const c = calcularIrrf({ rendimento: r('7350.00'), inssRetido: r('808.50') }, irrf);
    expect(c.reducao).toBe(0);
    expect(c.imposto).toBe(r('890.18'));
  });

  it('R$ 10.000,00: sem redução, imposto de R$ 1.584,88', () => {
    const c = calcularIrrf({ rendimento: r('10000.00'), inssRetido: r('932.31') }, irrf);
    expect(c.base).toBe(r('9067.69'));
    expect(c.reducao).toBe(0);
    expect(c.imposto).toBe(r('1584.88'));
  });

  it('dependentes reduzem a base pelas deduções legais', () => {
    const sem = calcularIrrf({ rendimento: r('10000.00'), inssRetido: r('932.31') }, irrf);
    const com = calcularIrrf({ rendimento: r('10000.00'), inssRetido: r('932.31'), dependentes: 2 }, irrf);
    expect(sem.base - com.base).toBe(2 * r('189.59'));
  });
});

describe('pró-labore completo', () => {
  it('R$ 1.621,00: líquido de R$ 1.442,69 e DARF de R$ 178,31', () => {
    const c = calcularProLabore(r('1621.00'), inss, irrf);
    expect(c.liquido).toBe(r('1442.69'));
    expect(c.retencoes).toBe(r('178.31'));
  });

  it('R$ 6.000,00: INSS R$ 660,00 + IRRF R$ 380,02; líquido R$ 4.959,98', () => {
    const c = calcularProLabore(r('6000.00'), inss, irrf);
    expect(c.inss).toBe(r('660.00'));
    expect(c.irrf.imposto).toBe(r('380.02'));
    expect(c.liquido).toBe(r('4959.98'));
    expect(c.liquido + c.retencoes).toBe(c.bruto);
  });
});
