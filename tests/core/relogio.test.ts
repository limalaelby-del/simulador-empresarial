import { describe, expect, it } from 'vitest';
import { avancarTempo, ehHorarioDeAlmoco, formatarHora, type CalendarioExpediente, type EstadoTempo } from '../../src/core/tempo/relogio';
import { REGRAS_EXPEDIENTE } from '../../src/core/config/jogo';
import { validarTabelaLegal } from '../../src/core/legislacao/tabelas';
import { Calendario, type VigenciaFeriados } from '../../src/core/tempo/calendario';
import feriados from '../../data/legislacao/feriados_nacionais.json';

/** Calendário artificial: todo dia é de expediente (15 s na velocidade 1x). */
const sempreExpediente: CalendarioExpediente = { ehDiaDeExpediente: () => true };
const calendarioReal = new Calendario(validarTabelaLegal<VigenciaFeriados>(feriados, 'feriados_nacionais'), REGRAS_EXPEDIENTE);

const inicio: EstadoTempo = { data: '2026-01-05', fracaoDia: 0, velocidade: 1 };

describe('relógio do jogo', () => {
  it('não avança quando pausado', () => {
    const r = avancarTempo({ ...inicio, velocidade: 0 }, 60_000, sempreExpediente);
    expect(r.tempo).toEqual({ ...inicio, velocidade: 0 });
    expect(r.diasIniciados).toEqual([]);
  });

  it('um dia de expediente dura 15 s na velocidade 1x', () => {
    const meio = avancarTempo(inicio, 7_500, sempreExpediente);
    expect(meio.tempo.data).toBe('2026-01-05');
    expect(meio.tempo.fracaoDia).toBeCloseTo(0.5);
    const fim = avancarTempo(inicio, 15_000, sempreExpediente);
    expect(fim.tempo.data).toBe('2026-01-06');
    expect(fim.tempo.fracaoDia).toBe(0);
    expect(fim.diasIniciados).toEqual(['2026-01-06']);
  });

  it('a velocidade multiplica o avanço', () => {
    const r2 = avancarTempo({ ...inicio, velocidade: 2 }, 7_500, sempreExpediente);
    expect(r2.tempo.data).toBe('2026-01-06');
    const r4 = avancarTempo({ ...inicio, velocidade: 4 }, 15_000, sempreExpediente);
    expect(r4.tempo.data).toBe('2026-01-09');
    expect(r4.diasIniciados).toEqual(['2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09']);
  });

  it('fim de semana passa rápido (3 s por dia)', () => {
    // Sexta 09/01 às 0% → sexta inteira (15 s) + sábado (3 s) + domingo (3 s) = segunda.
    const r = avancarTempo({ ...inicio, data: '2026-01-09' }, 21_000, calendarioReal);
    expect(r.tempo.data).toBe('2026-01-12');
    expect(r.tempo.fracaoDia).toBe(0);
  });

  it('janeiro de 2026 dura 5 min 45 s na velocidade 1x (D-007)', () => {
    // 21 dias de expediente × 15 s + 10 dias sem expediente × 3 s = 345 s
    const r = avancarTempo({ data: '2026-01-01', fracaoDia: 0, velocidade: 1 }, 345_000, calendarioReal);
    expect(r.tempo.data).toBe('2026-02-01');
    expect(r.tempo.fracaoDia).toBe(0);
    expect(r.diasIniciados).toHaveLength(31);
  });

  it('é determinístico: avançar em passos pequenos chega ao mesmo dia', () => {
    let tempo: EstadoTempo = { data: '2026-01-01', fracaoDia: 0, velocidade: 1 };
    for (let i = 0; i < 345_000 / 250; i++) tempo = avancarTempo(tempo, 250, calendarioReal).tempo;
    tempo = avancarTempo(tempo, 1, calendarioReal).tempo; // folga para arredondamento de ponto flutuante
    expect(tempo.data).toBe('2026-02-01');
    expect(tempo.fracaoDia).toBeLessThan(0.001);
  });

  it('exibe a hora do expediente entre 08:00 e 17:36 (D-021)', () => {
    expect(formatarHora(0)).toBe('08:00');
    expect(formatarHora(0.5)).toBe('12:40'); // metade de 9h36 = 12:48, arredonda para 12:40
    expect(formatarHora(0.999)).toBe('17:30');
    expect(formatarHora(0.26)).toBe('10:20'); // 10:29 arredonda para baixo em passos de 10 min
    expect(formatarHora(0.999, 1)).toBe('17:35');
    expect(formatarHora(1, 1)).toBe('17:36');
  });

  it('marca o almoço das 12:00 às 13:12', () => {
    const fracao = (hhmm: string) => {
      const [h, m] = hhmm.split(':').map(Number) as [number, number];
      return (h * 60 + m - 480) / 576;
    };
    expect(ehHorarioDeAlmoco(fracao('11:59'))).toBe(false);
    expect(ehHorarioDeAlmoco(fracao('12:00'))).toBe(true);
    expect(ehHorarioDeAlmoco(fracao('13:11'))).toBe(true);
    expect(ehHorarioDeAlmoco(fracao('13:12'))).toBe(false);
  });
});
