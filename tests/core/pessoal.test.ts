import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import {
  abrirEmpresa,
  aceitarPedidoDeDemissao,
  cancelarFerias,
  cobrirProposta,
  definirHorasExtrasDaEquipe,
  desligarFuncionario,
  processarPeriodo,
  programarFerias,
  proporAcordo,
  simularDesligamento,
  simularFerias,
  tratarOcorrencia,
} from '../../src/core/empresa/empresa';
import { custoMensalDeHorasExtras, diasDeExpedienteNoMes } from '../../src/core/empresa/folhaEmpresa';
import type { ContextoEmpresa, EstadoEmpresa } from '../../src/core/empresa/tipos';
import { presencaNoDia, sortearOcorrencias, valorDeMercado } from '../../src/core/rh/equipe';
import { contratoDeExperiencia } from '../../src/core/rh/recrutamento';
import type { ConfigPessoal, Funcionario, Ocorrencia } from '../../src/core/rh/tipos';
import { vigenciaEm } from '../../src/core/legislacao/tabelas';
import { diasDoMesParaRepouso } from '../../src/core/tributos/remuneracao';
import { contexto, dadosDeExemplo } from '../ajuda/contexto';

const pessoal = contexto.economia.recrutamento.pessoal;
const clt = vigenciaEm(contexto.legislacao.clt, '2026-01-01').vigencia;

/** Contexto com outras regras de equilíbrio (as legais continuam as mesmas). */
function ctxCom(mudancas: Partial<ConfigPessoal>): ContextoEmpresa {
  const recrutamento = { ...contexto.economia.recrutamento, pessoal: { ...pessoal, ...mudancas } };
  return { ...contexto, economia: { ...contexto.economia, recrutamento } };
}

/** Sem faltas, atrasos, atestados nem propostas de fora: os valores ficam previsíveis. */
const semSorte = ctxCom({
  ocorrencias: { ...pessoal.ocorrencias, chance_falta: ['0', '0'], chance_atraso: ['0', '0'], chance_atestado: '0' },
  proposta_externa: { ...pessoal.proposta_externa, chance_por_dia: '0' },
});

function funcionario(parcial: Partial<Funcionario> = {}): Funcionario {
  return {
    id: 99,
    nome: 'Bia Souza',
    nivel: 'junior',
    cargo: 'Desenvolvedor(a) de software júnior',
    salario: r('3000.00'),
    admissao: '2025-01-06',
    estacao: 0,
    visual: 1,
    tecnica: 50,
    comportamento: 50,
    diasTrabalhados: 300,
    experiencia: null,
    ferias: [],
    ocorrencias: [],
    minutosExtras: 0,
    propostaExterna: null,
    semPropostaAte: null,
    semAcordoAte: null,
    ...parcial,
  };
}

function empresaCom(f: Funcionario): EstadoEmpresa {
  const e = abrirEmpresa(dadosDeExemplo(), '2026-01-01', contexto);
  return { ...e, rh: { ...e.rh, funcionarios: [f] } };
}

const ate = (e: EstadoEmpresa, de: string, para: string, ctx = semSorte) => processarPeriodo(e, de, para, ctx);
const folhaDe = (e: EstadoEmpresa, competencia: string) => e.rh.folhas.find((f) => f.competencia === competencia)!.itens[0]!;
const ocorrencia = (id: number, tipo: Ocorrencia['tipo'], data: string): Ocorrencia => ({ id, tipo, data });

