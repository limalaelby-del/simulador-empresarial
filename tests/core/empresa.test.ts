import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import {
  abrirEmpresa,
  alterarProLabore,
  contasEmAberto,
  custoMensalFixo,
  despesasFixasDaCidade,
  mesesDeFolego,
  capacidadeDiaria,
  custoMensalDaEquipe,
  desligarFuncionario,
  processarPeriodo,
  simularDesligamento,
  publicarVaga,
  recusarProposta,
  responderProposta,
  validarDadosEmpresa,
} from '../../src/core/empresa/empresa';
import type { Oportunidade } from '../../src/core/clientes/tipos';
import type { EstadoEmpresa } from '../../src/core/empresa/tipos';
import type { Funcionario } from '../../src/core/rh/tipos';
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

describe('clientes, faturamento e Simples Nacional', () => {
  /** Site de 100 h por R$ 15.000, 50% na assinatura, cliente pontual. */
  const site: Oportunidade = {
    id: 1,
    cliente: 'Padaria Trigo Dourado',
    tipo: 'site',
    nome: 'Site institucional',
    horas: 100,
    prazoDias: 30,
    valorSugerido: r('15000.00'),
    valorMaximo: r('16000.00'),
    condicao: 'metade_assinatura',
    pontualidade: 100,
    chegouEm: '2026-01-05',
    validaAte: '2026-01-15',
  };

  function comSiteAceito(): EstadoEmpresa {
    const { empresa } = processarPeriodo(abrir(), '2026-01-01', '2026-01-05', contexto);
    const comProposta = { ...empresa, comercial: { ...empresa.comercial, oportunidades: [site], proximoId: 2 } };
    const r1 = responderProposta(comProposta, 1, r('15000.00'), '2026-01-05', contexto, 1);
    expect(r1.resultado.aceita).toBe(true);
    return r1.empresa;
  }

  it('do contrato ao caixa: notas, DAS do Anexo V e recebimentos', () => {
    const { empresa, eventos } = processarPeriodo(comSiteAceito(), '2026-01-05', '2026-03-31', contexto, 7);

    // 100 h ÷ 5 h por dia = 20 dias de expediente a partir de 06/01: pronto em 02/02.
    expect(empresa.comercial.projetos[0]).toMatchObject({ entregueEm: '2026-02-02', atrasado: false });
    expect(empresa.comercial.reputacao).toBe(54);
    expect(eventos.filter((e) => e.tipo === 'entrega')).toHaveLength(1);

    // Receita de janeiro: entrada de R$ 7.500. 1º mês: RBT12 = 90.000, Fator R 21,6% → Anexo V, 15,5%.
    expect(empresa.fiscal[0]).toMatchObject({ competencia: '2026-01', receita: r('7500.00'), rbt12: r('90000.00'), anexo: 'V', das: r('1162.50') });
    // Fevereiro: média de janeiro × 12 = 90.000, mesma alíquota.
    expect(empresa.fiscal[1]).toMatchObject({ competencia: '2026-02', receita: r('7500.00'), metodo: 'media_dos_meses_anteriores', das: r('1162.50') });

    const das = empresa.contas.filter((c) => c.id.endsWith(':das'));
    expect(das.map((c) => [c.id, c.valor, c.vencimento, c.pagaEm])).toEqual([
      ['2026-01:das', r('1162.50'), '2026-02-20', '2026-02-20'],
      ['2026-02:das', r('1162.50'), '2026-03-20', '2026-03-20'],
    ]);

    const receitas = empresa.extrato.filter((l) => l.categoria === 'receita');
    expect(receitas.map((l) => [l.data, l.valor])).toEqual([
      ['2026-01-12', r('7500.00')], // vence 10/01 (sábado): entra na segunda
      ['2026-03-04', r('7500.00')], // entrega em 02/02 + 30 dias
    ]);
    expect(empresa.extrato.reduce((s, l) => s + l.valor, 0)).toBe(empresa.saldo);
    expect(progressoDoObjetivo(objetivo('primeiro_milhao'), empresa).atual).toBe(r('15000.00'));
  });

  it('mês sem nota fiscal não gera DAS', () => {
    const { empresa } = processarPeriodo(abrir(), '2026-01-01', '2026-03-01', contexto);
    expect(empresa.fiscal.map((a) => a.das)).toEqual([0, 0]);
    expect(empresa.contas.some((c) => c.id.endsWith(':das'))).toBe(false);
  });

  it('o pró-labore guarda o bruto, que entra no Fator R', () => {
    const e = alterarProLabore(comSiteAceito(), r('4200.00'), '2026-01-05', contexto);
    const { empresa } = processarPeriodo(e, '2026-01-05', '2026-02-01', contexto);
    // 4.200 ÷ 7.500 = 56% ≥ 28% → Anexo III, 6% sobre 7.500.
    expect(empresa.fiscal[0]).toMatchObject({ folha: r('4200.00'), anexo: 'III', das: r('450.00') });
  });

  it('clientes chegam sozinhos, de forma determinística pela seed', () => {
    const a = processarPeriodo(abrir(), '2026-01-01', '2026-03-31', contexto, 11);
    const b = processarPeriodo(abrir(), '2026-01-01', '2026-03-31', contexto, 11);
    expect(a).toEqual(b);
    const chegadas = a.eventos.filter((e) => e.tipo === 'oportunidade');
    expect(chegadas.length).toBeGreaterThanOrEqual(5);
    expect(chegadas[0]!.data).toBe('2026-01-05'); // abertura em 01/01 + 2 dias cai no sábado
    const c = processarPeriodo(abrir(), '2026-01-01', '2026-03-31', contexto, 12);
    expect(c.eventos).not.toEqual(a.eventos);
  });

  it('recusar a proposta não muda o caixa', () => {
    const { empresa } = processarPeriodo(abrir(), '2026-01-01', '2026-01-05', contexto);
    const id = empresa.comercial.oportunidades[0]!.id;
    const recusada = recusarProposta(empresa, id);
    expect(recusada.comercial.oportunidades).toEqual([]);
    expect(recusada.saldo).toBe(empresa.saldo);
  });
});

