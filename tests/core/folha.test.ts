import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { vigenciaEm } from '../../src/core/legislacao/tabelas';
import {
  calcularSalario,
  custoMensalDoFuncionario,
  diasNoMesDeAdmissao,
  inssDoEmpregado,
  lerFracao,
  salarioProporcional,
} from '../../src/core/tributos/folha';
import { contexto } from '../ajuda/contexto';

const leg = contexto.legislacao;
const tabelas = {
  inss: vigenciaEm(leg.inss, '2026-01-01').vigencia,
  irrf: vigenciaEm(leg.irrf, '2026-01-01').vigencia,
  fgts: vigenciaEm(leg.fgts, '2026-01-01').vigencia,
  clt: vigenciaEm(leg.clt, '2026-01-01').vigencia,
};

describe('INSS do empregado (progressivo por faixa)', () => {
  it.each([
    ['1621.00', '121.58'], // 1.621 × 7,5% = 121,575
    ['3000.00', '248.60'], // 121,575 + 115,3656 + 11,6592 = 248,5998
    ['6500.00', '711.51'], // … + 174,1716 + 300,4022 = 711,5144
    ['8475.55', '988.09'], // no teto
    ['20000.00', '988.09'], // acima do teto, o desconto para no teto
  ])('salário de R$ %s → INSS de R$ %s', (salario, esperado) => {
    expect(inssDoEmpregado(r(salario), tabelas.inss)).toBe(r(esperado));
  });
});

describe('salário de R$ 3.000 (exemplo do GAME_DESIGN)', () => {
  const c = calcularSalario(r('3000.00'), tabelas);

  it('descontos e líquido', () => {
    expect(c.inss).toBe(r('248.60'));
    // Base pelo desconto simplificado (3.000 − 607,20 = 2.392,80) fica na faixa isenta.
    expect(c.irrf.metodo).toBe('desconto_simplificado');
    expect(c.irrf.imposto).toBe(0);
    expect(c.liquido).toBe(r('2751.40'));
  });

  it('FGTS é custo da empresa e não sai do salário', () => {
    expect(c.fgts).toBe(r('240.00'));
    expect(c.liquido + c.inss + c.irrf.imposto).toBe(c.bruto);
  });

  it('custo real por mês com provisões de 13º e férias + 1/3', () => {
    const custo = custoMensalDoFuncionario(r('3000.00'), tabelas);
    expect(custo.decimoTerceiro).toBe(r('250.00'));
    expect(custo.ferias).toBe(r('250.00'));
    expect(custo.tercoFerias).toBe(r('83.33'));
    expect(custo.fgtsSobreProvisoes).toBe(r('46.67')); // 8% de 583,33
    expect(custo.total).toBe(r('3870.00'));
  });
});

describe('salário com IRRF', () => {
  it('desconta o IRRF com a redução da Lei 15.270 e fecha a conta', () => {
    const c = calcularSalario(r('6500.00'), tabelas);
    expect(c.irrf.imposto).toBeGreaterThan(0);
    expect(c.irrf.reducao).toBeGreaterThan(0);
    expect(c.liquido).toBe(r('6500.00') - c.inss - c.irrf.imposto);
    expect(c.fgts).toBe(r('520.00'));
  });
});

describe('mês da admissão', () => {
  it('conta os dias do mês comercial de 30 dias, da admissão ao dia 30', () => {
    expect(diasNoMesDeAdmissao(1, tabelas.clt)).toBe(30);
    expect(diasNoMesDeAdmissao(16, tabelas.clt)).toBe(15);
    expect(diasNoMesDeAdmissao(31, tabelas.clt)).toBe(1);
  });

  it('salário proporcional arredondado ao centavo', () => {
    expect(salarioProporcional(r('3000.00'), 15, tabelas.clt)).toBe(r('1500.00'));
    expect(salarioProporcional(r('3333.33'), 7, tabelas.clt)).toBe(r('777.78')); // 777,777
    expect(salarioProporcional(r('3000.00'), 30, tabelas.clt)).toBe(r('3000.00'));
  });

  it('lê frações da CLT', () => {
    expect(lerFracao('1/3')).toEqual({ num: 1n, den: 3n });
    expect(lerFracao('1/12')).toEqual({ num: 1n, den: 12n });
  });
});
