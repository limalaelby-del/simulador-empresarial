import { describe, expect, it } from 'vitest';
import { criarEstadoInicial, VERSAO_SAVE_ATUAL } from '../../src/core/estado/estado';
import { carregarSave, serializarSave } from '../../src/core/estado/save';
import { processarPeriodo } from '../../src/core/empresa/empresa';
import { contexto, estadoComEmpresa } from '../ajuda/contexto';

describe('save', () => {
  it('estado inicial começa em 01/01/2026, velocidade 1x, sem posição', () => {
    const estado = criarEstadoInicial(99);
    expect(estado.versaoSave).toBe(VERSAO_SAVE_ATUAL);
    expect(estado.tempo).toEqual({ data: '2026-01-01', fracaoDia: 0, velocidade: 1 });
    expect(estado.mundo.jogador).toBeNull();
    expect(estado.seed).toBe(99);
  });

  it('salvar e carregar devolve o mesmo estado', () => {
    const estado = {
      ...criarEstadoInicial(7),
      tempo: { data: '2026-03-10', fracaoDia: 0.42, velocidade: 2 as const },
      mundo: { jogador: { x: 150.5, y: 140, direcao: 'esquerda' as const } },
    };
    const r = carregarSave(serializarSave(estado));
    expect(r).toEqual({ ok: true, estado });
  });

  it('recusa JSON quebrado sem lançar exceção', () => {
    expect(carregarSave('{ quebrado')).toEqual({ ok: false, erro: 'o arquivo de save não é um JSON válido' });
  });

  it('recusa save de versão mais nova', () => {
    const texto = JSON.stringify({ ...criarEstadoInicial(1), versaoSave: VERSAO_SAVE_ATUAL + 1 });
    const r = carregarSave(texto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/versão mais nova/);
  });

  it.each([
    ['data inválida', (e: Record<string, any>) => ({ ...e, tempo: { ...e.tempo, data: '2026-02-30' } })],
    ['velocidade inválida', (e: Record<string, any>) => ({ ...e, tempo: { ...e.tempo, velocidade: 3 } })],
    ['fração fora do intervalo', (e: Record<string, any>) => ({ ...e, tempo: { ...e.tempo, fracaoDia: 1 } })],
    ['posição inválida', (e: Record<string, any>) => ({ ...e, mundo: { jogador: { x: 'a', y: 1, direcao: 'cima' } } })],
    ['direção inválida', (e: Record<string, any>) => ({ ...e, mundo: { jogador: { x: 1, y: 1, direcao: 'norte' } } })],
    ['sem versão', (e: Record<string, any>) => ({ ...e, versaoSave: undefined })],
  ])('recusa save com %s', (_nome, alterar) => {
    const texto = JSON.stringify(alterar(criarEstadoInicial(1) as unknown as Record<string, any>));
    expect(carregarSave(texto).ok).toBe(false);
  });
});

