import { describe, expect, it } from 'vitest';
import { reaisParaCentavos as r } from '../../src/core/dinheiro/dinheiro';
import {
  aceitarContraproposta,
  cancelarVaga,
  chanceDeCandidatura,
  criarRh,
  entrevistar,
  estacaoLivre,
  fazerProposta,
  flexibilidade,
  gerarCandidato,
  nivelPorId,
  processarDiaRh,
  producaoDiaria,
  publicarVaga,
  salarioExigido,
  type ContextoRh,
} from '../../src/core/rh/recrutamento';
import type { Candidato, EstadoRh, Funcionario, Vaga } from '../../src/core/rh/tipos';
import { criarEstadoRng } from '../../src/core/rng/rng';
import { calendario, contexto } from '../ajuda/contexto';

const config = contexto.economia.recrutamento;
const ctx: ContextoRh = { config, calendario, salarioMinimo: r('1621.00') };
const semRuido: ContextoRh = { ...ctx, config: { ...config, entrevista: { ...config.entrevista, ruido_avaliacao: 0 } } };

function comVaga(nivel = 'pleno', salario = r('6500.00'), quantidade = 1): { rh: EstadoRh; vaga: Vaga } {
  return publicarVaga(criarRh(), { nivel, salario, quantidade }, '2026-01-05', ctx);
}

/** Candidato com atributos conhecidos, já inscrito na vaga 1. */
function candidato(parcial: Partial<Candidato> = {}): Candidato {
  return {
    id: 2,
    vagaId: 1,
    nome: 'Ana Silva',
    idade: 28,
    nivel: 'pleno',
    anosExperiencia: 5,
    formacao: 'Bacharelado em Ciência da Computação',
    historico: [{ empresa: 'Cactus Labs', cargo: 'Desenvolvedor(a) pleno', meses: 60 }],
    competencias: ['React'],
    comportamentais: ['organização'],
    pretensao: r('7000.00'),
    pretensaoMinima: r('6400.00'),
    chegouEm: '2026-01-06',
    disponivelAte: '2026-01-16',
    situacao: 'inscrito',
    entrevistas: 0,
    respostas: [],
    contraproposta: null,
    visual: 1,
    tecnica: 80,
    comportamento: 60,
    interesse: 70,
    ...parcial,
  };
}

function comCandidato(parcial: Partial<Candidato> = {}, quantidade = 1): EstadoRh {
  const { rh } = comVaga('pleno', r('6500.00'), quantidade);
  return { ...rh, candidatos: [candidato(parcial)], proximoId: 3 };
}

const entrevistado = (parcial: Partial<Candidato> = {}, quantidade = 1) =>
  entrevistar(comCandidato(parcial, quantidade), 2, ['experiencia'], ctx, 1).rh;