describe('equipe e folha', () => {
  /** Pleno de R$ 6.500 admitido em 16/01 (sexta), com técnica e comportamento conhecidos. */
  const ana: Funcionario = {
    id: 99,
    nome: 'Ana Silva',
    nivel: 'pleno',
    cargo: 'Desenvolvedor(a) de software pleno',
    salario: r('6500.00'),
    admissao: '2026-01-16',
    estacao: 0,
    visual: 1,
    tecnica: 60,
    comportamento: 50,
    diasTrabalhados: 0,
    experiencia: null,
    ferias: [],
    ocorrencias: [],
    minutosExtras: 0,
    propostaExterna: null,
    // Ganha abaixo do valor de mercado (R$ 6.700): sem isso, pode receber proposta de fora no meio do teste.
    semPropostaAte: '2099-12-31',
    semAcordoAte: null,
  };
  const comAna = (): EstadoEmpresa => {
    const e = abrir();
    return { ...e, rh: { ...e.rh, funcionarios: [ana] } };
  };

  it('publicar vaga cobra o anúncio', () => {
    const { empresa, vaga } = publicarVaga(abrir(), { nivel: 'pleno', salario: r('6500.00'), quantidade: 1 }, '2026-01-05', contexto);
    expect(vaga.situacao).toBe('aberta');
    expect(empresa.extrato.at(-1)).toMatchObject({ valor: -r('300.00'), categoria: 'recrutamento' });
  });

  it('janeiro proporcional: salário, FGTS e DARF juntos com o pró-labore', () => {
    const { empresa } = processarPeriodo(comAna(), '2026-01-01', '2026-02-01', contexto);
    const folha = empresa.rh.folhas[0]!;
    // 16 a 30 de janeiro: 15 dias de 30 → R$ 3.250,00
    expect(folha.itens[0]).toMatchObject({ dias: 15, bruto: r('3250.00'), fgts: r('260.00') });
    const item = folha.itens[0]!;
    expect(item.liquido).toBe(item.bruto - item.inss - item.irrf);

    const contas = Object.fromEntries(empresa.contas.filter((c) => c.competencia === '2026-01').map((c) => [c.id.split(':')[1], c]));
    expect(contas.salarios).toMatchObject({ valor: item.liquido, vencimento: '2026-02-06', categoria: 'salarios' }); // 5º dia útil
    expect(contas.fgts).toMatchObject({ valor: r('260.00'), vencimento: '2026-02-20', categoria: 'encargos' });
    expect(contas.darf_pro_labore!.valor).toBe(r('178.31') + item.inss + item.irrf);
    expect(contas.darf_pro_labore!.descricao).toMatch(/pró-labore e salários/);
    // Fator R de janeiro: pró-labore + salário + FGTS.
    expect(empresa.fiscal[0]!.folha).toBe(r('1621.00') + r('3250.00') + r('260.00'));
  });

  it('fevereiro cheio e pagamento no 5º dia útil de março', () => {
    const { empresa } = processarPeriodo(comAna(), '2026-01-01', '2026-03-31', contexto);
    const fev = empresa.rh.folhas[1]!.itens[0]!;
    expect(fev).toMatchObject({ dias: 30, bruto: r('6500.00'), inss: r('711.51'), fgts: r('520.00') });
    const pago = empresa.extrato.find((l) => l.descricao.startsWith('Salários 02/2026'));
    expect(pago).toMatchObject({ data: '2026-03-06', valor: -fev.liquido });
    expect(empresa.extrato.reduce((s, l) => s + l.valor, 0)).toBe(empresa.saldo);
  });

  it('o funcionário começa no dia seguinte, com adaptação, e acelera os projetos', () => {
    const { empresa } = processarPeriodo(comAna(), '2026-01-01', '2026-01-17', contexto);
    expect(empresa.rh.funcionarios[0]!.diasTrabalhados).toBe(0); // 16/01 foi o dia da admissão
    const { empresa: depois } = processarPeriodo(empresa, '2026-01-17', '2026-02-10', contexto);
    expect(depois.rh.funcionarios[0]!.diasTrabalhados).toBe(16); // 19/01 a 09/02
    expect(capacidadeDiaria(depois, contexto)).toBe(300 + 315);
  });

  it('custo mensal da equipe em dinheiro: salário + FGTS', () => {
    expect(custoMensalDaEquipe(comAna(), '2026-01-20', contexto)).toBe(r('7020.00'));
  });

  it('objetivo "Equipe de 10" conta os funcionários', () => {
    expect(progressoDoObjetivo(objetivo('equipe_de_dez'), comAna()).texto).toBe('1 de 10 funcionários');
  });
  describe('desligamento', () => {
    // Até 10/03: folhas de janeiro (FGTS 260) e fevereiro (520) fechadas.
    const ate10deMarco = () => processarPeriodo(comAna(), '2026-01-01', '2026-03-10', contexto).empresa;

    it('simulação compara as modalidades; justa causa não é permitida sem falta grave', () => {
      const sim = simularDesligamento(ate10deMarco(), 99, '2026-03-10', contexto);
      expect(sim.diasDeAviso).toBe(30);
      expect(sim.indenizado.custoTotal).toBeGreaterThan(sim.trabalhado.calculo.custoTotal);
      expect(sim.trabalhado).toMatchObject({ ultimoDia: '2026-04-09', diasTrabalhados: 30, diasIndenizados: 0 });
      expect(sim.justaCausaPermitida).toBe(false);
      expect(sim.justaCausa.custoTotal).toBeLessThan(sim.indenizado.custoTotal);
      expect(() => desligarFuncionario(ate10deMarco(), 99, 'justa_causa', 'indenizado', '2026-03-10', contexto)).toThrow(/falta grave/);
    });

    it('aviso indenizado: sai na hora, rescisão paga em 10 dias e retenções no DARF do mês', () => {
      const { empresa, resultado } = desligarFuncionario(ate10deMarco(), 99, 'sem_justa_causa', 'indenizado', '2026-03-10', contexto);
      expect(resultado.tipo).toBe('desligado');
      expect(empresa.rh.funcionarios).toEqual([]);
      const d = empresa.rh.desligamentos[0]!;
      const valor = (id: string) => d.calculo.verbas.find((v) => v.id === id)?.valor;
      // Saldo de 10 dias, aviso de 30, projeção até 09/04: 13º 3/12 e férias 3/12 (16/03 a 09/04 = 25 dias).
      expect(valor('saldo_salario')).toBe(r('2166.67'));
      expect(valor('aviso_previo')).toBe(r('6500.00'));
      expect(valor('decimo_terceiro_proporcional_2026')).toBe(r('1625.00'));
      expect(valor('ferias_proporcionais')).toBe(r('1625.00'));
      expect(valor('terco_ferias_proporcionais')).toBe(r('541.67'));
      expect(d.calculo.bruto).toBe(r('12458.34'));
      // FGTS: 8% de 10.291,67 = 823,33; multa: 40% de (780 + 823,33) = 641,33.
      expect(d.calculo.fgtsRescisorio).toBe(r('823.33'));
      expect(d.calculo.multaFgts).toBe(r('641.33'));

      const contas = Object.fromEntries(empresa.contas.filter((c) => c.id.startsWith('rescisao:99')).map((c) => [c.id, c]));
      expect(contas['rescisao:99:verbas']).toMatchObject({ valor: d.calculo.liquido, vencimento: '2026-03-20', categoria: 'salarios' });
      expect(contas['rescisao:99:fgts']).toMatchObject({ valor: r('1464.66'), vencimento: '2026-03-20', categoria: 'encargos' });

      const { empresa: abril } = processarPeriodo(empresa, '2026-03-10', '2026-04-01', contexto);
      expect(abril.extrato.find((l) => l.descricao === 'Rescisão de Ana Silva (líquido)')).toMatchObject({ data: '2026-03-20', valor: -d.calculo.liquido });
      // Março não tem mais folha de salários; o DARF leva o INSS e o IRRF da rescisão.
      expect(abril.contas.some((c) => c.id === '2026-03:salarios')).toBe(false);
      const darf = abril.contas.find((c) => c.id === '2026-03:darf_pro_labore')!;
      expect(darf.valor).toBe(r('178.31') + d.calculo.inss + d.calculo.irrf);
      // Fator R de março: pró-labore + saldo de salário + 13º + FGTS do mês (sem indenizações e multa).
      expect(abril.fiscal.at(-1)!.folha).toBe(r('1621.00') + r('2166.67') + r('1625.00') + r('823.33'));
      expect(abril.extrato.reduce((s, l) => s + l.valor, 0)).toBe(abril.saldo);
    });

    it('aviso trabalhado: trabalha 30 dias com produção menor e sai no dia seguinte ao último', () => {
      const { empresa, resultado } = desligarFuncionario(ate10deMarco(), 99, 'sem_justa_causa', 'trabalhado', '2026-03-10', contexto);
      expect(resultado).toEqual({ tipo: 'cumprindo_aviso', ultimoDia: '2026-04-09' });
      expect(empresa.rh.funcionarios[0]!.aviso).toEqual({ comunicadoEm: '2026-03-10', ultimoDia: '2026-04-09', diasIndenizados: 0, modalidade: 'sem_justa_causa' });
      expect(capacidadeDiaria(empresa, contexto)).toBe(300 + Math.round(315 * 0.76));
      expect(() => desligarFuncionario(empresa, 99, 'sem_justa_causa', 'indenizado', '2026-03-11', contexto)).toThrow(/aviso/);

      const { empresa: dia9, eventos: antes } = processarPeriodo(empresa, '2026-03-10', '2026-04-09', contexto);
      expect(dia9.rh.funcionarios).toHaveLength(1);
      expect(antes.some((e) => e.tipo === 'desligamento')).toBe(false);
      // Março entrou inteiro na folha.
      expect(dia9.rh.folhas.at(-1)!.itens[0]).toMatchObject({ dias: 30, fgts: r('520.00') });

      const { empresa: dia10, eventos } = processarPeriodo(dia9, '2026-04-09', '2026-04-10', contexto);
      expect(dia10.rh.funcionarios).toEqual([]);
      expect(eventos.find((e) => e.tipo === 'desligamento')).toBeDefined();
      const d = dia10.rh.desligamentos[0]!;
      expect(d.aviso).toBe('trabalhado');
      expect(d.funcionario.aviso).toBeUndefined();
      expect(d.calculo.verbas.map((v) => v.id)).toEqual([
        'saldo_salario',
        'decimo_terceiro_proporcional_2026',
        'ferias_proporcionais',
        'terco_ferias_proporcionais',
      ]);
      expect(d.calculo.verbas[0]!.valor).toBe(r('1950.00')); // 9 dias de abril
      // Multa sobre jan + fev + mar (1.300) + FGTS da rescisão.
      expect(d.calculo.baseMulta).toBe(r('1300.00') + d.calculo.fgtsRescisorio);
      expect(dia10.contas.find((c) => c.id === 'rescisao:99:verbas')!.vencimento).toBe('2026-04-17'); // 19/04 é domingo: antecipa
    });
  });
});
