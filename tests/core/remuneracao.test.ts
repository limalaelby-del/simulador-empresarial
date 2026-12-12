import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { vigenciaEm } from '../../src/core/legislacao/tabelas';
import {
  descontoDeDias,
  descontoValeTransporte,
  diasDoMesParaRepouso,
  divisorDeHoras,
  optaPeloValeTransporte,
  repousoSobreHorasExtras,
  repousosPerdidos,
  valorHorasExtras,
} from '../../src/core/tributos/remuneracao';
import { contexto } from '../ajuda/contexto';

const clt = vigenciaEm(contexto.legislacao.clt, '2026-01-01').vigencia;
const vt = clt.vale_transporte.desconto_maximo_percentual_salario_base;

describe('horas extras', () => {
  it('divisor: horas semanais × 5', () => {
    expect(divisorDeHoras(42 * 60)).toBe(210);
    expect(divisorDeHoras(44 * 60)).toBe(220);
  });

  it('R$ 3.150 em 42 h: hora de R$ 15, extra de R$ 22,50', () => {
    expect(valorHorasExtras(r('3150.00'), 60, 42 * 60, '50')).toBe(r('22.50'));
    expect(valorHorasExtras(r('3150.00'), 90, 42 * 60, '50')).toBe(r('33.75'));
    expect(valorHorasExtras(r('3150.00'), 600, 42 * 60, '50')).toBe(r('225.00'));
    expect(valorHorasExtras(r('3150.00'), 0, 42 * 60, '50')).toBe(0);
  });

  it('reflexo no repouso: abril de 2026 tem 24 dias úteis e 6 de descanso', () => {
    const feriados = new Set(['2026-04-03', '2026-04-21']);
    expect(diasDoMesParaRepouso(2026, 4, (d) => feriados.has(d))).toEqual({ uteis: 24, descanso: 6 });
    expect(repousoSobreHorasExtras(r('225.00'), 24, 6)).toBe(r('56.25'));
  });
});

describe('faltas e vale-transporte', () => {
  it('desconto de dias pelo mês comercial', () => {
    expect(descontoDeDias(r('3000.00'), 2, clt.mes_comercial_dias)).toBe(r('200.00'));
    expect(descontoDeDias(r('3000.00'), 0, clt.mes_comercial_dias)).toBe(0);
  });

  it('cada semana com falta perde o domingo uma vez', () => {
    // terça 17/03, quinta 19/03 e terça 24/03 de 2026
    expect(repousosPerdidos(['2026-03-17', '2026-03-19', '2026-03-24'], clt.faltas)).toEqual(['2026-03-22', '2026-03-29']);
  });

  it('vale-transporte: desconto de até 6% do salário-base', () => {
    expect(vt).toBe('6');
    expect(descontoValeTransporte(r('3000.00'), r('220.00'), vt)).toBe(r('180.00'));
    expect(descontoValeTransporte(r('3000.00'), r('150.00'), vt)).toBe(r('150.00'));
    expect(optaPeloValeTransporte(r('3000.00'), r('220.00'), vt)).toBe(true);
    expect(optaPeloValeTransporte(r('5000.00'), r('220.00'), vt)).toBe(false);
  });
});