describe('vagas', () => {
  it('publica com validade de 15 dias e recusa salário abaixo do mínimo', () => {
    const { vaga } = comVaga();
    expect(vaga).toMatchObject({ id: 1, situacao: 'aberta', encerraEm: '2026-01-20' });
    expect(() => publicarVaga(criarRh(), { nivel: 'pleno', salario: r('1000.00'), quantidade: 1 }, '2026-01-05', ctx)).toThrow(/mínimo/);
    expect(() => publicarVaga(criarRh(), { nivel: 'chefe', salario: r('5000.00'), quantidade: 1 }, '2026-01-05', ctx)).toThrow();
    expect(() => publicarVaga(criarRh(), { nivel: 'pleno', salario: r('5000.00'), quantidade: 4 }, '2026-01-05', ctx)).toThrow();
  });

  it('salário acima do mercado atrai mais candidatos', () => {
    const vaga = (salario: string) => ({ ...comVaga().vaga, salario: r(salario) });
    expect(chanceDeCandidatura(vaga('4000.00'), config)).toBeLessThan(chanceDeCandidatura(vaga('6500.00'), config));
    expect(chanceDeCandidatura(vaga('6500.00'), config)).toBeLessThan(chanceDeCandidatura(vaga('8500.00'), config));
  });

  it('vence, e candidatos que esperam demais aceitam outra proposta', () => {
    const rh = comCandidato();
    const dia16 = processarDiaRh(rh, '2026-01-17', ctx, 1);
    expect(dia16.eventos.map((e) => e.tipo)).toContain('candidato_desistiu');
    const dia21 = processarDiaRh(rh, '2026-01-21', ctx, 1);
    expect(dia21.eventos.map((e) => e.tipo)).toContain('vaga_expirada');
    expect(dia21.rh.vagas[0]!.situacao).toBe('expirada');
  });

  it('candidatos chegam só em dias de expediente e no máximo 8 por vaga', () => {
    let { rh } = comVaga('pleno', r('9000.00'));
    let rng = criarEstadoRng(3);
    const sabado = processarDiaRh(rh, '2026-01-10', ctx, rng);
    expect(sabado.eventos).toEqual([]);
    for (let d = 6; d <= 30; d++) {
      const dia = `2026-01-${String(d).padStart(2, '0')}`;
      const r1 = processarDiaRh(rh, dia, ctx, rng);
      rh = r1.rh;
      rng = r1.rng;
      for (const e of r1.eventos) if (e.tipo === 'candidatura') expect(calendario.ehDiaDeExpediente(e.data)).toBe(true);
    }
    expect(rh.candidatos.length).toBeGreaterThan(0);
    expect(rh.candidatos.length).toBeLessThanOrEqual(8);
  });

  it('cancelar a vaga dispensa quem estava no processo', () => {
    const rh = cancelarVaga(comCandidato(), 1);
    expect(rh.vagas[0]!.situacao).toBe('cancelada');
    expect(rh.candidatos[0]!.situacao).toBe('dispensado');
  });
});

describe('candidatos coerentes', () => {
  const amostra = (nivel: string, salario: string, n = 400) => {
    const { rh, vaga } = comVaga(nivel, r(salario));
    let rng = criarEstadoRng(77);
    const lista: Candidato[] = [];
    for (let i = 0; i < n; i++) {
      const [c, novo] = gerarCandidato(rh, vaga, '2026-01-06', ctx, rng);
      rng = novo;
      if (c) lista.push(c);
    }
    return lista;
  };
  const media = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

  it('idade, experiência e histórico batem entre si', () => {
    for (const c of amostra('pleno', '9000.00')) {
      const nivel = nivelPorId(c.nivel, config);
      expect(c.anosExperiencia).toBeGreaterThanOrEqual(nivel.experiencia_anos[0]);
      expect(c.anosExperiencia).toBeLessThanOrEqual(nivel.experiencia_anos[1]);
      expect(c.idade).toBeGreaterThanOrEqual(Math.max(18, config.candidato.idade_inicio_carreira[0] + c.anosExperiencia));
      const meses = c.historico.reduce((s, h) => s + h.meses, 0);
      expect(Math.abs(meses - (c.anosExperiencia * 12 + 6))).toBeLessThanOrEqual(12);
      expect(c.historico.length).toBeLessThanOrEqual(nivel.empregos_anteriores[1] + 1);
      expect(c.pretensaoMinima).toBeLessThanOrEqual(c.pretensao);
      expect(c.pretensao % r('100.00')).toBe(0);
      expect(c.tecnica).toBeGreaterThanOrEqual(5);
      expect(c.tecnica).toBeLessThanOrEqual(98);
      expect(['junior', 'pleno', 'senior']).toContain(c.nivel);
    }
  });

  it('mais experiência: técnica e pretensão maiores, em média', () => {
    const jr = amostra('junior', '20000.00').filter((c) => c.nivel === 'junior');
    const pl = amostra('pleno', '20000.00').filter((c) => c.nivel === 'pleno');
    const sr = amostra('senior', '20000.00').filter((c) => c.nivel === 'senior');
    expect(media(jr.map((c) => c.pretensao))).toBeLessThan(media(pl.map((c) => c.pretensao)));
    expect(media(pl.map((c) => c.pretensao))).toBeLessThan(media(sr.map((c) => c.pretensao)));
    expect(media(jr.map((c) => c.tecnica))).toBeLessThan(media(pl.map((c) => c.tecnica)));
    expect(media(pl.map((c) => c.tecnica))).toBeLessThan(media(sr.map((c) => c.tecnica)));
  });

  it('vaga mal paga afasta quem pede mais (e costuma ser mais técnico)', () => {
    const baixa = amostra('pleno', '5000.00');
    const alta = amostra('pleno', '9000.00');
    expect(baixa.length).toBeLessThan(alta.length);
    for (const c of baixa) expect(c.pretensaoMinima).toBeLessThanOrEqual(r('5000.00') * 1.15);
    expect(media(baixa.map((c) => c.tecnica))).toBeLessThan(media(alta.map((c) => c.tecnica)));
  });

  it('mesma seed, mesmo candidato', () => {
    const { rh, vaga } = comVaga();
    expect(gerarCandidato(rh, vaga, '2026-01-06', ctx, 9)).toEqual(gerarCandidato(rh, vaga, '2026-01-06', ctx, 9));
  });
});

