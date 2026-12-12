import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAVE_HORA_SAVE, CHAVE_SAVE, ControladorJogo, type EstadoNuvem } from '../../src/app/controlador';
import { CHAVE_SINCRONIZADO, EnvioParaConta, decidirSincronizacao, ligarSaveNaConta, type SituacaoLocal } from '../../src/app/saveNaConta';
import { criarEstadoInicial } from '../../src/core/estado/estado';
import { serializarSave } from '../../src/core/estado/save';
import { ArmazenamentoMemoria } from '../../src/persistencia/armazenamento';
import { codificarSave, decodificarSave } from '../../src/persistencia/codigoSave';
import { SemPermissaoNaNuvem, conectarNuvem, type Nuvem } from '../../src/persistencia/nuvem';
import { calendario, contexto, estadoComEmpresa } from '../ajuda/contexto';

const CAMINHO = 'data/users/u1/autosave';

/** Conta Claude falsa: o banco guarda documentos num Map. */
function contaFalsa(opcoes: { pode?: boolean | null; recusarGravacao?: boolean } = {}) {
  const docs = new Map<string, Record<string, unknown>>();
  const db = {
    doc: (caminho: string) => ({
      get: async () => ({ exists: docs.has(caminho), data: () => docs.get(caminho), metadata: { fromCache: false } }),
      set: async (dados: Record<string, unknown>) => {
        if (opcoes.recusarGravacao) throw { code: 'invalid_argument', message: 'sem permissão' };
        docs.set(caminho, dados);
      },
    }),
  };
  const user = { id: async () => 'u1', can: async () => (opcoes.pode === undefined ? true : opcoes.pode) };
  const claude = { use: async (nome: string) => (nome === 'db' ? db : nome === 'user' ? user : null) };
  vi.stubGlobal('window', { claude, addEventListener: () => {} });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {} });
  return docs;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function local(parcial: Partial<SituacaoLocal>): SituacaoLocal {
  return { texto: 'A', salvoEm: '2026-12-12T10:00:00.000Z', sincronizadoEm: null, temEmpresa: true, ...parcial };
}

describe('decisão entre o save da conta e o do navegador', () => {
  const remoto = (texto: string, salvoEm: string) => ({ texto, salvoEm });
  it('conta vazia: envia o daqui; iguais: nada a fazer', () => {
    expect(decidirSincronizacao(local({}), null)).toBe('enviar_local');
    expect(decidirSincronizacao(local({ texto: null }), null)).toBe('nada');
    expect(decidirSincronizacao(local({}), remoto('A', '2026-12-13T00:00:00.000Z'))).toBe('nada');
  });
  it('navegador onde nunca se jogou traz o da conta; save antigo com empresa pergunta', () => {
    expect(decidirSincronizacao(local({ salvoEm: null, temEmpresa: false }), remoto('B', '2026-01-01T00:00:00.000Z'))).toBe('carregar_remoto');
    expect(decidirSincronizacao(local({ salvoEm: null, temEmpresa: true }), remoto('B', '2026-01-01T00:00:00.000Z'))).toBe('perguntar');
  });
  it('o mais recente vence quando só um lado mudou', () => {
    expect(decidirSincronizacao(local({}), remoto('B', '2026-12-12T09:00:00.000Z'))).toBe('enviar_local');
    // Jogou no celular depois; aqui nada mudou desde a última sincronização.
    const parado = local({ sincronizadoEm: '2026-12-12T10:00:00.000Z' });
    expect(decidirSincronizacao(parado, remoto('B', '2026-12-12T15:00:00.000Z'))).toBe('carregar_remoto');
  });
  it('os dois mudaram: pergunta (inclusive depois de "novo jogo" com save mais novo na conta)', () => {
    const mudou = local({ sincronizadoEm: '2026-12-12T08:00:00.000Z' });
    expect(decidirSincronizacao(mudou, remoto('B', '2026-12-12T15:00:00.000Z'))).toBe('perguntar');
  });
});

