import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { vigenciaEm } from '../../src/core/legislacao/tabelas';
import { calcularIrrf } from '../../src/core/tributos/proLabore';
import {
  abonoMaximo,
  calcularFerias,
  diasAposLimite,
  diasDeFeriasPorFaltas,
  ehDomingo,
  fimDasFerias,
  indiceDoPeriodo,
  periodoAquisitivo,
  validarProgramacaoDeFerias,
  type CalendarioFerias,
  type PedidoFerias,
} from '../../src/core/tributos/ferias';
import { calendario, contexto } from '../ajuda/contexto';

const leg = contexto.legislacao;
const clt = vigenciaEm(leg.clt, '2026-01-01').vigencia;
const regras = clt.ferias;
const tabelas = {
  inss: vigenciaEm(leg.inss, '2026-01-01').vigencia,
  irrf: vigenciaEm(leg.irrf, '2026-01-01').vigencia,
  fgts: vigenciaEm(leg.fgts, '2026-01-01').vigencia,
  ferias: regras,
  mesComercialDias: clt.mes_comercial_dias,
};

describe('períodos de férias', () => {
  it('aquisitivo de 12 meses e concessivo nos 12 seguintes', () => {
    expect(periodoAquisitivo('2025-03-10', 0, regras)).toEqual({ indice: 0, inicio: '2025-03-10', fim: '2026-03-09', limiteConcessao: '2027-03-09' });
    expect(periodoAquisitivo('2025-03-10', 1, regras)).toEqual({ indice: 1, inicio: '2026-03-10', fim: '2027-03-09', limiteConcessao: '2028-03-09' });
    expect(indiceDoPeriodo('2025-03-10', '2026-03-09', regras)).toBe(0);
    expect(indiceDoPeriodo('2025-03-10', '2026-03-10', regras)).toBe(1);
  });

  it.each([
    [0, 30],
    [5, 30],
    [6, 24],
    [14, 24],
    [15, 18],
    [23, 18],
    [24, 12],
    [32, 12],
    [33, 0],
  ])('%i faltas sem justificativa dão %i dias (art. 130)', (faltas, dias) => {
    expect(diasDeFeriasPorFaltas(faltas, regras)).toBe(dias);
  });

  it('abono de até 1/3 do direito', () => {
    expect(abonoMaximo(30, regras)).toBe(10);
    expect(abonoMaximo(24, regras)).toBe(8);
    expect(abonoMaximo(12, regras)).toBe(4);
  });

  it('dias de gozo e dias depois do limite de concessão', () => {
    expect(fimDasFerias('2026-03-16', 30)).toBe('2026-04-14');
    expect(diasAposLimite('2027-03-01', 20, '2027-03-09')).toBe(11); // 10/03 a 20/03
    expect(diasAposLimite('2027-02-01', 20, '2027-03-09')).toBe(0);
  });
});

describe('recibo de férias (R$ 3.000)', () => {
  it('30 dias com 1/3: INSS sobre 4.000, IRRF zerado pela redução', () => {
    const f = calcularFerias({ salario: r('3000.00'), diasGozo: 30, diasAbono: 0, diasEmDobro: 0 }, tabelas);
    expect(f.ferias).toBe(r('3000.00'));
    expect(f.terco).toBe(r('1000.00'));
    expect(f.bruto).toBe(r('4000.00'));
    // 1.621 × 7,5% + 1.281,84 × 9% + 1.097,16 × 12% = 121,575 + 115,3656 + 131,6592
    expect(f.inss).toBe(r('368.60'));
    expect(f.irrf).toBe(0);
    expect(f.liquido).toBe(r('3631.40'));
    expect(f.fgts).toBe(r('320.00'));
  });

  it('20 dias e 10 vendidos: o abono e seu 1/3 não têm INSS nem FGTS', () => {
    const f = calcularFerias({ salario: r('3000.00'), diasGozo: 20, diasAbono: 10, diasEmDobro: 0 }, tabelas);
    expect(f.ferias).toBe(r('2000.00'));
    expect(f.terco).toBe(r('666.67'));
    expect(f.abono).toBe(r('1000.00'));
    expect(f.tercoAbono).toBe(r('333.33'));
    expect(f.bruto).toBe(r('4000.00'));
    expect(f.baseInss).toBe(r('2666.67'));
    expect(f.inss).toBe(r('215.69')); // 121,575 + 1.045,67 × 9%
    expect(f.fgts).toBe(r('213.33'));
    expect(f.liquido).toBe(r('3784.31'));
  });

  it('dias fora do período concessivo em dobro: a dobra só tem IRRF', () => {
    const f = calcularFerias({ salario: r('3000.00'), diasGozo: 30, diasAbono: 0, diasEmDobro: 10 }, tabelas);
    expect(f.dobra).toBe(r('1333.33')); // 1.000 + 1/3
    expect(f.bruto).toBe(r('5333.33'));
    expect(f.baseInss).toBe(r('4000.00'));
    expect(f.fgts).toBe(r('320.00'));
    const ir = calcularIrrf({ rendimento: r('5333.33'), inssRetido: r('368.60'), dependentes: 0 }, tabelas.irrf).imposto;
    expect(ir).toBeGreaterThan(0);
    expect(f.irrf).toBe(ir);
  });

  it('rejeita dias inválidos', () => {
    expect(() => calcularFerias({ salario: r('3000.00'), diasGozo: 5, diasAbono: 0, diasEmDobro: 6 }, tabelas)).toThrow();
  });
});