describe('entrevista', () => {
  it('cada pergunta dá uma pista do atributo escondido', () => {
    const rh = comCandidato({ tecnica: 80, comportamento: 30, interesse: 55 });
    const { rh: depois } = entrevistar(rh, 2, ['experiencia', 'cliente', 'motivacao'], semRuido, 1);
    const c = depois.candidatos[0]!;
    expect(c.situacao).toBe('entrevistado');
    expect(c.respostas.map((x) => [x.pergunta, x.impressao])).toEqual([
      ['experiencia', 'bom'],
      ['cliente', 'fraco'],
      ['motivacao', 'medio'],
    ]);
    const exp = config.perguntas.find((p) => p.id === 'experiencia')!;
    expect(exp.respostas.bom).toContain(c.respostas[0]!.resposta);
  });

  it('até 3 perguntas por entrevista, 2 entrevistas e sem repetir pergunta', () => {
    const rh = comCandidato();
    expect(() => entrevistar(rh, 2, ['experiencia', 'cliente', 'prazo', 'motivacao'], ctx, 1)).toThrow();
    const primeira = entrevistar(rh, 2, ['experiencia', 'cliente', 'prazo'], ctx, 1).rh;
    expect(() => entrevistar(primeira, 2, ['experiencia'], ctx, 1)).toThrow(/já feita/);
    const segunda = entrevistar(primeira, 2, ['motivacao', 'pretensao'], ctx, 1).rh;
    expect(segunda.candidatos[0]!.respostas).toHaveLength(5);
    expect(() => entrevistar(segunda, 2, ['experiencia'], ctx, 1)).toThrow(/duas entrevistas/);
  });

  it('a flexibilidade mede a folga entre a pretensão e o mínimo aceito', () => {
    expect(flexibilidade(candidato({ pretensao: r('10000.00'), pretensaoMinima: r('9700.00') }), config)).toBe(0);
    expect(flexibilidade(candidato({ pretensao: r('10000.00'), pretensaoMinima: r('8800.00') }), config)).toBe(100);
  });
});

