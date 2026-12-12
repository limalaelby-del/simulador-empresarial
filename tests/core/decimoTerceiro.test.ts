import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { vigenciaEm } from '../../src/core/legislacao/tabelas';
import { calcularIrrf } from '../../src/core/tributos/proLabore';
import { avosDeDecimoTerceiro, decimoTerceiroDoAno, primeiraParcela, segundaParcela } from '../../src/core/tributos/decimoTerceiro';
import { contexto } from '../ajuda/contexto';

const leg = contexto.legislacao;
const decimo = vigenciaEm(leg.clt, '2026-01-01').vigencia.decimo_terceiro;
const tabelas = {
  inss: vigenciaEm(leg.inss, '2026-01-01').vigencia,
  irrf: vigenciaEm(leg.irrf, '2026-01-01').vigencia,
  fgts: vigenciaEm(leg.fgts, '2026-01-01').vigencia,
  decimo,
};

describe('13º salário', () => {
  it('prazos da tabela: 30/11 e 20/12', () => {
    expect(decimo.primeira_parcela.ate).toEqual({ mes: 11, dia: 30 });
    expect(decimo.segunda_parcela.ate).toEqual({ mes: 12, dia: 20 });
  });

  it('avos: mês com 15 dias ou mais de contrato', () => {
    expect(avosDeDecimoTerceiro('2026-03-02', '2026-12-31', 2026, decimo)).toBe(10);
    expect(avosDeDecimoTerceiro('2026-03-18', '2026-12-31', 2026, decimo)).toBe(9); // março com 14 dias
    expect(avosDeDecimoTerceiro('2024-05-10', '2026-12-31', 2026, decimo)).toBe(12);
  });

  it('primeira parcela: metade, sem descontos', () => {
    expect(decimoTerceiroDoAno(r('3000.00'), 10, decimo)).toBe(r('2500.00'));
    expect(primeiraParcela(r('3000.00'), 10, decimo)).toBe(r('1250.00'));
    expect(primeiraParcela(r('3600.00'), 12, decimo)).toBe(r('1800.00'));
  });

  it('segunda parcela: INSS e IRRF sobre o 13º inteiro, abatida a primeira', () => {
    const s = segundaParcela({ salario: r('3600.00'), avos: 12, primeira: r('1800.00') }, tabelas);
    expect(s.total).toBe(r('3600.00'));
    // 121,575 + 115,3656 + 697,16 × 12% = 320,5998
    expect(s.inss).toBe(r('320.60'));
    expect(s.irrf).toBe(0); // até R$ 5.000 a redução zera o imposto
    expect(s.liquido).toBe(r('1479.40'));
    expect(s.fgts).toBe(r('144.00')); // o FGTS da 1ª parcela já foi em novembro
  });

  it('acima de R$ 5.000 há IRRF, calculado só sobre o 13º', () => {
    const s = segundaParcela({ salario: r('6000.00'), avos: 12, primeira: r('3000.00') }, tabelas);
    // 121,575 + 115,3656 + 174,1716 + 1.645,73 × 14% = 641,5144
    expect(s.inss).toBe(r('641.51'));
    const ir = calcularIrrf({ rendimento: r('6000.00'), inssRetido: r('641.51'), dependentes: 0 }, tabelas.irrf).imposto;
    expect(ir).toBeGreaterThan(0);
    expect(s.irrf).toBe(ir);
    expect(s.liquido).toBe(r('3000.00') - r('641.51') - ir);
  });
});
