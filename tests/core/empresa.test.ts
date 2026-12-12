import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import {
  abrirEmpresa,
  alterarProLabore,
  contasEmAberto,
  custoMensalFixo,
  despesasFixasDaCidade,
  mesesDeFolego,
  processarPeriodo,
  validarDadosEmpresa,
} from '../../src/core/empresa/empresa';
import { progressoDoObjetivo } from '../../src/core/empresa/objetivos';
import { contexto, dadosDeExemplo } from '../ajuda/contexto';

const abrir = (parcial = {}) => abrirEmpresa(dadosDeExemplo(parcial), '2026-01-01', contexto);
const objetivo = (id: string) => contexto.economia.inicial.objetivos.find((o) => o.id === id)!;

describe('criação da empresa', () => {
  it('aceita os dados de exemplo', () => {
    expect(validarDadosEmpresa(dadosDeExemplo(), '2026-01-01', contexto)).toEqual({});
  });

  it('aponta cada campo inválido', () => {
    const erros = validarDadosEmpresa(
      dadosDeExemplo({
        razaoSocial: ' ',
        nomeFantasia: '',
        naturezaJuridica: 'mei',
        cidade: 'atlantida',
        logotipo: { simbolo: 'x', cor: 'verde' },
        capitalInicial: 123,
        objetivo: '?',
        proLabore: r('1620.99'),
      }),
      '2026-01-01',
      contexto,
    );
    expect(Object.keys(erros).sort()).toEqual(
      ['capitalInicial', 'cidade', 'logotipo', 'naturezaJuridica', 'nomeFantasia', 'objetivo', 'proLabore', 'razaoSocial'].sort(),
    );
  });

  it('abertura: deposita o capital e paga os custos de abertura', () => {
    const e = abrir();
    expect(e.extrato.map((l) => l.valor)).toEqual([r('100000.00'), -r('1800.00')]);
    expect(e.saldo).toBe(r('98200.00'));
    expect(e.extrato[1]!.saldoApos).toBe(e.saldo);
  });

  it('gera as contas de janeiro com vencimentos ajustados ao calendário', () => {
    const contas = Object.fromEntries(abrir().contas.map((c) => [c.id.split(':')[1], c]));
    expect(contas.aluguel!.valor).toBe(r('5600.00')); // R$ 70/m² × 80 m² em São Paulo
    expect(contas.aluguel!.vencimento).toBe('2026-02-10');
    expect(contas.condominio_iptu!.valor).toBe(r('1760.00'));
    expect(contas.internet!.vencimento).toBe('2026-02-18'); // dia 15 é domingo e 16-17 é Carnaval
    expect(contas.pro_labore!.valor).toBe(r('1442.69')); // líquido
    expect(contas.pro_labore!.vencimento).toBe('2026-01-30'); // último dia bancário (31 é sábado)
    expect(contas.darf_pro_labore!.valor).toBe(r('178.31'));
    expect(contas.darf_pro_labore!.vencimento).toBe('2026-02-20');
  });

  it('custo fixo mensal em São Paulo e fôlego do capital', () => {
    const custo = custoMensalFixo('sao_paulo', r('1621.00'), contexto);
    expect(custo).toBe(r('10560.90'));
    expect(mesesDeFolego(r('98200.00'), custo)).toBe(9);
    expect(despesasFixasDaCidade('goiania', contexto).find((d) => d.id === 'aluguel')!.valor).toBe(r('2800.00'));
  });
});

