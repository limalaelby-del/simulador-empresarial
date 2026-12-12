import { describe, expect, it } from 'vitest';
import {
  atualizarOportunidades,
  criarComercial,
  faturamentoAcumulado,
  gerarOportunidade,
  previsaoDeEntregas,
  processarDiaComercial,
  receitaDaCompetencia,
  recusarOportunidade,
  registrarTrabalho,
  responderOportunidade,
  simularAceite,
  somarDiasDeExpediente,
  totalAReceber,
  valoresDasParcelas,
  verificarAtrasos,
  type ContextoComercial,
} from '../../src/core/clientes/comercial';
import type { EstadoComercial, Oportunidade } from '../../src/core/clientes/tipos';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import { criarEstadoRng } from '../../src/core/rng/rng';
import { calendario, contexto } from '../ajuda/contexto';

const config = contexto.economia.comercial;
const ctx: ContextoComercial = { config, calendario };
const condicao = (id: string) => config.condicoes_de_pagamento.find((c) => c.id === id)!;

/** Proposta com valores conhecidos (sem sorteio). */
function proposta(parcial: Partial<Oportunidade> = {}): Oportunidade {
  return {
    id: 1,
    cliente: 'Padaria Trigo Dourado',
    tipo: 'site',
    nome: 'Site institucional',
    horas: 10,
    prazoDias: 3,
    valorSugerido: r('1500.00'),
    valorMaximo: r('2000.00'),
    condicao: 'metade_assinatura',
    pontualidade: 100,
    chegouEm: '2026-01-05',
    validaAte: '2026-01-15',
    ...parcial,
  };
}

function comPropostas(...ops: Oportunidade[]): EstadoComercial {
  return { ...criarComercial('2026-01-02', config), oportunidades: ops, proximoId: ops.length + 1, proximaOportunidadeEm: '2027-01-01' };
}

/** Aceita a proposta pelo valor sugerido e devolve o estado. */
function aceitar(c: EstadoComercial, id: number, data: string, valor?: number): EstadoComercial {
  const op = c.oportunidades.find((o) => o.id === id)!;
  return responderOportunidade(c, id, valor ?? op.valorSugerido, data, ctx, 1).comercial;
}

describe('calendário dos projetos', () => {
  it('conta só dias de expediente, a partir do dia seguinte', () => {
    expect(somarDiasDeExpediente('2026-01-01', 1, calendario)).toBe('2026-01-02'); // sexta
    expect(somarDiasDeExpediente('2026-01-01', 3, calendario)).toBe('2026-01-06'); // pula o fim de semana
    expect(somarDiasDeExpediente('2026-04-20', 1, calendario)).toBe('2026-04-22'); // pula Tiradentes
  });
});

describe('parcelas', () => {
  it('a soma das parcelas é exatamente o valor do projeto', () => {
    expect(valoresDasParcelas(1000001, condicao('metade_assinatura'))).toEqual([500001, 500000]);
    expect(valoresDasParcelas(r('9000.00'), condicao('na_entrega'))).toEqual([r('9000.00')]);
  });
});

describe('clientes novos', () => {
  it('o primeiro cliente chega dois dias depois da abertura e a proposta vale 10 dias', () => {
    const inicial = criarComercial('2026-01-05', config);
    expect(inicial.proximaOportunidadeEm).toBe('2026-01-07');
    const antes = atualizarOportunidades(inicial, '2026-01-06', ctx, 1);
    expect(antes.eventos).toEqual([]);
    const { comercial, eventos } = atualizarOportunidades(inicial, '2026-01-07', ctx, 1);
    expect(eventos.map((e) => e.tipo)).toEqual(['oportunidade']);
    expect(comercial.oportunidades[0]!.validaAte).toBe('2026-01-17');
    expect(comercial.proximaOportunidadeEm > '2026-01-07').toBe(true);
  });

  it('no fim de semana o cliente espera o próximo dia de expediente', () => {
    const inicial = { ...criarComercial('2026-01-01', config), proximaOportunidadeEm: '2026-01-03' }; // sábado
    expect(atualizarOportunidades(inicial, '2026-01-03', ctx, 1).eventos).toEqual([]);
    expect(atualizarOportunidades(inicial, '2026-01-05', ctx, 1).eventos.map((e) => e.tipo)).toEqual(['oportunidade']);
  });

  it('não passa de 3 propostas abertas e tira as vencidas', () => {
    const tres = comPropostas(proposta({ id: 1 }), proposta({ id: 2 }), proposta({ id: 3, validaAte: '2026-01-06' }));
    const cheio = { ...tres, proximaOportunidadeEm: '2026-01-06' };
    expect(atualizarOportunidades(cheio, '2026-01-06', ctx, 1).comercial.oportunidades).toHaveLength(3);
    const r7 = atualizarOportunidades(cheio, '2026-01-07', ctx, 1);
    expect(r7.eventos[0]).toMatchObject({ tipo: 'oportunidade_expirada' });
  });

  it('propostas sorteadas respeitam as faixas de data/economia/comercial.json', () => {
    let rng = criarEstadoRng(2026);
    const preco = r(config.preco_hora_referencia);
    for (let i = 0; i < 300; i++) {
      const reputacao = i % 2 === 0 ? 30 : 80;
      const [o, novo] = gerarOportunidade({ ...criarComercial('2026-01-01', config), reputacao }, '2026-01-05', ctx, rng);
      rng = novo;
      const tipo = config.tipos_de_projeto.find((t) => t.id === o.tipo)!;
      expect(tipo.reputacao_minima).toBeLessThanOrEqual(reputacao);
      expect(o.horas % 10).toBe(0);
      expect(o.horas).toBeGreaterThanOrEqual(tipo.horas[0]);
      expect(o.horas).toBeLessThanOrEqual(tipo.horas[1]);
      expect(o.valorSugerido % r('100.00')).toBe(0);
      expect(o.valorSugerido).toBeLessThanOrEqual(o.valorMaximo);
      expect(o.valorSugerido).toBeLessThanOrEqual(Math.round(o.horas * preco * 1.005));
      expect(config.clientes).toContain(o.cliente);
      expect(o.prazoDias).toBeGreaterThan(0);
    }
  });

  it('mesma seed, mesmos clientes', () => {
    const c = criarComercial('2026-01-01', config);
    expect(gerarOportunidade(c, '2026-01-05', ctx, 42)).toEqual(gerarOportunidade(c, '2026-01-05', ctx, 42));
  });
});