describe('contrato de experiência', () => {
  it('a experiência do jogo (com a prorrogação) respeita o limite da CLT', () => {
    const { dias, prorrogacao_dias } = pessoal.experiencia;
    expect(dias + prorrogacao_dias).toBeLessThanOrEqual(clt.contrato_experiencia.duracao_maxima_dias);
  });

  const novo = () => funcionario({ admissao: '2026-01-05', diasTrabalhados: 0, experiencia: contratoDeExperiencia('2026-01-05', contexto.economia.recrutamento) });

  it('45 dias, prorrogável por mais 45, dentro do limite legal de 90', () => {
    expect(novo().experiencia).toEqual({ termino: '2026-02-18', prorrogacao: '2026-04-04', encerrarNoTermino: false });
    expect(pessoal.experiencia.dias + pessoal.experiencia.prorrogacao_dias).toBeLessThanOrEqual(clt.contrato_experiencia.duracao_maxima_dias);
  });

  it('prorroga sozinho e depois vira contrato por prazo indeterminado', () => {
    const r1 = ate(empresaCom(novo()), '2026-01-01', '2026-02-19');
    expect(r1.eventos.find((e) => e.tipo === 'experiencia')).toMatchObject({ resultado: 'prorrogada' });
    expect(r1.empresa.rh.funcionarios[0]!.experiencia).toEqual({ termino: '2026-04-04', prorrogacao: null, encerrarNoTermino: false });
    const r2 = ate(r1.empresa, '2026-02-19', '2026-04-05');
    expect(r2.eventos.find((e) => e.tipo === 'experiencia')).toMatchObject({ resultado: 'efetivado' });
    expect(r2.empresa.rh.funcionarios[0]!.experiencia).toBeNull();
  });

  it('não continuar: sai no término, sem aviso e sem multa, saca o FGTS', () => {
    const e = ate(empresaCom(novo()), '2026-01-01', '2026-02-02').empresa;
    const { empresa, resultado } = desligarFuncionario(e, 99, 'termino_contrato_prazo_determinado', 'indenizado', '2026-02-02', semSorte);
    expect(resultado).toEqual({ tipo: 'encerra_no_termino', ultimoDia: '2026-02-18' });
    const depois = ate(empresa, '2026-02-02', '2026-02-19').empresa;
    const d = depois.rh.desligamentos[0]!;
    expect(d.modalidade).toBe('termino_contrato_prazo_determinado');
    expect(d.calculo.ultimoDia).toBe('2026-02-18');
    expect(d.calculo.multaFgts).toBe(0);
    expect(d.calculo.sacaFgts).toBe(true);
    expect(d.calculo.verbas.some((v) => v.id === 'aviso_previo')).toBe(false);
  });

  it('encerrar antes: indenização de metade dos dias que faltavam (art. 479), sem aviso', () => {
    const e = ate(empresaCom(novo()), '2026-01-01', '2026-02-02').empresa;
    expect(() => desligarFuncionario(e, 99, 'sem_justa_causa', 'indenizado', '2026-02-02', semSorte)).toThrow(/experiência/);
    const sim = simularDesligamento(e, 99, '2026-02-02', semSorte);
    expect(sim.experiencia?.diasRestantes).toBe(16);
    const { empresa } = desligarFuncionario(e, 99, 'rescisao_antecipada_experiencia', 'indenizado', '2026-02-02', semSorte);
    const d = empresa.rh.desligamentos[0]!;
    expect(d.calculo.verbas.find((v) => v.id === 'indenizacao_art_479')?.valor).toBe(r('800.00')); // 3.000 ÷ 30 × 16 ÷ 2
    expect(d.calculo.percentualMulta).toBe('40');
  });
});

