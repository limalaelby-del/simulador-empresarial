import { describe, expect, it } from 'vitest';
import jornada from '../../data/legislacao/jornada.json';
import { ESCALA_DA_EMPRESA } from '../../src/core/config/jogo';
import { validarTabelaLegal, vigenciaEm } from '../../src/core/legislacao/tabelas';
import {
  conferirEscala,
  formatarDuracao,
  minutosDoHorario,
  minutosTrabalhadosPorDia,
  minutosTrabalhadosPorSemana,
  type EscalaDeTrabalho,
  type VigenciaJornada,
} from '../../src/core/trabalho/escala';

const tabela = validarTabelaLegal<VigenciaJornada>(jornada, 'jornada');
const lei = (data: string) => vigenciaEm(tabela, data).vigencia;

const escala = (parcial: Partial<EscalaDeTrabalho>): EscalaDeTrabalho => ({ ...ESCALA_DA_EMPRESA, ...parcial });

describe('horários e durações', () => {
  it('converte HH:MM em minutos e recusa horários inválidos', () => {
    expect(minutosDoHorario('08:00')).toBe(480);
    expect(minutosDoHorario('17:36')).toBe(1056);
    expect(() => minutosDoHorario('8:00')).toThrow(RangeError);
    expect(() => minutosDoHorario('24:00')).toThrow(RangeError);
    expect(() => minutosDoHorario('12:60')).toThrow(RangeError);
  });

  it('formata durações', () => {
    expect(formatarDuracao(504)).toBe('8h24');
    expect(formatarDuracao(2520)).toBe('42h');
    expect(formatarDuracao(65)).toBe('1h05');
  });
});

describe('escala da empresa (D-021): segunda a sexta, 08:00 às 17:36, 1h12 de almoço', () => {
  it('soma 8h24 por dia e 42h por semana', () => {
    expect(minutosTrabalhadosPorDia(ESCALA_DA_EMPRESA)).toBe(8 * 60 + 24);
    expect(minutosTrabalhadosPorSemana(ESCALA_DA_EMPRESA)).toBe(42 * 60);
  });

  it('está dentro da lei em 2026, antes e depois da primeira etapa da nova jornada', () => {
    for (const data of ['2026-01-01', '2026-12-15', '2026-12-16', '2027-12-15']) {
      const r = conferirEscala(ESCALA_DA_EMPRESA, lei(data));
      expect(r.problemas, data).toEqual([]);
      expect(r.excedenteSemanalMinutos).toBe(0);
      expect(r.diasDeRepouso).toBe(2);
    }
  });

  it('passa de 8h por dia, então depende de acordo de compensação', () => {
    expect(conferirEscala(ESCALA_DA_EMPRESA, lei('2026-06-01')).exigeAcordoDeCompensacao).toBe(true);
  });

  it('a partir da jornada de 40h, 2h por semana viram hora extra', () => {
    const r = conferirEscala(ESCALA_DA_EMPRESA, lei('2027-12-16'));
    expect(r.limiteSemanalMinutos).toBe(40 * 60);
    expect(r.excedenteSemanalMinutos).toBe(120);
    expect(r.problemas).toHaveLength(1);
    expect(r.problemas[0]).toContain('2h viram hora extra');
  });
});

describe('conferência da escala com a lei', () => {
  it('jornada de 44h na escala 5x2 (08:00 às 18:00, 1h12 de almoço) era válida antes da mudança', () => {
    const antiga = escala({ fim: '18:00' });
    expect(minutosTrabalhadosPorSemana(antiga)).toBe(44 * 60);
    expect(conferirEscala(antiga, lei('2026-01-01')).problemas).toEqual([]);
    expect(conferirEscala(antiga, lei('2026-12-16')).excedenteSemanalMinutos).toBe(120);
  });

  it('escala 6x1 deixa de ser permitida na nova jornada', () => {
    const seisPorUm = escala({ diasDaSemana: [1, 2, 3, 4, 5, 6], fim: '15:12' }); // 6h por dia, 6 dias
    expect(conferirEscala(seisPorUm, lei('2026-01-01')).problemas).toEqual([]);
    const depois = conferirEscala(seisPorUm, lei('2026-12-16'));
    expect(depois.diasDeRepouso).toBe(1);
    expect(depois.problemas.some((p) => p.includes('descanso'))).toBe(true);
  });

  it('cobra almoço entre 1h e 2h para quem trabalha mais de 6h', () => {
    const curto = conferirEscala(escala({ intervaloMinutos: 30, fim: '16:54' }), lei('2026-01-01'));
    expect(curto.problemas.some((p) => p.includes('almoço'))).toBe(true);
    const longo = conferirEscala(escala({ intervaloMinutos: 150, fim: '18:54' }), lei('2026-01-01'));
    expect(longo.problemas.some((p) => p.includes('almoço'))).toBe(true);
  });

  it('não cobra intervalo de 1h para jornada de até 6h', () => {
    const meioPeriodo = escala({ fim: '14:15', inicioIntervalo: '12:00', intervaloMinutos: 15 });
    expect(minutosTrabalhadosPorDia(meioPeriodo)).toBe(6 * 60);
    expect(conferirEscala(meioPeriodo, lei('2026-01-01')).problemas).toEqual([]);
  });

  it('recusa escalas impossíveis', () => {
    expect(() => conferirEscala(escala({ fim: '07:00' }), lei('2026-01-01'))).toThrow(RangeError);
    expect(() => conferirEscala(escala({ diasDaSemana: [1, 1, 2] }), lei('2026-01-01'))).toThrow(RangeError);
    expect(() => conferirEscala(escala({ diasDaSemana: [0] }), lei('2026-01-01'))).toThrow(RangeError);
    expect(() => conferirEscala(escala({ inicioIntervalo: '17:00' }), lei('2026-01-01'))).toThrow(RangeError);
  });
});

describe('tabela jornada.json', () => {
  it('segue a sequência 44h → 42h → 40h', () => {
    expect(lei('2026-01-01').horas_semanais).toBe(44);
    expect(lei('2026-12-16').horas_semanais).toBe(42);
    expect(lei('2027-12-16').horas_semanais).toBe(40);
  });

  it('divisor mensal = horas semanais x 5', () => {
    for (const v of tabela.vigencias) expect(v.divisor_mensal_horas).toBe(v.horas_semanais * 5);
  });
});