describe('negociação', () => {
  it('aceitar pelo valor sugerido cria o projeto e emite a nota da entrada', () => {
    const { comercial, resultado } = responderOportunidade(comPropostas(proposta()), 1, r('1500.00'), '2026-01-05', ctx, 1);
    expect(resultado.aceita).toBe(true);
    expect(comercial.oportunidades).toEqual([]);
    const p = comercial.projetos[0]!;
    expect(p).toMatchObject({ valor: r('1500.00'), minutosTotais: 600, minutosFeitos: 0, prazo: '2026-01-08', entregueEm: null });
    expect(comercial.notas).toHaveLength(1);
    expect(comercial.notas[0]).toMatchObject({
      numero: 1,
      valor: r('750.00'),
      data: '2026-01-05',
      competencia: '2026-01',
      vencimento: '2026-01-12', // 5 dias depois cai no sábado 10: vai para segunda
      recebimentoPrevisto: '2026-01-12',
      recebidaEm: null,
    });
  });

  it('contraproposta até o teto do cliente é aceita; acima dele o cliente desiste', () => {
    const base = comPropostas(proposta());
    expect(responderOportunidade(base, 1, r('2000.00'), '2026-01-05', ctx, 1).resultado.aceita).toBe(true);
    const perdida = responderOportunidade(base, 1, r('2000.01'), '2026-01-05', ctx, 1);
    expect(perdida.resultado.aceita).toBe(false);
    expect(perdida.comercial.oportunidades).toEqual([]);
    expect(perdida.comercial.projetos).toEqual([]);
  });

  it('recusar tira a proposta; valores inválidos e propostas inexistentes dão erro', () => {
    expect(recusarOportunidade(comPropostas(proposta()), 1).oportunidades).toEqual([]);
    expect(() => recusarOportunidade(comPropostas(), 9)).toThrow();
    expect(() => responderOportunidade(comPropostas(proposta()), 1, 0, '2026-01-05', ctx, 1)).toThrow();
  });
});