describe('férias (R$ 3.000, admitida em 06/01/2025)', () => {
  const pedido = { periodo: 0, inicio: '2026-02-09', dias: 20, abono: 10 };
  const comFerias = () => {
    const e = ate(empresaCom(funcionario()), '2026-01-01', '2026-01-05').empresa;
    return programarFerias(e, 99, pedido, '2026-01-05', semSorte);
  };

  it('programa 20 dias e vende 10: pagamento até 2 dias antes (06/02, sexta)', () => {
    const sim = simularFerias(ate(empresaCom(funcionario()), '2026-01-01', '2026-01-05').empresa, 99, pedido, '2026-01-05', semSorte);
    expect(sim.erro).toBeNull();
    expect(sim.pagamento).toBe('2026-02-06');
    expect(sim.recibo).toMatchObject({ ferias: r('2000.00'), terco: r('666.67'), abono: r('1000.00'), tercoAbono: r('333.33'), inss: r('215.69') });
    const e = comFerias();
    const f = e.rh.funcionarios[0]!;
    const conta = e.contas.find((c) => c.id === `ferias:99:${f.ferias[0]!.id}`)!;
    expect(conta).toMatchObject({ vencimento: '2026-02-06', valor: sim.recibo!.liquido, categoria: 'salarios' });
  });

  it('não deixa marcar sem aviso de 30 dias nem desmarcar depois de pagas', () => {
    const e = ate(empresaCom(funcionario()), '2026-01-01', '2026-01-20').empresa;
    expect(simularFerias(e, 99, pedido, '2026-01-20', semSorte).erro).toMatch(/30 dias/);
    const marcada = comFerias();
    const id = marcada.rh.funcionarios[0]!.ferias[0]!.id;
    expect(cancelarFerias(marcada, 99, id).contas.some((c) => c.id.startsWith('ferias:'))).toBe(false);
    const paga = ate(marcada, '2026-01-05', '2026-02-06').empresa;
    expect(() => cancelarFerias(paga, 99, id)).toThrow(/já foram pagas/);
  });

  it('fevereiro: 8 dias de salário, INSS somado às férias e FGTS das férias na guia', () => {
    const e = ate(comFerias(), '2026-01-05', '2026-03-01').empresa;
    const f = e.rh.funcionarios[0]!;
    expect(presencaNoDia(f, '2026-02-10')).toBe('ferias');
    expect(presencaNoDia(f, '2026-03-02')).toBe('trabalhando');
    expect(folhaDe(e, '2026-01')).toMatchObject({ dias: 30, salarioBase: r('3000.00') });
    const fev = folhaDe(e, '2026-02');
    expect(fev).toMatchObject({ dias: 8, salarioBase: r('800.00'), baseInssFerias: r('2666.67'), fgts: r('64.00') });
    // INSS sobre 800 + 2.666,67 = 304,60, menos 215,69 já retidos no recibo.
    expect(fev.inss).toBe(r('88.91'));
    expect(e.contas.find((c) => c.id === '2026-02:fgts')!.valor).toBe(r('64.00') + r('213.33'));
  });

  it('não desliga durante as férias; ao desligar, os dias gozados saem das vencidas', () => {
    const e = ate(comFerias(), '2026-01-05', '2026-02-10').empresa;
    expect(simularDesligamento(e, 99, '2026-02-10', semSorte).bloqueio).toMatch(/férias/);
    expect(() => desligarFuncionario(e, 99, 'sem_justa_causa', 'indenizado', '2026-02-10', semSorte)).toThrow(/férias/);
    const depois = ate(e, '2026-02-10', '2026-03-02').empresa;
    const { empresa } = desligarFuncionario(depois, 99, 'sem_justa_causa', 'indenizado', '2026-03-02', semSorte);
    const vencidas = empresa.rh.desligamentos[0]!.calculo.verbas.find((v) => v.id === 'ferias_vencidas');
    expect(vencidas).toBeUndefined(); // 20 gozados + 10 vendidos: período quitado
  });
});

