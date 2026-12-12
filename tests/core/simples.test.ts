import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { vigenciaEm } from '../../src/core/legislacao/tabelas';
import { apurarSimples, type MesTributario } from '../../src/core/tributos/simples';
import { contexto } from '../ajuda/contexto';

const simples = vigenciaEm(contexto.legislacao.simples, '2026-01-01').vigencia;

const mes = (competencia: string, receita: string, folha = '1621.00'): MesTributario => ({
  competencia,
  receita: r(receita),
  folha: r(folha),
});

/** Doze meses iguais, de 2025-01 a 2025-12. */
const anoIgual = (receita: string, folha: string) =>
  Array.from({ length: 12 }, (_, i) => mes(`2025-${String(i + 1).padStart(2, '0')}`, receita, folha));

describe('Simples Nacional: DAS do mês', () => {
  it('1º mês: RBT12 = receita do mês × 12; Fator R baixo leva ao Anexo V', () => {
    const a = apurarSimples(mes('2026-01', '15000.00'), [], simples);
    expect(a.metodo).toBe('proprio_mes');
    expect(a.rbt12).toBe(r('180000.00'));
    expect(a.anexo).toBe('V'); // 1.621 ÷ 15.000 = 10,8% < 28%
    expect(a.faixa).toBe(1);
    expect(a.das).toBe(r('2325.00')); // 15.000 × 15,5%
  });

  it('Fator R de exatamente 28% leva ao Anexo III; um centavo a menos, ao Anexo V', () => {
    expect(apurarSimples(mes('2026-01', '15000.00', '4200.00'), [], simples)).toMatchObject({ anexo: 'III', das: r('900.00') });
    expect(apurarSimples(mes('2026-01', '15000.00', '4199.99'), [], simples).anexo).toBe('V');
  });

  it('com 12 meses de atividade usa a soma dos 12 meses anteriores (RBT12 de R$ 300 mil, Anexo III)', () => {
    const a = apurarSimples(mes('2026-01', '25000.00', '7000.00'), anoIgual('25000.00', '7000.00'), simples);
    expect(a.metodo).toBe('ultimos_12_meses');
    expect(a.rbt12).toBe(r('300000.00'));
    expect(a.anexo).toBe('III');
    expect(a.faixa).toBe(2);
    expect(a.aliquotaEfetiva).toBeCloseTo(0.0808, 10); // (300.000 × 11,2% − 9.360) ÷ 300.000
    expect(a.das).toBe(r('2020.00'));
  });

  it('do 2º ao 12º mês usa a média dos meses anteriores × 12', () => {
    const anteriores = [mes('2026-01', '10000.00'), mes('2026-02', '20000.00'), mes('2026-03', '30000.00')];
    const a = apurarSimples(mes('2026-04', '20000.00'), anteriores, simples);
    expect(a.metodo).toBe('media_dos_meses_anteriores');
    expect(a.rbt12).toBe(r('240000.00'));
    expect(a.anexo).toBe('V');
    expect(a.aliquotaEfetiva).toBeCloseTo(0.16125, 10); // (240.000 × 18% − 4.500) ÷ 240.000
    expect(a.das).toBe(r('3225.00'));
  });

  it('meses anteriores sem receita: usa a receita do próprio mês × 12 (A VALIDAR)', () => {
    const anteriores = [mes('2026-01', '0.00'), mes('2026-02', '0.00')];
    const a = apurarSimples(mes('2026-03', '12000.00'), anteriores, simples);
    expect(a.metodo).toBe('proprio_mes');
    expect(a.rbt12).toBe(r('144000.00'));
    expect(a.das).toBe(r('1860.00'));
  });

  it('só os 12 meses mais recentes entram no RBT12 e no Fator R', () => {
    const antigos = [mes('2024-12', '900000.00', '0.00'), ...anoIgual('25000.00', '7000.00')];
    expect(apurarSimples(mes('2026-01', '25000.00'), antigos, simples)).toMatchObject({ rbt12: r('300000.00'), anexo: 'III' });
  });

  it('mês sem receita não gera DAS', () => {
    expect(apurarSimples(mes('2026-01', '0.00'), [], simples).das).toBe(0);
    expect(apurarSimples(mes('2026-02', '0.00'), anoIgual('25000.00', '7000.00'), simples).das).toBe(0);
  });

  it('arredonda o DAS ao centavo (meio centavo para cima)', () => {
    // Anexo V (sem folha): 333,33 × 15,5% = 51,66615
    expect(apurarSimples(mes('2026-01', '333.33', '0.00'), [], simples).das).toBe(r('51.67'));
    // Anexo III (folha alta): 333,33 × 6% = 19,9998
    expect(apurarSimples(mes('2026-01', '333.33'), [], simples).das).toBe(r('20.00'));
  });

  it('última faixa do Anexo V e receita acima do limite do Simples', () => {
    const alto = anoIgual('390000.00', '0.00'); // 4,68 milhões
    expect(apurarSimples(mes('2026-01', '390000.00'), alto, simples)).toMatchObject({ faixa: 6, anexo: 'V' });
    expect(() => apurarSimples(mes('2026-01', '1.00'), anoIgual('410000.00', '0.00'), simples)).toThrow(/limite/);
  });
});
