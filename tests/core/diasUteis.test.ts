import { describe, expect, it } from 'vitest';
import { calendario } from '../ajuda/contexto';

describe('dias úteis e vencimentos', () => {
  it('Carnaval: banco fechado, mas é dia útil trabalhista (ponto facultativo)', () => {
    // Páscoa de 2026 em 5 de abril: Carnaval em 16 e 17 de fevereiro.
    expect(calendario.temExpedienteBancario('2026-02-16')).toBe(false);
    expect(calendario.temExpedienteBancario('2026-02-17')).toBe(false);
    expect(calendario.ehDiaUtilTrabalhista('2026-02-16')).toBe(true);
  });

  it('Sexta-feira da Paixão e feriados fixos: sem banco e sem dia útil', () => {
    expect(calendario.temExpedienteBancario('2026-04-03')).toBe(false);
    expect(calendario.ehDiaUtilTrabalhista('2026-04-03')).toBe(false);
    expect(calendario.ehDiaUtilTrabalhista('2026-04-21')).toBe(false);
  });

  it('sábado conta como dia útil trabalhista; domingo não', () => {
    expect(calendario.ehDiaUtilTrabalhista('2026-01-03')).toBe(true);
    expect(calendario.ehDiaUtilTrabalhista('2026-01-04')).toBe(false);
    expect(calendario.temExpedienteBancario('2026-01-03')).toBe(false);
  });

  it('5º dia útil: em janeiro/2026 é dia 7 (o sábado dia 3 conta)', () => {
    expect(calendario.enesimoDiaUtil(2026, 1, 5)).toBe('2026-01-07');
    expect(calendario.enesimoDiaUtil(2026, 2, 5)).toBe('2026-02-06');
    expect(() => calendario.enesimoDiaUtil(2026, 2, 40)).toThrow(RangeError);
  });

  it('vencimento em fim de semana: antecipa ou prorroga', () => {
    expect(calendario.ajustarVencimento('2026-06-20', 'antecipa')).toBe('2026-06-19'); // sábado → sexta
    expect(calendario.ajustarVencimento('2026-06-20', 'prorroga')).toBe('2026-06-22'); // sábado → segunda
    expect(calendario.ajustarVencimento('2026-09-20', 'antecipa')).toBe('2026-09-18');
    expect(calendario.ajustarVencimento('2026-02-20', 'antecipa')).toBe('2026-02-20'); // já é dia útil
  });

  it('prorrogação atravessa o Carnaval: domingo 15/02/2026 vai para quarta 18/02', () => {
    expect(calendario.ajustarVencimento('2026-02-15', 'prorroga')).toBe('2026-02-18');
  });
});