describe('13º salário em duas parcelas (R$ 3.600, admitida em 02/03/2026)', () => {
  const inicio = () => empresaCom(funcionario({ salario: r('3600.00'), admissao: '2026-03-02', diasTrabalhados: 0 }));

  it('1ª parcela em novembro, sem descontos, com FGTS na guia de novembro', () => {
    const nov = ate(inicio(), '2026-01-01', '2026-11-02');
    expect(nov.eventos.some((e) => e.tipo === 'decimo_terceiro')).toBe(true);
    expect(nov.empresa.contas.find((c) => c.id === '13:2026:1')).toMatchObject({ valor: r('1500.00'), vencimento: '2026-11-30' });
    const dez = ate(nov.empresa, '2026-11-02', '2026-12-02').empresa;
    expect(dez.contas.find((c) => c.id === '13:2026:1')!.pagaEm).toBe('2026-11-30');
    expect(dez.contas.find((c) => c.id === '2026-11:fgts')!.detalhe).toContain('13º R$ 120,00');
  });

  it('2ª parcela até 20/12 com INSS sobre o 13º inteiro e DARF próprio (20/12 é domingo: antecipa)', () => {
    const e = ate(inicio(), '2026-01-01', '2026-12-02').empresa;
    expect(e.contas.find((c) => c.id === '13:2026:2')).toMatchObject({ valor: r('1251.40'), vencimento: '2026-12-18' });
    expect(e.contas.find((c) => c.id === '13:2026:darf')).toMatchObject({ valor: r('248.60'), vencimento: '2026-12-18' });
  });

  it('quem sai antes de receber a 2ª parcela recebe o 13º na rescisão, descontada a 1ª', () => {
    const e = ate(inicio(), '2026-01-01', '2026-12-07').empresa;
    const { empresa } = desligarFuncionario(e, 99, 'sem_justa_causa', 'indenizado', '2026-12-07', semSorte);
    expect(empresa.contas.some((c) => c.id === '13:2026:2')).toBe(false);
    const verbas = empresa.rh.desligamentos[0]!.calculo.verbas;
    expect(verbas.find((v) => v.id === 'adiantamento_decimo_terceiro_2026')?.valor).toBe(-r('1500.00'));
  });
});

describe('horas extras, faltas e vale-transporte (R$ 3.150)', () => {
  it('uma hora extra por dia: valor com 50% e reflexo no repouso', () => {
    const e0 = ate(empresaCom(funcionario({ salario: r('3150.00') })), '2026-01-01', '2026-02-01').empresa;
    expect(() => definirHorasExtrasDaEquipe(e0, 180, '2026-02-01', semSorte)).toThrow(/2 horas/);
    const e = ate(definirHorasExtrasDaEquipe(e0, 60, '2026-02-01', semSorte), '2026-02-01', '2026-03-01').empresa;
    const dias = diasDeExpedienteNoMes('2026-02', semSorte);
    const item = folhaDe(e, '2026-02');
    expect(item.minutosExtras).toBe(60 * dias);
    expect(item.horasExtras).toBe(r('22.50') * dias); // 3.150 ÷ 210 h × 1,5
    const rep = diasDoMesParaRepouso(2026, 2, (d) => !contexto.calendario.ehDiaUtilTrabalhista(d));
    expect(item.dsr).toBe(Math.round((item.horasExtras! * rep.descanso) / rep.uteis));
    expect(item.bruto).toBe(r('3150.00') + item.horasExtras! + item.dsr!);
    expect(e.rh.funcionarios[0]!.minutosExtras).toBe(0);
  });

  it('estimativa do mês de horas extras bate com a folha (horas + repouso + FGTS)', () => {
    const e0 = ate(empresaCom(funcionario({ salario: r('3150.00') })), '2026-01-01', '2026-02-01').empresa;
    expect(custoMensalDeHorasExtras(e0, 0, '2026-02', semSorte)).toBe(0);
    const e = ate(definirHorasExtrasDaEquipe(e0, 60, '2026-02-01', semSorte), '2026-02-01', '2026-03-01').empresa;
    const item = folhaDe(e, '2026-02');
    const bruto = item.horasExtras! + item.dsr!;
    expect(custoMensalDeHorasExtras(e0, 60, '2026-02', semSorte)).toBe(bruto + Math.round(bruto * 0.08));
  });

  it('falta sem justificativa desconta o dia e o domingo da semana', () => {
    const f = funcionario({ ocorrencias: [ocorrencia(500, 'falta', '2026-02-10')] });
    const e = ate(empresaCom(f), '2026-01-01', '2026-03-01').empresa;
    const item = folhaDe(e, '2026-02');
    expect(item.descontos).toBe(r('200.00'));
    expect(item.bruto).toBe(r('2800.00'));
  });

  it('vale-transporte: comprado no início do mês e até 6% do salário descontado', () => {
    const e = ate(empresaCom(funcionario()), '2026-01-01', '2026-03-01').empresa;
    const custo = r('5.00') * 2 * diasDeExpedienteNoMes('2026-02', semSorte);
    expect(e.contas.find((c) => c.id === '2026-02:vale_transporte')).toMatchObject({ valor: custo, categoria: 'beneficios', vencimento: '2026-02-02' });
    expect(folhaDe(e, '2026-02').valeTransporte).toBe(Math.min(custo, r('180.00')));
    // Janeiro: a funcionária já estava, mas a empresa só abriu em 01/01 e o vale é comprado na virada do mês.
    expect(e.rh.valesTransporte.map((v) => v.competencia)).toEqual(['2026-02', '2026-03']);
  });
});