describe('save com empresa', () => {
  it('migra o save da versão 1: abre sem empresa, na tela de criação', () => {
    const { empresa: _sem, ...v1 } = { ...criarEstadoInicial(5), versaoSave: 1 };
    const r = carregarSave(JSON.stringify(v1));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.estado.versaoSave).toBe(VERSAO_SAVE_ATUAL);
      expect(r.estado.empresa).toBeNull();
    }
  });

  it('migra o save da versão 2: a empresa ganha o comercial e o histórico fiscal', () => {
    const { empresa } = processarPeriodo(estadoComEmpresa(3).empresa!, '2026-01-01', '2026-03-15', contexto);
    const { comercial: _c, fiscal: _f, rh: _r, ...empresaV2 } = empresa;
    const v2 = { ...estadoComEmpresa(3), versaoSave: 2, tempo: { data: '2026-03-15', fracaoDia: 0, velocidade: 1 }, empresa: empresaV2 };
    const r = carregarSave(JSON.stringify(v2));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const e = r.estado.empresa!;
      expect(r.estado.versaoSave).toBe(VERSAO_SAVE_ATUAL);
      expect(e.rh).toEqual({ vagas: [], candidatos: [], funcionarios: [], folhas: [], desligamentos: [], proximoId: 1, horasExtrasPorDia: 0, decimos: [], valesTransporte: [] });
      expect(e.comercial).toMatchObject({ reputacao: 50, oportunidades: [], projetos: [], notas: [], proximaOportunidadeEm: '2026-03-15' });
      expect(e.fiscal.map((a) => [a.competencia, a.receita, a.das])).toEqual([
        ['2026-01', 0, 0],
        ['2026-02', 0, 0],
      ]);
      expect(e.saldo).toBe(empresa.saldo);
    }
  });

  it('migra o save da versão 4: o RH ganha a lista de desligamentos', () => {
    const atual = estadoComEmpresa(3);
    const { desligamentos: _d, ...rhV4 } = atual.empresa!.rh;
    const v4 = { ...atual, versaoSave: 4, empresa: { ...atual.empresa!, rh: rhV4 } };
    const r = carregarSave(JSON.stringify(v4));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.estado.versaoSave).toBe(VERSAO_SAVE_ATUAL);
      expect(r.estado.empresa!.rh.desligamentos).toEqual([]);
    }
  });

  it('migra o save da versão 5: funcionários sem experiência, férias nem ocorrências; aviso em curso é da empresa', () => {
    const atual = estadoComEmpresa(3);
    const antigo = {
      id: 7,
      nome: 'Rui Costa',
      nivel: 'junior',
      cargo: 'Dev',
      salario: 350000,
      admissao: '2026-01-05',
      estacao: 0,
      visual: 1,
      tecnica: 50,
      comportamento: 50,
      diasTrabalhados: 10,
      aviso: { comunicadoEm: '2026-02-02', ultimoDia: '2026-03-04', diasIndenizados: 0 },
    };
    const { horasExtrasPorDia: _h, decimos: _d, valesTransporte: _v, ...rhV5 } = atual.empresa!.rh;
    const v5 = { ...atual, versaoSave: 5, empresa: { ...atual.empresa!, rh: { ...rhV5, funcionarios: [antigo] } } };
    const r = carregarSave(JSON.stringify(v5));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const rh = r.estado.empresa!.rh;
      expect(rh).toMatchObject({ horasExtrasPorDia: 0, decimos: [], valesTransporte: [] });
      expect(rh.funcionarios[0]).toEqual({
        ...antigo,
        aviso: { ...antigo.aviso, modalidade: 'sem_justa_causa' },
        experiencia: null,
        ferias: [],
        ocorrencias: [],
        minutosExtras: 0,
        propostaExterna: null,
        semPropostaAte: null,
        semAcordoAte: null,
      });
    }
  });

  it('rejeita ocorrência ou férias inválidas', () => {
    const { empresa } = processarPeriodo(estadoComEmpresa(3).empresa!, '2026-01-01', '2026-01-10', contexto);
    const f = {
      id: 7, nome: 'Rui', nivel: 'junior', cargo: 'Dev', salario: 350000, admissao: '2026-01-05', estacao: 0, visual: 1,
      tecnica: 50, comportamento: 50, diasTrabalhados: 1, experiencia: null, ferias: [], ocorrencias: [], minutosExtras: 0,
      propostaExterna: null, semPropostaAte: null, semAcordoAte: null,
    };
    const com = (x: object) => serializarSave({ ...estadoComEmpresa(3), empresa: { ...empresa, rh: { ...empresa.rh, funcionarios: [{ ...f, ...x }] } } } as never);
    expect(carregarSave(com({})).ok).toBe(true);
    expect(carregarSave(com({ ocorrencias: [{ id: 1, tipo: 'sumiu', data: '2026-01-06' }] }))).toEqual({ ok: false, erro: 'ocorrência inválida' });
    expect(carregarSave(com({ ferias: [{ id: 1, periodo: 0, inicio: '2027-02-01', dias: 30, abono: 0, diasEmDobro: 0, pagamento: '2027-01-29', recibo: {} }] }))).toEqual({
      ok: false,
      erro: 'recibo de férias inválido',
    });
    expect(carregarSave(com({ experiencia: { termino: 'ontem', prorrogacao: null, encerrarNoTermino: false } }))).toEqual({ ok: false, erro: 'contrato de experiência inválido' });
  });

  it('salva e carrega a empresa com extrato e contas', () => {
    const { empresa } = processarPeriodo(estadoComEmpresa(3).empresa!, '2026-01-01', '2026-03-15', contexto);
    const estado = { ...estadoComEmpresa(3), empresa };
    expect(carregarSave(serializarSave(estado))).toEqual({ ok: true, estado });
  });

  it.each([
    ['saldo com fração de centavo', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, saldo: 10.5 } })],
    ['sem dados', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, dados: null } })],
    ['competência inválida', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, ultimaCompetenciaGerada: '2026-13' } })],
    ['lançamento quebrado', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, extrato: [{ valor: 'x' }] } })],
    ['sem comercial', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, comercial: undefined } })],
    ['reputação fora da escala', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, comercial: { ...e.empresa.comercial, reputacao: 150 } } })],
    ['nota quebrada', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, comercial: { ...e.empresa.comercial, notas: [{ numero: 1, valor: 1.5 }] } } })],
    ['sem RH', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, rh: undefined } })],
    ['funcionário com salário quebrado', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, rh: { ...e.empresa.rh, funcionarios: [{ id: 1, salario: 'x' }] } } })],
    ['sem lista de desligamentos', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, rh: { ...e.empresa.rh, desligamentos: undefined } } })],
    ['desligamento sem cálculo', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, rh: { ...e.empresa.rh, desligamentos: [{ funcionario: {}, comunicadoEm: '2026-03-02', modalidade: 'sem_justa_causa' }] } } })],
    ['sem histórico fiscal', (e: Record<string, any>) => ({ ...e, empresa: { ...e.empresa, fiscal: null } })],
  ])('recusa empresa com %s', (_nome, estragar) => {
    expect(carregarSave(JSON.stringify(estragar(estadoComEmpresa(1)))).ok).toBe(false);
  });
});