describe('código do save', () => {
  it('ida e volta preserva o texto, compacta e aceita quebras de linha no meio', async () => {
    const texto = serializarSave(estadoComEmpresa(7));
    const codigo = await codificarSave(texto);
    expect(codigo.startsWith('SE1:')).toBe(true);
    expect(codigo.length).toBeLessThan(texto.length);
    const comQuebras = codigo.slice(0, 30) + '\n  ' + codigo.slice(30);
    expect(await decodificarSave(comQuebras)).toBe(texto);
    expect(await decodificarSave(await codificarSave('ação €'))).toBe('ação €');
  });
  it('recusa código de outro lugar ou cortado', async () => {
    await expect(decodificarSave('{"versao":4}')).rejects.toThrow(/código de save/);
    const codigo = await codificarSave(serializarSave(estadoComEmpresa(7)));
    await expect(decodificarSave(codigo.slice(0, codigo.length / 2))).rejects.toThrow(/incompleto/);
  });
});

describe('envio para a conta', () => {
  function nuvemFalsa(falha?: Error) {
    const enviados: string[] = [];
    const nuvem: Nuvem = {
      ler: async () => null,
      gravar: async (texto) => {
        if (falha) throw falha;
        enviados.push(texto);
      },
    };
    return { nuvem, enviados };
  }

  it('envia logo o primeiro, junta os seguintes num envio a cada intervalo e não repete texto igual', async () => {
    vi.useFakeTimers();
    const { nuvem, enviados } = nuvemFalsa();
    const estados: EstadoNuvem[] = [];
    const armazenamento = new ArmazenamentoMemoria();
    const envio = new EnvioParaConta(nuvem, armazenamento, (e) => estados.push(e), 20_000);
    envio.receber('t1', 'h1');
    await vi.advanceTimersByTimeAsync(0);
    expect(enviados).toEqual(['t1']);
    envio.receber('t2', 'h2');
    envio.receber('t3', 'h3');
    await vi.advanceTimersByTimeAsync(19_000);
    expect(enviados).toEqual(['t1']);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(enviados).toEqual(['t1', 't3']);
    expect(await armazenamento.ler(CHAVE_SINCRONIZADO)).toBe('h3');
    envio.receber('t3', 'h4');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(enviados).toEqual(['t1', 't3']);
    envio.receber('t4', 'h5');
    await envio.enviarJa();
    expect(enviados).toEqual(['t1', 't3', 't4']);
    expect(estados.at(-1)!.situacao).toBe('ativa');
  });

  it('sem permissão para gravar: para de tentar e avisa', async () => {
    const { nuvem } = nuvemFalsa(new SemPermissaoNaNuvem('x'));
    const estados: EstadoNuvem[] = [];
    const envio = new EnvioParaConta(nuvem, new ArmazenamentoMemoria(), (e) => estados.push(e), 0);
    envio.receber('t1', 'h1');
    await envio.enviarJa();
    expect(estados.at(-1)!.situacao).toBe('sem_permissao');
  });
});

describe('controlador e o save na conta', () => {
  it('registra a hora só com jogo em andamento e repassa o save ao espelho', async () => {
    const armazenamento = new ArmazenamentoMemoria();
    const novo = new ControladorJogo(criarEstadoInicial(1), calendario, armazenamento, contexto);
    const espelhados: string[] = [];
    novo.definirEspelho((texto) => espelhados.push(texto));
    await novo.salvar();
    expect(await armazenamento.ler(CHAVE_HORA_SAVE)).toBeNull();
    expect(espelhados).toEqual([]);

    const comEmpresa = new ControladorJogo(estadoComEmpresa(1), calendario, armazenamento, contexto);
    comEmpresa.definirEspelho((texto) => espelhados.push(texto));
    await comEmpresa.salvar();
    expect(await armazenamento.ler(CHAVE_HORA_SAVE)).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(espelhados).toHaveLength(1);
  });

  it('substituir o save grava o novo jogo e recusa texto inválido', async () => {
    const armazenamento = new ArmazenamentoMemoria();
    const controlador = new ControladorJogo(criarEstadoInicial(1), calendario, armazenamento, contexto);
    await expect(controlador.substituirSave('lixo', 'h')).rejects.toThrow();
    const outro = serializarSave(estadoComEmpresa(9));
    await controlador.substituirSave(outro, '2026-12-12T10:00:00.000Z');
    expect(await armazenamento.ler(CHAVE_SAVE)).toBe(outro);
    expect(await armazenamento.ler(CHAVE_HORA_SAVE)).toBe('2026-12-12T10:00:00.000Z');
    // Depois de substituir, a cena antiga não grava mais por cima.
    await controlador.salvar();
    expect(await armazenamento.ler(CHAVE_SAVE)).toBe(outro);
  });
});

