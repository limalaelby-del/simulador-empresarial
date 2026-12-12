import { describe, expect, it } from 'vitest';
import { REGRAS_EXPEDIENTE } from '../../src/core/config/jogo';
import { validarTabelaLegal } from '../../src/core/legislacao/tabelas';
import { Calendario, datasEspeciaisDoAno, domingoDePascoa, type VigenciaFeriados } from '../../src/core/tempo/calendario';
import feriados from '../../data/legislacao/feriados_nacionais.json';

const tabela = validarTabelaLegal<VigenciaFeriados>(feriados, 'feriados_nacionais');
const calendario = new Calendario(tabela, REGRAS_EXPEDIENTE);

describe('Páscoa', () => {
  it.each([
    [2024, '2024-03-31'],
    [2025, '2025-04-20'],
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2028, '2028-04-16'],
    [2038, '2038-04-25'],
  ])('domingo de Páscoa de %i é %s', (ano, esperado) => {
    expect(domingoDePascoa(ano)).toBe(esperado);
  });
});

describe('datas especiais de 2026', () => {
  const datas = datasEspeciaisDoAno(2026, tabela, REGRAS_EXPEDIENTE);
  const porData = Object.fromEntries(datas.map((d) => [d.data, d]));

  it('inclui os feriados nacionais fixos, inclusive 20 de novembro', () => {
    for (const data of ['2026-01-01', '2026-04-21', '2026-05-01', '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25']) {
      expect(porData[data]?.tipo).toBe('feriado');
      expect(porData[data]?.semExpediente).toBe(true);
    }
  });

  it('calcula as datas móveis a partir da Páscoa', () => {
    expect(porData['2026-02-16']?.nome).toMatch(/Carnaval/);
    expect(porData['2026-02-17']?.nome).toMatch(/Carnaval/);
    expect(porData['2026-04-03']?.nome).toBe('Sexta-feira da Paixão');
    expect(porData['2026-06-04']?.nome).toBe('Corpus Christi');
  });

  it('aplica as regras do jogo: Paixão sem expediente; Carnaval e Corpus Christi com expediente (D-016)', () => {
    expect(porData['2026-04-03']?.semExpediente).toBe(true);
    expect(porData['2026-02-16']?.semExpediente).toBe(false);
    expect(porData['2026-06-04']?.semExpediente).toBe(false);
  });

  it('vem em ordem cronológica', () => {
    const lista = datas.map((d) => d.data);
    expect(lista).toEqual([...lista].sort());
  });
});

describe('dias de expediente', () => {
  it('fins de semana e feriados não têm expediente', () => {
    expect(calendario.ehDiaDeExpediente('2026-01-01')).toBe(false); // feriado, quinta
    expect(calendario.ehDiaDeExpediente('2026-01-02')).toBe(true); // sexta
    expect(calendario.ehDiaDeExpediente('2026-01-03')).toBe(false); // sábado
    expect(calendario.ehDiaDeExpediente('2026-01-04')).toBe(false); // domingo
    expect(calendario.ehDiaDeExpediente('2026-01-05')).toBe(true); // segunda
    expect(calendario.ehDiaDeExpediente('2026-11-20')).toBe(false); // Consciência Negra, sexta
  });

  it('janeiro de 2026 tem 21 dias de expediente', () => {
    let total = 0;
    for (let dia = 1; dia <= 31; dia++) {
      if (calendario.ehDiaDeExpediente(`2026-01-${String(dia).padStart(2, '0')}`)) total++;
    }
    expect(total).toBe(21);
  });

  it('descreve o tipo de dia para a interface', () => {
    expect(calendario.descreverDia('2026-12-25')).toEqual({ rotulo: 'Natal', expediente: false });
    expect(calendario.descreverDia('2026-01-03')).toEqual({ rotulo: 'Sábado', expediente: false });
    expect(calendario.descreverDia('2026-02-16')).toEqual({ rotulo: 'Carnaval (segunda-feira) (ponto facultativo)', expediente: true });
    expect(calendario.descreverDia('2026-01-05')).toEqual({ rotulo: 'Dia de expediente', expediente: true });
  });
});
