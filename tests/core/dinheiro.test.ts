import { describe, expect, it } from 'vitest';
import {
  aplicarPercentual,
  decimalParaFracao,
  dividirArredondando,
  formatarReais,
  lerReaisDigitados,
  multiplicarPorDecimal,
  reaisParaCentavos,
} from '../../src/core/dinheiro/dinheiro';

describe('dinheiro em centavos (D-004)', () => {
  it('converte texto decimal em centavos, sem ponto flutuante', () => {
    expect(reaisParaCentavos('1621.00')).toBe(162100);
    expect(reaisParaCentavos('0.1')).toBe(10);
    expect(reaisParaCentavos('199.90')).toBe(19990);
    expect(reaisParaCentavos('-3')).toBe(-300);
    expect(() => reaisParaCentavos('1.005')).toThrow(RangeError);
    expect(() => reaisParaCentavos('1,00')).toThrow(RangeError);
  });

  it('lê frações exatas', () => {
    expect(decimalParaFracao('7.5')).toEqual({ num: 75n, den: 10n });
    expect(decimalParaFracao('0.133145')).toEqual({ num: 133145n, den: 1000000n });
  });

  it('arredonda meio centavo para cima, simétrico nos negativos', () => {
    expect(dividirArredondando(5n, 10n)).toBe(1n); // 0,5 → 1
    expect(dividirArredondando(4n, 10n)).toBe(0n);
    expect(dividirArredondando(-5n, 10n)).toBe(-1n);
    expect(dividirArredondando(15n, 10n)).toBe(2n);
  });

  it('aplica percentuais e coeficientes ao centavo', () => {
    expect(aplicarPercentual(162100, '11')).toBe(17831); // 11% de R$ 1.621,00 = R$ 178,31
    expect(aplicarPercentual(847555, '11')).toBe(93231); // 93.231,05 centavos → R$ 932,31
    expect(aplicarPercentual(100000, '7.5')).toBe(7500);
    expect(multiplicarPorDecimal(600000, '0.133145')).toBe(79887); // R$ 798,87
  });

  it('formata no padrão brasileiro', () => {
    expect(formatarReais(162100)).toBe('R$ 1.621,00');
    expect(formatarReais(5)).toBe('R$ 0,05');
    expect(formatarReais(100000000)).toBe('R$ 1.000.000,00');
    expect(formatarReais(-123456)).toBe('-R$ 1.234,56');
  });

  it('lê valores digitados pelo jogador', () => {
    expect(lerReaisDigitados('1.621,00')).toBe(162100);
    expect(lerReaisDigitados('1621,5')).toBe(162150);
    expect(lerReaisDigitados('R$ 2.000')).toBe(200000);
    expect(lerReaisDigitados('2000')).toBe(200000);
    expect(lerReaisDigitados('abc')).toBeNull();
    expect(lerReaisDigitados('1,234')).toBeNull();
    expect(lerReaisDigitados('')).toBeNull();
  });
});