describe('proposta e contratação', () => {
  it('sem entrevista não há proposta', () => {
    expect(() => fazerProposta(comCandidato(), 2, r('7000.00'), '2026-01-07', 0, ctx)).toThrow(/entrevista/);
  });

  it('a partir do mínimo aceito, contrata e ocupa a mesa', () => {
    const { rh, resultado } = fazerProposta(entrevistado(), 2, r('6400.00'), '2026-01-07', 3, ctx);
    expect(resultado.tipo).toBe('aceitou');
    expect(rh.funcionarios).toEqual([
      expect.objectContaining({ id: 2, nome: 'Ana Silva', salario: r('6400.00'), admissao: '2026-01-07', estacao: 3, diasTrabalhados: 0 }),
    ]);
    expect(rh.vagas[0]).toMatchObject({ contratados: 1, situacao: 'preenchida' });
    expect(rh.candidatos[0]!.situacao).toBe('contratado');
  });

  it('perto do mínimo, o candidato faz contraproposta; aceitar contrata pelo valor pedido', () => {
    const r1 = fazerProposta(entrevistado(), 2, r('6000.00'), '2026-01-07', 0, ctx);
    expect(r1.resultado).toEqual({ tipo: 'contraproposta', valor: r('6400.00') });
    const r2 = aceitarContraproposta(r1.rh, 2, '2026-01-07', 0, ctx);
    expect(r2.funcionario.salario).toBe(r('6400.00'));
  });

  it('muito abaixo, recusa', () => {
    const { rh, resultado } = fazerProposta(entrevistado(), 2, r('5000.00'), '2026-01-07', 0, ctx);
    expect(resultado.tipo).toBe('recusou');
    expect(rh.candidatos[0]!.situacao).toBe('recusou');
  });

  it('quem está pouco interessado só aceita a pretensão cheia', () => {
    const c = candidato({ interesse: 20 });
    expect(salarioExigido(c, config)).toBe(r('7000.00'));
    expect(fazerProposta(entrevistado({ interesse: 20 }), 2, r('6400.00'), '2026-01-07', 0, ctx).resultado.tipo).toBe('contraproposta');
  });

  it('sem mesa livre não dá para contratar; vaga preenchida dispensa os outros', () => {
    expect(() => fazerProposta(entrevistado(), 2, r('7000.00'), '2026-01-07', null, ctx)).toThrow(/mesa/);
    const base = entrevistado({}, 1);
    const comOutro: EstadoRh = { ...base, candidatos: [...base.candidatos, candidato({ id: 3, nome: 'Bruno Lima' })] };
    const { rh } = fazerProposta(comOutro, 2, r('7000.00'), '2026-01-07', 0, ctx);
    expect(rh.candidatos.find((c) => c.id === 3)!.situacao).toBe('dispensado');
  });

  it('procura a primeira mesa livre', () => {
    const f = (estacao: number) => ({ estacao }) as Funcionario;
    expect(estacaoLivre({ ...criarRh(), funcionarios: [f(0), f(2)] }, 3)).toBe(1);
    expect(estacaoLivre({ ...criarRh(), funcionarios: [f(0), f(1)] }, 2)).toBeNull();
  });
});

describe('trabalho do funcionário', () => {
  const funcionario = (parcial: Partial<Funcionario> = {}): Funcionario => ({
    id: 1,
    nome: 'Ana',
    nivel: 'pleno',
    cargo: 'Dev',
    salario: r('6500.00'),
    admissao: '2026-01-05',
    estacao: 0,
    visual: 0,
    tecnica: 60,
    comportamento: 50,
    diasTrabalhados: 20,
    experiencia: null,
    ferias: [],
    ocorrencias: [],
    minutosExtras: 0,
    propostaExterna: null,
    semPropostaAte: null,
    semAcordoAte: null,
    ...parcial,
  });

  it('pleno médio rende 315 min por dia; nos primeiros 10 dias, 60%', () => {
    // 300 × (0,75 + 0,5 × 0,6) × (0,9 + 0,2 × 0,5) = 315
    expect(producaoDiaria(funcionario(), config)).toBe(315);
    expect(producaoDiaria(funcionario({ diasTrabalhados: 3 }), config)).toBe(189);
  });

  it('sênior técnico rende mais que júnior fraco', () => {
    const sr = producaoDiaria(funcionario({ nivel: 'senior', tecnica: 90, comportamento: 80 }), config);
    const jr = producaoDiaria(funcionario({ nivel: 'junior', tecnica: 30, comportamento: 50 }), config);
    expect(sr).toBeGreaterThan(2 * jr);
  });
});