describe('ligar o save na conta ao abrir o jogo', () => {
  async function jogoLocal(comEmpresa: boolean) {
    const armazenamento = new ArmazenamentoMemoria();
    const estado = comEmpresa ? estadoComEmpresa(1) : criarEstadoInicial(1);
    const controlador = new ControladorJogo(estado, calendario, armazenamento, contexto);
    await controlador.salvar();
    return { armazenamento, controlador };
  }

  it('fora do Claude a conta fica indisponível', async () => {
    expect(await conectarNuvem(100, 50)).toEqual({ tipo: 'indisponivel' });
  });

  it('conta vazia: envia o jogo deste navegador', async () => {
    const docs = contaFalsa();
    const { armazenamento, controlador } = await jogoLocal(true);
    await ligarSaveNaConta(controlador, armazenamento, () => {});
    const doc = docs.get(CAMINHO)!;
    expect(await decodificarSave(doc.codigo as string)).toBe(await armazenamento.ler(CHAVE_SAVE));
    expect(doc.salvoEm).toBe(await armazenamento.ler(CHAVE_HORA_SAVE));
    expect(controlador.obterInstantaneo().nuvem.situacao).toBe('ativa');
  });

  it('navegador novo: traz o jogo da conta e recarrega', async () => {
    const docs = contaFalsa();
    const textoDaConta = serializarSave(estadoComEmpresa(5));
    docs.set(CAMINHO, { codigo: await codificarSave(textoDaConta), salvoEm: '2026-12-01T10:00:00.000Z', formato: 1 });
    const { armazenamento, controlador } = await jogoLocal(false);
    const recarregar = vi.fn();
    await ligarSaveNaConta(controlador, armazenamento, recarregar);
    expect(recarregar).toHaveBeenCalledOnce();
    expect(await armazenamento.ler(CHAVE_SAVE)).toBe(textoDaConta);
    expect(await armazenamento.ler(CHAVE_SINCRONIZADO)).toBe('2026-12-01T10:00:00.000Z');
  });

  it('jogos diferentes nos dois lados: pausa e pergunta; continuar daqui envia para a conta', async () => {
    const docs = contaFalsa();
    docs.set(CAMINHO, { codigo: await codificarSave(serializarSave(estadoComEmpresa(5))), salvoEm: '2099-01-01T00:00:00.000Z', formato: 1 });
    const { armazenamento, controlador } = await jogoLocal(true);
    controlador.definirVelocidade(2);
    await ligarSaveNaConta(controlador, armazenamento, () => {});
    const escolha = controlador.obterInstantaneo().escolhaDeSave!;
    expect(escolha.daConta.empresa).toBe('Pixel');
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(0);
    expect(controlador.entradaDoJogadorAtiva()).toBe(false);
    escolha.continuarDesteNavegador();
    await vi.waitFor(async () =>
      expect(await decodificarSave(docs.get(CAMINHO)!.codigo as string)).toBe(await armazenamento.ler(CHAVE_SAVE)),
    );
    expect(controlador.obterInstantaneo().escolhaDeSave).toBeNull();
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(2);
  });

  it('quem não pode gravar (link público) fica só com o navegador', async () => {
    contaFalsa({ pode: false });
    const { armazenamento, controlador } = await jogoLocal(true);
    await ligarSaveNaConta(controlador, armazenamento, () => {});
    expect(controlador.obterInstantaneo().nuvem.situacao).toBe('sem_permissao');
  });

  it('se a plataforma recusar a gravação, avisa que não há permissão', async () => {
    contaFalsa({ pode: null, recusarGravacao: true });
    const { armazenamento, controlador } = await jogoLocal(true);
    await ligarSaveNaConta(controlador, armazenamento, () => {});
    expect(controlador.obterInstantaneo().nuvem.situacao).toBe('sem_permissao');
  });
});