describe('programação das férias', () => {
  const cal: CalendarioFerias = {
    ehDiaDeExpediente: (d) => calendario.ehDiaDeExpediente(d),
    ehDescanso: (d) => ehDomingo(d) || (calendario.dataEspecial(d)?.feriadoLegal ?? false),
  };
  // Admitido em 10/03/2025: o primeiro período aquisitivo fecha em 09/03/2026.
  const base: PedidoFerias = { hoje: '2026-01-15', admissao: '2025-03-10', periodo: 0, inicio: '2026-03-16', dias: 30, abono: 0, faltas: 0, anteriores: [] };
  const validar = (p: Partial<PedidoFerias>) => validarProgramacaoDeFerias({ ...base, ...p }, regras, cal);

  it('30 dias a partir de uma segunda-feira, com aviso de 30 dias', () => {
    expect(validar({})).toBeNull();
    expect(validar({ dias: 20, abono: 10 })).toBeNull();
  });

  it('só depois do período aquisitivo e com 30 dias de aviso', () => {
    expect(validar({ inicio: '2026-03-09' })).toMatch(/período aquisitivo/);
    expect(validar({ hoje: '2026-03-02' })).toMatch(/30 dias de antecedência/);
  });

  it('começa em dia de expediente e fora dos 2 dias antes de domingo ou feriado', () => {
    expect(validar({ inicio: '2026-03-19' })).toBeNull(); // quinta: sexta e sábado não são descanso
    expect(validar({ inicio: '2026-03-20' })).toMatch(/2 dias antes/); // sexta: domingo em 2 dias
    expect(validar({ inicio: '2026-03-21' })).toMatch(/expediente/); // sábado
    expect(validar({ inicio: '2026-04-20' })).toMatch(/2 dias antes/); // véspera de Tiradentes
  });

  it('abono de até 1/3 e direito reduzido pelas faltas', () => {
    expect(validar({ dias: 19, abono: 11 })).toMatch(/até 10 dias/);
    expect(validar({ faltas: 10 })).toMatch(/só tem mais 24 dias/);
    expect(validar({ faltas: 10, dias: 16, abono: 8 })).toBeNull();
    expect(validar({ faltas: 33 })).toMatch(/perde o direito/);
  });

  it('fracionamento: até 3 partes, uma com 14 dias ou mais, as outras com 5 ou mais', () => {
    expect(validar({ dias: 4 })).toMatch(/pelo menos 5/);
    expect(validar({ dias: 10 })).toBeNull(); // sobram 20, ainda cabe uma parte de 14
    const dez = { inicio: '2026-05-04', dias: 10, abono: 0 };
    expect(validar({ dias: 7, anteriores: [dez] })).toMatch(/pelo menos 14/);
    const dezesseis = { inicio: '2026-05-04', dias: 16, abono: 0 };
    const cinco = { inicio: '2026-07-06', dias: 5, abono: 0 };
    expect(validar({ dias: 5, anteriores: [dezesseis] })).toBeNull();
    expect(validar({ dias: 5, anteriores: [dezesseis, cinco] })).toMatch(/Sobrariam 4 dias/);
    expect(validar({ dias: 9, anteriores: [dezesseis, cinco] })).toBeNull();
    expect(validar({ dias: 5, anteriores: [dezesseis, cinco, cinco] })).toMatch(/no máximo 3/);
    expect(validar({ dias: 6, anteriores: [{ inicio: '2026-05-04', dias: 14, abono: 0 }, cinco] })).toMatch(/última parte/);
  });

  it('não sobrepõe férias já programadas', () => {
    expect(validar({ inicio: '2026-03-26', dias: 14, anteriores: [{ inicio: '2026-03-16', dias: 16, abono: 0 }] })).toMatch(/sobrepõem/);
  });
});