describe('trabalho do dono', () => {
  it('produz 5 horas por dia, primeiro no projeto de prazo mais curto', () => {
    let c = comPropostas(proposta({ id: 1, prazoDias: 10 }), proposta({ id: 2, prazoDias: 4 }));
    c = aceitar(c, 1, '2026-01-05');
    c = aceitar(c, 2, '2026-01-05');
    const { comercial } = registrarTrabalho(c, '2026-01-06', 300, ctx, 1);
    const feito = Object.fromEntries(comercial.projetos.map((p) => [p.id, p.minutosFeitos]));
    expect(feito).toEqual({ 1: 0, 2: 300 });
  });

  it('projeto aceito no dia só começa no dia seguinte', () => {
    const c = aceitar(comPropostas(proposta()), 1, '2026-01-05');
    expect(registrarTrabalho(c, '2026-01-05', 300, ctx, 1).comercial).toBe(c);
  });

  it('a sobra de um projeto terminado vai para o próximo', () => {
    let c = comPropostas(proposta({ id: 1, horas: 2, prazoDias: 2 }), proposta({ id: 2, prazoDias: 5 }));
    c = aceitar(aceitar(c, 1, '2026-01-05'), 2, '2026-01-05');
    const { comercial } = registrarTrabalho(c, '2026-01-06', 300, ctx, 1);
    expect(comercial.projetos.map((p) => p.minutosFeitos)).toEqual([120, 180]);
  });

  it('entrega no prazo: reputação sobe e sai a nota da parcela final', () => {
    let c = aceitar(comPropostas(proposta()), 1, '2026-01-05'); // 10 h, prazo 08/01
    c = registrarTrabalho(c, '2026-01-06', 300, ctx, 1).comercial;
    const { comercial, eventos } = registrarTrabalho(c, '2026-01-07', 300, ctx, 1);
    expect(eventos).toEqual([expect.objectContaining({ tipo: 'entrega', noPrazo: true })]);
    expect(comercial.reputacao).toBe(54);
    expect(comercial.projetos[0]!.entregueEm).toBe('2026-01-07');
    expect(comercial.notas.map((n) => [n.descricao, n.valor, n.vencimento])).toEqual([
      ['Site institucional (entrada de 50%)', r('750.00'), '2026-01-12'],
      ['Site institucional (entrega)', r('750.00'), '2026-02-06'],
    ]);
  });

  it('atraso: reputação cai uma vez e a parcela final sai com 10% de desconto', () => {
    let c = aceitar(comPropostas(proposta({ horas: 20, prazoDias: 2, condicao: 'na_entrega' })), 1, '2026-01-05');
    c = registrarTrabalho(c, '2026-01-06', 300, ctx, 1).comercial;
    c = registrarTrabalho(c, '2026-01-07', 300, ctx, 1).comercial; // prazo: 07/01, faltam 600 min
    const atraso = verificarAtrasos(c, '2026-01-08', ctx);
    expect(atraso.eventos.map((e) => e.tipo)).toEqual(['atraso']);
    expect(atraso.comercial.reputacao).toBe(42);
    expect(verificarAtrasos(atraso.comercial, '2026-01-09', ctx).eventos).toEqual([]); // só uma vez
    c = registrarTrabalho(atraso.comercial, '2026-01-08', 300, ctx, 1).comercial;
    const { comercial, eventos } = registrarTrabalho(c, '2026-01-09', 300, ctx, 1);
    expect(eventos[0]).toMatchObject({ tipo: 'entrega', noPrazo: false });
    expect(comercial.reputacao).toBe(42);
    expect(comercial.notas.map((n) => n.valor)).toEqual([r('1350.00')]); // 1.500 − 10%
  });
});

describe('recebimentos', () => {
  it('cliente pontual paga no vencimento; o dinheiro aparece no evento de recebimento', () => {
    const c = aceitar(comPropostas(proposta()), 1, '2026-01-05');
    expect(processarDiaComercial(c, '2026-01-09', ctx, 1).eventos.filter((e) => e.tipo === 'recebimento')).toEqual([]);
    const { comercial, eventos } = processarDiaComercial(c, '2026-01-12', ctx, 1);
    const recebidas = eventos.filter((e) => e.tipo === 'recebimento');
    expect(recebidas).toHaveLength(1);
    expect(comercial.notas[0]!.recebidaEm).toBe('2026-01-12');
    expect(totalAReceber(comercial)).toBe(0);
  });

  it('cliente que sempre atrasa paga depois do vencimento, dentro da faixa configurada', () => {
    const c = aceitar(comPropostas(proposta({ pontualidade: 0 })), 1, '2026-01-05');
    const nota = c.notas[0]!;
    const atraso = (Date.parse(nota.recebimentoPrevisto) - Date.parse(nota.vencimento)) / 86_400_000;
    expect(atraso).toBeGreaterThanOrEqual(config.oportunidades.atraso_de_pagamento_dias[0]);
    expect(atraso).toBeLessThanOrEqual(config.oportunidades.atraso_de_pagamento_dias[1] + 4);
  });

  it('faturamento conta as notas emitidas, recebidas ou não', () => {
    const c = aceitar(comPropostas(proposta()), 1, '2026-01-30');
    expect(faturamentoAcumulado(c)).toBe(r('750.00'));
    expect(receitaDaCompetencia(c, '2026-01')).toBe(r('750.00'));
    expect(receitaDaCompetencia(c, '2026-02')).toBe(0);
  });
});

describe('previsões para a interface', () => {
  it('prevê a entrega e avisa quando um projeto novo faria outro atrasar', () => {
    const c = aceitar(comPropostas(proposta({ id: 1, horas: 20, prazoDias: 5 })), 1, '2026-01-05'); // 4 dias de trabalho, prazo 12/01
    expect(previsaoDeEntregas(c, '2026-01-06', ctx).get(1)).toBe('2026-01-09');
    // 5 h com prazo em 08/01: passa na frente no dia 07 e o primeiro ainda termina em 12/01, no limite.
    const urgente = proposta({ id: 2, horas: 5, prazoDias: 2, cliente: 'Hotel Brisa do Mar' });
    const sim = simularAceite(c, urgente, '2026-01-06', ctx);
    expect(sim.prazo).toBe('2026-01-08');
    expect(sim.entrega).toBe('2026-01-07');
    expect(sim.atrasariaOutros).toEqual([]);
    // 10 h com o mesmo prazo já empurra o primeiro para 13/01.
    expect(simularAceite(c, { ...urgente, horas: 10 }, '2026-01-06', ctx).atrasariaOutros).toEqual(['Padaria Trigo Dourado']);
    const grande = proposta({ id: 3, horas: 40, prazoDias: 4, cliente: 'Hotel Brisa do Mar' });
    expect(simularAceite(c, grande, '2026-01-06', ctx).atrasariaOutros).toEqual(['Padaria Trigo Dourado']);
  });
});