describe('faltas, punições e justa causa', () => {
  const base = () =>
    funcionario({
      ocorrencias: [ocorrencia(500, 'falta', '2026-02-03'), ocorrencia(501, 'falta', '2026-02-10')],
    });

  it('advertência, depois suspensão (sem salário nos dias), depois nova falta: justa causa por desídia', () => {
    let e = ate(empresaCom(base()), '2026-01-01', '2026-02-11').empresa;
    e = tratarOcorrencia(e, 99, 500, 'advertencia', 0, '2026-02-11', semSorte);
    expect(simularDesligamento(e, 99, '2026-02-11', semSorte).justaCausaPermitida).toBe(false);
    e = tratarOcorrencia(e, 99, 501, 'suspensao', 2, '2026-02-11', semSorte);
    expect(presencaNoDia(e.rh.funcionarios[0]!, '2026-02-12')).toBe('suspenso');
    expect(() => tratarOcorrencia(e, 99, 501, 'advertencia', 0, '2026-02-11', semSorte)).toThrow(/já foi tratada/);
    expect(simularDesligamento(e, 99, '2026-02-11', semSorte).motivoSemJustaCausa).toMatch(/já foi suspenso/);

    const nova = { ...e.rh.funcionarios[0]!, ocorrencias: [...e.rh.funcionarios[0]!.ocorrencias, ocorrencia(900, 'falta', '2026-02-20')] };
    e = { ...e, rh: { ...e.rh, funcionarios: [nova] } };
    const sim = simularDesligamento(e, 99, '2026-02-23', semSorte);
    expect(sim.justaCausaPermitida).toBe(true);
    expect(sim.motivoSemJustaCausa).toMatch(/Desídia/);
    expect(simularDesligamento(e, 99, '2026-03-25', semSorte).justaCausaPermitida).toBe(false); // passou a imediatidade
    const { empresa } = desligarFuncionario(e, 99, 'justa_causa', 'indenizado', '2026-02-23', semSorte);
    expect(empresa.rh.desligamentos[0]!.calculo.multaFgts).toBe(0);
  });

  it('suspensão e faltas descontam na folha', () => {
    let e = ate(empresaCom(base()), '2026-01-01', '2026-02-11').empresa;
    e = tratarOcorrencia(e, 99, 501, 'suspensao', 2, '2026-02-11', semSorte);
    e = ate(e, '2026-02-11', '2026-03-01').empresa;
    // 2 faltas + 2 domingos + 2 dias de suspensão = 6 dias de R$ 100.
    expect(folhaDe(e, '2026-02').descontos).toBe(r('600.00'));
  });

  it('a punição precisa ser logo depois (até 30 dias)', () => {
    const e = ate(empresaCom(base()), '2026-01-01', '2026-03-10').empresa;
    expect(() => tratarOcorrencia(e, 99, 500, 'advertencia', 0, '2026-03-10', semSorte)).toThrow(/prazo/);
  });

  it('sorteio: quem tem chance certa de faltar falta e não produz', () => {
    const ctx = ctxCom({ ocorrencias: { ...pessoal.ocorrencias, chance_falta: ['1', '1'], chance_atestado: '0' } });
    const e = empresaCom(funcionario());
    const r1 = sortearOcorrencias(e.rh, '2026-01-05', ctx.economia.recrutamento, 1);
    expect(r1.rh.funcionarios[0]!.ocorrencias).toEqual([{ id: e.rh.proximoId, tipo: 'falta', data: '2026-01-05' }]);
    expect(r1.eventos[0]).toMatchObject({ tipo: 'ocorrencia' });
    expect(presencaNoDia(r1.rh.funcionarios[0]!, '2026-01-05')).toBe('falta');
  });
});

