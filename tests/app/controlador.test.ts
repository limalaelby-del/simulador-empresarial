import { describe, expect, it } from 'vitest';
import { CHAVE_SAVE, ControladorJogo } from '../../src/app/controlador';
import { criarEstadoInicial } from '../../src/core/estado/estado';
import { carregarSave } from '../../src/core/estado/save';
import type { CalendarioExpediente } from '../../src/core/tempo/relogio';
import { ArmazenamentoMemoria } from '../../src/persistencia/armazenamento';

const sempreExpediente: CalendarioExpediente = { ehDiaDeExpediente: () => true };
const objeto = { id: '4,3', titulo: 'Seu computador', texto: '...' };

function criar() {
  const armazenamento = new ArmazenamentoMemoria();
  const controlador = new ControladorJogo(criarEstadoInicial(1), sempreExpediente, armazenamento);
  return { controlador, armazenamento };
}

async function lerSalvo(armazenamento: ArmazenamentoMemoria) {
  const texto = await armazenamento.ler(CHAVE_SAVE);
  const r = carregarSave(texto!);
  if (!r.ok) throw new Error(r.erro);
  return r.estado;
}

describe('controlador do jogo', () => {
  it('o relógio anda a cada passo, limitado a 250 ms por passo', () => {
    const { controlador } = criar();
    controlador.passo(100);
    expect(controlador.obterEstado().tempo.fracaoDia).toBeCloseTo(100 / 15_000);
    controlador.passo(60_000); // aba voltou de segundo plano: não pula 4 dias
    expect(controlador.obterEstado().tempo.fracaoDia).toBeCloseTo(350 / 15_000);
  });

  it('abrir uma interação pausa o jogo e fechar retoma a velocidade anterior', () => {
    const { controlador } = criar();
    controlador.definirVelocidade(4);
    controlador.abrirInteracao(objeto);
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(0);
    expect(controlador.entradaDoJogadorAtiva()).toBe(false);
    const antes = controlador.obterEstado().tempo;
    controlador.passo(200);
    expect(controlador.obterEstado().tempo).toEqual(antes);
    controlador.fecharInteracao();
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(4);
    expect(controlador.entradaDoJogadorAtiva()).toBe(true);
  });

  it('se o jogador já tinha pausado, fechar a interação mantém a pausa', () => {
    const { controlador } = criar();
    controlador.definirVelocidade(0);
    controlador.abrirInteracao(objeto);
    controlador.fecharInteracao();
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(0);
  });

  it('com uma janela aberta, os botões de velocidade não fazem nada', () => {
    const { controlador } = criar();
    controlador.abrirInteracao(objeto);
    controlador.definirVelocidade(2);
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(0);
  });

  it('pausar e despausar volta à última velocidade usada', () => {
    const { controlador } = criar();
    controlador.definirVelocidade(2);
    controlador.alternarPausa();
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(0);
    controlador.alternarPausa();
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(2);
  });

  it('salva automaticamente quando começa um novo dia', async () => {
    const { controlador, armazenamento } = criar();
    for (let i = 0; i < 61; i++) controlador.passo(250); // 15,25 s → dia seguinte
    await controlador.salvarSeNecessario();
    expect((await lerSalvo(armazenamento)).tempo.data).toBe('2026-01-02');
    expect(controlador.obterInstantaneo().salvoEm).not.toBeNull();
  });

  it('a pausa automática não é gravada como pausa no save', async () => {
    const { controlador, armazenamento } = criar();
    controlador.definirVelocidade(2);
    controlador.abrirInteracao(objeto);
    await controlador.salvar();
    expect((await lerSalvo(armazenamento)).tempo.velocidade).toBe(2);
  });

  it('salva a posição do jogador quando ele se move', async () => {
    const { controlador, armazenamento } = criar();
    controlador.atualizarJogador({ x: 100, y: 120, direcao: 'direita' });
    await controlador.salvarSeNecessario();
    expect((await lerSalvo(armazenamento)).mundo.jogador).toEqual({ x: 100, y: 120, direcao: 'direita' });
  });

  it('avisa a interface quando a dica muda, mas não a cada quadro', () => {
    const { controlador } = criar();
    let avisos = 0;
    controlador.assinar(() => avisos++);
    controlador.definirDica(objeto);
    controlador.definirDica(objeto);
    controlador.definirDica({ ...objeto });
    expect(avisos).toBe(1);
    controlador.definirDica(null);
    expect(avisos).toBe(2);
  });

  it('novo jogo apaga o progresso', async () => {
    const { controlador, armazenamento } = criar();
    controlador.atualizarJogador({ x: 1, y: 2, direcao: 'cima' });
    for (let i = 0; i < 100; i++) controlador.passo(250);
    await controlador.novoJogo(555);
    const salvo = await lerSalvo(armazenamento);
    expect(salvo.tempo.data).toBe('2026-01-01');
    expect(salvo.mundo.jogador).toBeNull();
    expect(salvo.seed).toBe(555);
  });

  it('depois de novo jogo, a cena antiga não sobrescreve o save até recarregar', async () => {
    const { controlador, armazenamento } = criar();
    await controlador.novoJogo(9);
    controlador.atualizarJogador({ x: 300, y: 300, direcao: 'baixo' });
    await controlador.salvar();
    await controlador.salvarSeNecessario();
    const salvo = await lerSalvo(armazenamento);
    expect(salvo.mundo.jogador).toBeNull();
    expect(salvo.seed).toBe(9);
  });

  it('registra erro de gravação sem travar o jogo', async () => {
    const armazenamento = new ArmazenamentoMemoria();
    armazenamento.gravar = () => Promise.reject(new Error('disco cheio'));
    const controlador = new ControladorJogo(criarEstadoInicial(1), sempreExpediente, armazenamento);
    await controlador.salvar();
    expect(controlador.obterInstantaneo().erroAoSalvar).toBe('disco cheio');
    controlador.passo(100);
    expect(controlador.obterEstado().tempo.fracaoDia).toBeGreaterThan(0);
  });
});
