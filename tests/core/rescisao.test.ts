import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { vigenciaEm } from '../../src/core/legislacao/tabelas';
import {
  anosCompletos,
  avosDeDecimoTerceiro,
  calcularRescisao,
  diasDeAvisoPrevio,
  diasDeSaldoDeSalario,
  periodosDeFerias,
  somarMeses,
} from '../../src/core/tributos/rescisao';
import { contexto } from '../ajuda/contexto';

const leg = contexto.legislacao;
const tabelas = {
  inss: vigenciaEm(leg.inss, '2026-01-01').vigencia,
  irrf: vigenciaEm(leg.irrf, '2026-01-01').vigencia,
  fgts: vigenciaEm(leg.fgts, '2026-01-01').vigencia,
  clt: vigenciaEm(leg.clt, '2026-01-01').vigencia,
};
const clt = tabelas.clt;

describe('datas da rescisão', () => {
  it('somar meses mantém o dia ou usa o último do mês', () => {
    expect(somarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(somarMeses('2026-11-15', 3)).toBe('2027-02-15');
    expect(somarMeses('2024-02-29', 12)).toBe('2025-02-28');
  });

  it('anos completos contam no aniversário da admissão', () => {
    expect(anosCompletos('2024-05-15', '2025-05-14')).toBe(0);
    expect(anosCompletos('2024-05-15', '2025-05-15')).toBe(1);
    expect(anosCompletos('2024-05-15', '2026-05-15')).toBe(2);
  });

  it.each([
    ['2026-03-02', '2026-06-10', 30], // menos de um ano
    ['2024-05-15', '2025-05-14', 30],
    ['2024-05-15', '2026-05-14', 33], // 1 ano completo: +3
    ['2024-05-15', '2026-05-15', 36], // 2 anos: +6
    ['2000-01-01', '2026-06-01', 90], // limite de 90 dias
  ])('admissão %s, aviso dado em %s → %i dias de aviso', (adm, data, dias) => {
    expect(diasDeAvisoPrevio(adm, data, clt)).toBe(dias);
  });

  it.each([
    ['2026-03-02', '2026-06-10', 10],
    ['2026-01-05', '2026-04-30', 30], // mês inteiro trabalhado
    ['2026-01-05', '2026-02-28', 30], // fevereiro inteiro também é salário cheio
    ['2026-01-05', '2026-03-31', 30], // mês de 31 dias: no máximo 30
    ['2026-04-10', '2026-04-30', 21], // admitido no mesmo mês
  ])('admissão %s, último dia %s → %i dias de saldo de salário', (adm, ultimo, dias) => {
    expect(diasDeSaldoDeSalario(adm, ultimo, clt)).toBe(dias);
  });

  it('13º: mês com 15 dias ou mais de contrato conta 1/12', () => {
    // Março (30 dias), abril, maio, junho; julho só tem 10 dias.
    expect(avosDeDecimoTerceiro('2026-03-02', '2026-07-10', 2026, clt)).toBe(4);
    // Admitido em 17/03: março tem 15 dias.
    expect(avosDeDecimoTerceiro('2026-03-17', '2026-03-31', 2026, clt)).toBe(1);
    expect(avosDeDecimoTerceiro('2026-03-18', '2026-03-31', 2026, clt)).toBe(0);
    expect(avosDeDecimoTerceiro('2025-02-10', '2026-04-22', 2025, clt)).toBe(11);
  });

  it('férias: períodos vencidos e meses proporcionais', () => {
    expect(periodosDeFerias('2026-03-02', '2026-07-10', clt)).toEqual({ vencidos: 0, mesesProporcionais: 4 });
    // 02/07 a 16/07 = 15 dias: conta mais um mês.
    expect(periodosDeFerias('2026-03-02', '2026-07-16', clt)).toEqual({ vencidos: 0, mesesProporcionais: 5 });
    // Período 10/02/2025 a 09/02/2026 completo; depois, 2 meses e 13 dias.
    expect(periodosDeFerias('2025-02-10', '2026-04-22', clt)).toEqual({ vencidos: 1, mesesProporcionais: 2 });
    expect(periodosDeFerias('2025-02-10', '2026-02-09', clt)).toEqual({ vencidos: 1, mesesProporcionais: 0 });
  });
});

describe('sem justa causa, aviso indenizado (R$ 3.000, de 02/03 a 10/06/2026)', () => {
  // FGTS já devido: março proporcional (29 dias: 2.900 × 8% = 232) + abril e maio (240 cada).
  const c = calcularRescisao(
    { salario: r('3000.00'), admissao: '2026-03-02', ultimoDia: '2026-06-10', modalidade: 'sem_justa_causa', diasAvisoIndenizado: 30, fgtsDoContrato: r('712.00') },
    tabelas,
  );
  const valor = (id: string) => c.verbas.find((v) => v.id === id)?.valor;

  it('verbas', () => {
    expect(c.dataProjetada).toBe('2026-07-10');
    expect(valor('saldo_salario')).toBe(r('1000.00')); // 10 dias
    expect(valor('aviso_previo')).toBe(r('3000.00')); // 30 dias
    expect(valor('decimo_terceiro_proporcional_2026')).toBe(r('1000.00')); // 4/12
    expect(valor('ferias_proporcionais')).toBe(r('1000.00')); // 4/12
    expect(valor('terco_ferias_proporcionais')).toBe(r('333.33'));
    expect(valor('ferias_vencidas')).toBeUndefined();
    expect(c.bruto).toBe(r('6333.33'));
  });

  it('descontos só sobre saldo de salário e 13º, calculados à parte', () => {
    expect(c.inss).toBe(r('150.00')); // 7,5% de 1.000 + 7,5% de 1.000
    expect(c.irrf).toBe(0);
    expect(c.liquido).toBe(r('6183.33'));
  });

  it('FGTS do mês (sem férias indenizadas) e multa de 40%', () => {
    expect(c.fgtsRescisorio).toBe(r('400.00')); // 8% de 5.000
    expect(c.baseMulta).toBe(r('1112.00'));
    expect(c.multaFgts).toBe(r('444.80'));
    expect(c.custoTotal).toBe(r('7178.13'));
  });

  it('prazo de 10 dias e direitos do empregado', () => {
    expect(c.prazoPagamento).toBe('2026-06-20');
    expect(c.sacaFgts).toBe(true);
    expect(c.seguroDesemprego).toBe(true);
  });
});

describe('justa causa (mesmo contrato)', () => {
  const c = calcularRescisao(
    { salario: r('3000.00'), admissao: '2026-03-02', ultimoDia: '2026-06-10', modalidade: 'justa_causa', diasAvisoIndenizado: 30, fgtsDoContrato: r('712.00') },
    tabelas,
  );

  it('só saldo de salário (sem férias vencidas ainda), sem aviso, 13º, férias proporcionais ou multa', () => {
    expect(c.verbas.map((v) => v.id)).toEqual(['saldo_salario']);
    expect(c.dataProjetada).toBe('2026-06-10');
    expect(c.bruto).toBe(r('1000.00'));
    expect(c.liquido).toBe(r('925.00'));
    expect(c.fgtsRescisorio).toBe(r('80.00'));
    expect(c.multaFgts).toBe(0);
    expect(c.custoTotal).toBe(r('1080.00'));
    expect(c.sacaFgts).toBe(false);
    expect(c.seguroDesemprego).toBe(false);
  });

  it('mantém férias vencidas e 13º de anos anteriores', () => {
    const j = calcularRescisao(
      { salario: r('2400.00'), admissao: '2025-02-10', ultimoDia: '2026-03-20', modalidade: 'justa_causa', diasAvisoIndenizado: 0, fgtsDoContrato: 0 },
      tabelas,
    );
    expect(j.verbas.map((v) => v.id)).toEqual(['saldo_salario', 'decimo_terceiro_2025', 'ferias_vencidas', 'terco_ferias_vencidas']);
  });
});

describe('sem justa causa com mais de um ano (R$ 2.400, de 10/02/2025 a 20/03/2026)', () => {
  const c = calcularRescisao(
    { salario: r('2400.00'), admissao: '2025-02-10', ultimoDia: '2026-03-20', modalidade: 'sem_justa_causa', diasAvisoIndenizado: 33, fgtsDoContrato: r('2000.00') },
    tabelas,
  );
  const valor = (id: string) => c.verbas.find((v) => v.id === id)?.valor;

  it('aviso de 33 dias projeta o contrato até 22/04', () => {
    expect(c.dataProjetada).toBe('2026-04-22');
    expect(valor('aviso_previo')).toBe(r('2640.00'));
  });

  it('13º de 2025 ainda não pago e proporcional de 2026', () => {
    expect(valor('decimo_terceiro_2025')).toBe(r('2200.00')); // 11/12
    expect(valor('decimo_terceiro_proporcional_2026')).toBe(r('800.00')); // jan a abr: 4/12
  });

  it('férias vencidas e proporcionais, com 1/3', () => {
    expect(valor('ferias_vencidas')).toBe(r('2400.00'));
    expect(valor('terco_ferias_vencidas')).toBe(r('800.00'));
    expect(valor('ferias_proporcionais')).toBe(r('400.00')); // 2/12
    expect(valor('terco_ferias_proporcionais')).toBe(r('133.33'));
  });

  it('totais', () => {
    expect(valor('saldo_salario')).toBe(r('1600.00')); // 20 dias
    expect(c.bruto).toBe(r('10973.33'));
    // INSS: 1.600 → 120,00; 13º de 3.000 → 248,60. IRRF zero nas duas bases.
    expect(c.inss).toBe(r('368.60'));
    expect(c.irrf).toBe(0);
    expect(c.liquido).toBe(r('10604.73'));
    expect(c.fgtsRescisorio).toBe(r('579.20')); // 8% de 7.240
    expect(c.multaFgts).toBe(r('1031.68')); // 40% de 2.579,20
    expect(c.custoTotal).toBe(r('12584.21'));
  });
});

describe('aviso que passa da virada do ano', () => {
  it('13º proporcional dos dois anos', () => {
    const c = calcularRescisao(
      { salario: r('3000.00'), admissao: '2026-03-02', ultimoDia: '2026-12-20', modalidade: 'sem_justa_causa', diasAvisoIndenizado: 30, fgtsDoContrato: 0 },
      tabelas,
    );
    expect(c.dataProjetada).toBe('2027-01-19');
    const ref = (id: string) => c.verbas.find((v) => v.id === id)?.referencia;
    expect(ref('decimo_terceiro_proporcional_2026')).toBe('10/12');
    expect(ref('decimo_terceiro_proporcional_2027')).toBe('1/12');
  });

  it('rejeita desligamento antes da admissão', () => {
    expect(() =>
      calcularRescisao(
        { salario: r('3000.00'), admissao: '2026-03-02', ultimoDia: '2026-03-01', modalidade: 'sem_justa_causa', diasAvisoIndenizado: 30, fgtsDoContrato: 0 },
        tabelas,
      ),
    ).toThrow();
  });
});

describe('pedido de demissão (R$ 3.000, de 02/03 a 10/06/2026, aviso cumprido)', () => {
  const c = calcularRescisao(
    { salario: r('3000.00'), admissao: '2026-03-02', ultimoDia: '2026-06-10', modalidade: 'pedido_de_demissao', diasAvisoIndenizado: 30, fgtsDoContrato: r('712.00') },
    tabelas,
  );
  const valor = (id: string) => c.verbas.find((v) => v.id === id)?.valor;

  it('sem aviso indenizado nem projeção, sem multa e sem saque', () => {
    expect(c.dataProjetada).toBe('2026-06-10');
    expect(c.verbas.map((v) => v.id)).toEqual(['saldo_salario', 'decimo_terceiro_proporcional_2026', 'ferias_proporcionais', 'terco_ferias_proporcionais']);
    expect(valor('decimo_terceiro_proporcional_2026')).toBe(r('750.00')); // junho com 10 dias não conta: 3/12
    expect(valor('ferias_proporcionais')).toBe(r('750.00'));
    expect(c.bruto).toBe(r('2750.00'));
    expect(c.inss).toBe(r('131.25')); // 75,00 + 56,25
    expect(c.fgtsRescisorio).toBe(r('140.00'));
    expect(c.multaFgts).toBe(0);
    expect(c.custoTotal).toBe(r('2890.00'));
    expect(c.sacaFgts).toBe(false);
    expect(c.seguroDesemprego).toBe(false);
  });
});

describe('acordo entre as partes (mesmo contrato)', () => {
  const c = calcularRescisao(
    { salario: r('3000.00'), admissao: '2026-03-02', ultimoDia: '2026-06-10', modalidade: 'acordo_entre_as_partes', diasAvisoIndenizado: 30, fgtsDoContrato: r('712.00') },
    tabelas,
  );
  const valor = (id: string) => c.verbas.find((v) => v.id === id)?.valor;

  it('metade do aviso, projetando 15 dias', () => {
    expect(valor('aviso_previo')).toBe(r('1500.00'));
    expect(c.verbas.find((v) => v.id === 'aviso_previo')?.referencia).toBe('30 dias × 1/2');
    expect(c.dataProjetada).toBe('2026-06-25');
    expect(valor('decimo_terceiro_proporcional_2026')).toBe(r('1000.00')); // junho até 25: 4/12
    expect(valor('ferias_proporcionais')).toBe(r('1000.00'));
    expect(c.bruto).toBe(r('4833.33'));
  });

  it('multa de 20%, saque de 80% e sem seguro-desemprego', () => {
    expect(c.inss).toBe(r('150.00'));
    expect(c.fgtsRescisorio).toBe(r('280.00')); // 8% de 3.500
    expect(c.multaFgts).toBe(r('198.40')); // 20% de 992
    expect(c.custoTotal).toBe(r('5311.73'));
    expect(c.percentualSaqueFgts).toBe('80');
    expect(c.sacaFgts).toBe(true);
    expect(c.seguroDesemprego).toBe(false);
  });
});

describe('contrato de experiência', () => {
  it('termina no prazo (45 dias): sem aviso e sem multa, com saque', () => {
    const c = calcularRescisao(
      { salario: r('3000.00'), admissao: '2026-03-02', ultimoDia: '2026-04-15', modalidade: 'termino_contrato_prazo_determinado', diasAvisoIndenizado: 0, fgtsDoContrato: r('232.00') },
      tabelas,
    );
    const valor = (id: string) => c.verbas.find((v) => v.id === id)?.valor;
    expect(valor('saldo_salario')).toBe(r('1500.00'));
    expect(valor('decimo_terceiro_proporcional_2026')).toBe(r('500.00')); // 2/12
    expect(valor('ferias_proporcionais')).toBe(r('250.00')); // 1/12: 02/04 a 15/04 são 14 dias
    expect(c.bruto).toBe(r('2333.33'));
    expect(c.inss).toBe(r('150.00'));
    expect(c.fgtsRescisorio).toBe(r('160.00'));
    expect(c.multaFgts).toBe(0);
    expect(c.sacaFgts).toBe(true);
    expect(c.seguroDesemprego).toBe(false);
  });

  it('encerrada antes do fim (contrato até 30/05): metade dos 45 dias que faltavam, sem encargos', () => {
    const c = calcularRescisao(
      {
        salario: r('3000.00'),
        admissao: '2026-03-02',
        ultimoDia: '2026-04-15',
        modalidade: 'rescisao_antecipada_experiencia',
        diasAvisoIndenizado: 30,
        fgtsDoContrato: r('232.00'),
        diasRestantesContrato: 45,
      },
      tabelas,
    );
    const ind = c.verbas.find((v) => v.id === 'indenizacao_art_479');
    expect(ind?.valor).toBe(r('2250.00'));
    expect(ind?.grupo).toBe('indenizacao');
    expect(c.verbas.some((v) => v.id === 'aviso_previo')).toBe(false);
    expect(c.dataProjetada).toBe('2026-04-15');
    expect(c.bruto).toBe(r('4583.33'));
    expect(c.inss).toBe(r('150.00'));
    expect(c.fgtsRescisorio).toBe(r('160.00'));
    expect(c.multaFgts).toBe(r('156.80')); // 40% de 392
    expect(c.custoTotal).toBe(r('4900.13'));
    expect(c.seguroDesemprego).toBe(true);
  });
});

describe('13º já adiantado (R$ 3.600, de 02/03 a 10/12/2026)', () => {
  it('sem justa causa: abate a 1ª parcela; INSS sobre o 13º inteiro, FGTS só sobre o resto', () => {
    const c = calcularRescisao(
      {
        salario: r('3600.00'),
        admissao: '2026-03-02',
        ultimoDia: '2026-12-10',
        modalidade: 'sem_justa_causa',
        diasAvisoIndenizado: 30,
        fgtsDoContrato: 0,
        decimoTerceiroPago: { 2026: r('1500.00') },
      },
      tabelas,
    );
    const valor = (id: string) => c.verbas.find((v) => v.id === id)?.valor;
    expect(valor('decimo_terceiro_proporcional_2026')).toBe(r('3000.00')); // 10/12
    expect(valor('adiantamento_decimo_terceiro_2026')).toBe(r('-1500.00'));
    expect(valor('decimo_terceiro_proporcional_2027')).toBeUndefined(); // janeiro com 9 dias
    expect(c.bruto).toBe(r('10300.00')); // 1.200 + 3.600 + 3.000 − 1.500 + 3.000 + 1.000
    expect(c.inss).toBe(r('338.60')); // 90,00 + 248,60
    expect(c.fgtsRescisorio).toBe(r('504.00')); // 8% de 6.300
  });

  it('justa causa: o adiantamento deixa de ser devido e é compensado até zerar o líquido', () => {
    const c = calcularRescisao(
      {
        salario: r('3600.00'),
        admissao: '2026-03-02',
        ultimoDia: '2026-12-10',
        modalidade: 'justa_causa',
        diasAvisoIndenizado: 0,
        fgtsDoContrato: 0,
        decimoTerceiroPago: { 2026: r('1500.00') },
      },
      tabelas,
    );
    expect(c.verbas.map((v) => v.id)).toEqual(['saldo_salario', 'compensacao_decimo_terceiro']);
    expect(c.verbas[1]?.valor).toBe(r('-1110.00')); // 1.200 − 90 de INSS
    expect(c.inss).toBe(r('90.00'));
    expect(c.liquido).toBe(0);
    expect(c.fgtsRescisorio).toBe(r('96.00'));
  });

  it('13º do ano anterior já pago não aparece', () => {
    const c = calcularRescisao(
      { salario: r('2400.00'), admissao: '2025-02-10', ultimoDia: '2026-03-20', modalidade: 'justa_causa', diasAvisoIndenizado: 0, fgtsDoContrato: 0, decimoTerceiroPago: { 2025: r('2200.00') } },
      tabelas,
    );
    expect(c.verbas.map((v) => v.id)).toEqual(['saldo_salario', 'ferias_vencidas', 'terco_ferias_vencidas']);
  });
});

describe('férias vencidas com faltas, dias já gozados e dobra', () => {
  // Admitido em 04/03/2024. Período 0 (até 03/03/2025) venceu o prazo de concessão em 03/03/2026:
  // tirou 20 dias, os 10 restantes saem em dobro. Período 1 teve 10 faltas: 24 dias simples.
  const c = calcularRescisao(
    {
      salario: r('3000.00'),
      admissao: '2024-03-04',
      ultimoDia: '2026-04-10',
      modalidade: 'sem_justa_causa',
      diasAvisoIndenizado: 36,
      fgtsDoContrato: 0,
      feriasUsadas: [20, 0],
      faltasPorPeriodo: [0, 10],
    },
    tabelas,
  );
  const verba = (id: string) => c.verbas.find((v) => v.id === id);

  it('simples e em dobro separadas', () => {
    expect(verba('ferias_vencidas')?.valor).toBe(r('2400.00'));
    expect(verba('ferias_vencidas')?.referencia).toBe('24 dias');
    expect(verba('terco_ferias_vencidas')?.valor).toBe(r('800.00'));
    expect(verba('ferias_vencidas_em_dobro')?.valor).toBe(r('2000.00'));
    expect(verba('terco_ferias_vencidas_em_dobro')?.valor).toBe(r('666.67'));
  });

  it('proporcionais pelo direito do período em curso', () => {
    expect(c.dataProjetada).toBe('2026-05-16');
    expect(verba('ferias_proporcionais')?.valor).toBe(r('500.00')); // 2/12
    expect(verba('terco_ferias_proporcionais')?.valor).toBe(r('166.67'));
  });
});