describe('mês a mês', () => {
  it('janeiro: só o pró-labore sai, no dia 30', () => {
    const { empresa, eventos } = processarPeriodo(abrir(), '2026-01-01', '2026-01-31', contexto);
    expect(eventos.filter((e) => e.tipo === 'pagamento').map((e) => e.data)).toEqual(['2026-01-30']);
    expect(empresa.saldo).toBe(r('96757.31'));
  });

  it('fevereiro: fecha janeiro, gera as contas e paga tudo nas datas certas', () => {
    const { empresa, eventos } = processarPeriodo(abrir(), '2026-01-01', '2026-02-28', contexto);
    const fechamento = empresa.fechamentos[0]!;
    expect(fechamento).toEqual({
      competencia: '2026-01',
      saldoInicial: 0,
      entradas: r('100000.00'),
      saidas: r('3242.69'),
      saldoFinal: r('96757.31'),
    });
    const datas = eventos.filter((e) => e.tipo === 'pagamento').map((e) => e.data);
    expect(datas).toEqual([
      '2026-01-30',
      '2026-02-10',
      '2026-02-10',
      '2026-02-10',
      '2026-02-18',
      '2026-02-18',
      '2026-02-20',
      '2026-02-27',
    ]);
    expect(empresa.saldo).toBe(r('86196.41')); // 96.757,31 − 10.560,90
    expect(contasEmAberto(empresa).every((c) => c.competencia === '2026-02')).toBe(true);
  });

  it('é determinístico: o mesmo período dá o mesmo resultado', () => {
    const a = processarPeriodo(abrir(), '2026-01-01', '2026-12-31', contexto);
    const b = processarPeriodo(abrir(), '2026-01-01', '2026-12-31', contexto);
    expect(a).toEqual(b);
    expect(a.empresa.fechamentos).toHaveLength(11);
  });

  it('o saldo do extrato sempre bate com a soma dos lançamentos', () => {
    const { empresa } = processarPeriodo(abrir(), '2026-01-01', '2027-03-31', contexto);
    expect(empresa.extrato.reduce((s, l) => s + l.valor, 0)).toBe(empresa.saldo);
    for (let i = 1; i < empresa.extrato.length; i++) {
      const l = empresa.extrato[i]!;
      expect(l.saldoApos).toBe(empresa.extrato[i - 1]!.saldoApos + l.valor);
    }
  });

  it('com pouco capital, a conta entra no vermelho e avisa uma vez', () => {
    const { empresa, eventos } = processarPeriodo(abrir({ capitalInicial: r('50000.00') }), '2026-01-01', '2026-08-31', contexto);
    const negativos = eventos.filter((e) => e.tipo === 'saldo_negativo');
    expect(negativos).toHaveLength(1);
    expect(empresa.saldo).toBeLessThan(0);
  });
});

describe('pró-labore', () => {
  it('não aceita menos que um salário mínimo', () => {
    expect(() => alterarProLabore(abrir(), r('1000.00'), '2026-01-10', contexto)).toThrow(RangeError);
  });

  it('antes do pagamento, a mudança vale para o mês atual', () => {
    const e = alterarProLabore(abrir(), r('6000.00'), '2026-01-10', contexto);
    const jan = Object.fromEntries(e.contas.filter((c) => c.competencia === '2026-01').map((c) => [c.id.split(':')[1], c]));
    expect(jan.pro_labore!.valor).toBe(r('4959.98'));
    expect(jan.darf_pro_labore!.valor).toBe(r('1040.02')); // INSS 660,00 + IRRF 380,02
    expect(e.contas.filter((c) => c.id === '2026-01:pro_labore')).toHaveLength(1);
  });

  it('depois do pagamento, vale a partir do mês seguinte', () => {
    const { empresa } = processarPeriodo(abrir(), '2026-01-01', '2026-01-31', contexto);
    const alterada = alterarProLabore(empresa, r('6000.00'), '2026-01-31', contexto);
    expect(alterada.contas.find((c) => c.id === '2026-01:pro_labore')!.valor).toBe(r('1442.69'));
    const { empresa: fev } = processarPeriodo(alterada, '2026-01-31', '2026-02-01', contexto);
    expect(fev.contas.find((c) => c.id === '2026-02:pro_labore')!.valor).toBe(r('4959.98'));
  });
});

describe('objetivos', () => {
  it('meses no azul contam os fechamentos com saldo positivo', () => {
    const { empresa } = processarPeriodo(abrir(), '2026-01-01', '2026-04-01', contexto);
    const p = progressoDoObjetivo(objetivo('primeiro_ano_no_azul'), empresa);
    expect(p.atual).toBe(3);
    expect(p.concluido).toBe(false);
  });

  it('um mês no vermelho zera a sequência', () => {
    const { empresa } = processarPeriodo(abrir({ capitalInicial: r('50000.00') }), '2026-01-01', '2026-08-01', contexto);
    expect(progressoDoObjetivo(objetivo('primeiro_ano_no_azul'), empresa).atual).toBe(0);
  });

  it('faturamento e equipe começam em zero', () => {
    const e = abrir();
    expect(progressoDoObjetivo(objetivo('primeiro_milhao'), e).atual).toBe(0);
    expect(progressoDoObjetivo(objetivo('equipe_de_dez'), e).texto).toBe('0 de 10 funcionários');
  });
});