describe('proposta de outra empresa, pedido de demissão e acordo', () => {
  const ctxProposta = ctxCom({
    ocorrencias: { ...pessoal.ocorrencias, chance_falta: ['0', '0'], chance_atraso: ['0', '0'], chance_atestado: '0' },
    proposta_externa: { ...pessoal.proposta_externa, chance_por_dia: '1' },
  });

  it('mal pago recebe proposta; cobrir vira aumento', () => {
    const f = funcionario();
    expect(f.salario).toBeLessThan(valorDeMercado(f, contexto.economia.recrutamento));
    const { empresa, eventos } = ate(empresaCom(f), '2026-01-01', '2026-01-02', ctxProposta);
    const proposta = empresa.rh.funcionarios[0]!.propostaExterna!;
    expect(eventos.some((e) => e.tipo === 'proposta_externa')).toBe(true);
    expect(proposta.salario).toBeGreaterThan(f.salario);
    expect(proposta.respostaAte).toBe('2026-01-07');
    const coberta = cobrirProposta(empresa, 99, '2026-01-03', ctxProposta);
    expect(coberta.rh.funcionarios[0]).toMatchObject({ salario: proposta.salario, propostaExterna: null });
  });

  it('sem resposta, pede demissão e cumpre 30 dias de aviso; sai sem multa nem saque', () => {
    const r1 = ate(empresaCom(funcionario()), '2026-01-01', '2026-01-08', ctxProposta);
    expect(r1.eventos.find((e) => e.tipo === 'pedido_de_demissao')).toMatchObject({ ultimoDia: '2026-02-07' });
    expect(r1.empresa.rh.funcionarios[0]!.aviso).toMatchObject({ modalidade: 'pedido_de_demissao', diasIndenizados: 0 });
    const r2 = ate(r1.empresa, '2026-01-08', '2026-02-08', ctxProposta);
    const d = r2.empresa.rh.desligamentos[0]!;
    expect(d.modalidade).toBe('pedido_de_demissao');
    expect(d.calculo.multaFgts).toBe(0);
    expect(d.calculo.sacaFgts).toBe(false);
  });

  it('dispensar o cumprimento do aviso: sai hoje e não recebe os dias', () => {
    const e = ate(empresaCom(funcionario()), '2026-01-01', '2026-01-02', ctxProposta).empresa;
    const { empresa, resultado } = aceitarPedidoDeDemissao(e, 99, true, '2026-01-02', ctxProposta);
    expect(resultado.tipo).toBe('desligado');
    expect(empresa.rh.desligamentos[0]!.calculo.verbas.some((v) => v.id === 'aviso_previo')).toBe(false);
  });

  it('acordo: aceito sai com metade do aviso e multa de 20%; recusado espera 30 dias', () => {
    const e = ate(empresaCom(funcionario()), '2026-01-01', '2026-01-05').empresa;
    const aceita = ctxCom({ acordo: { ...pessoal.acordo, chance_aceite: '1' } });
    const ok = proporAcordo(e, 99, '2026-01-05', aceita, 1);
    expect(ok.resultado.tipo).toBe('desligado');
    const d = ok.empresa.rh.desligamentos[0]!;
    expect(d.modalidade).toBe('acordo_entre_as_partes');
    expect(d.calculo.percentualMulta).toBe('20');
    expect(d.calculo.verbas.find((v) => v.id === 'aviso_previo')?.valor).toBe(r('1500.00')); // 30 dias ÷ 2 (ainda sem 1 ano completo)

    const recusa = ctxCom({ acordo: { ...pessoal.acordo, chance_aceite: '0.000001' } });
    const nao = proporAcordo(e, 99, '2026-01-05', recusa, 1);
    expect(nao.resultado).toEqual({ tipo: 'acordo_recusado', ate: '2026-02-04' });
    expect(() => proporAcordo(nao.empresa, 99, '2026-01-06', recusa, 1)).toThrow(/recusou/);
  });
});
