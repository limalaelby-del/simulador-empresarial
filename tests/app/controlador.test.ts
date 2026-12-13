import { describe, expect, it } from 'vitest';
import { CHAVE_SAVE, ControladorJogo } from '../../src/app/controlador';
import { criarEstadoInicial } from '../../src/core/estado/estado';
import { calendario, contexto, dadosDeExemplo, estadoComEmpresa } from '../ajuda/contexto';
import { carregarSave } from '../../src/core/estado/save';
import type { CalendarioExpediente } from '../../src/core/tempo/relogio';
import { ArmazenamentoMemoria } from '../../src/persistencia/armazenamento';

const sempreExpediente: CalendarioExpediente = { ehDiaDeExpediente: () => true };
const objeto = { id: '4,3', titulo: 'Seu computador', texto: '...' };

function criar() {
  const armazenamento = new ArmazenamentoMemoria();
  const controlador = new ControladorJogo(estadoComEmpresa(1), sempreExpediente, armazenamento, contexto);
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
    const controlador = new ControladorJogo(estadoComEmpresa(1), sempreExpediente, armazenamento, contexto);
    await controlador.salvar();
    expect(controlador.obterInstantaneo().erroAoSalvar).toBe('disco cheio');
    controlador.passo(100);
    expect(controlador.obterEstado().tempo.fracaoDia).toBeGreaterThan(0);
  });
});

describe('controlador com a empresa', () => {
  function semEmpresa() {
    const armazenamento = new ArmazenamentoMemoria();
    const controlador = new ControladorJogo(criarEstadoInicial(1), calendario, armazenamento, contexto);
    return { controlador, armazenamento };
  }

  it('o relógio fica parado até a empresa ser criada', () => {
    const { controlador } = semEmpresa();
    controlador.passo(200);
    controlador.definirVelocidade(4);
    expect(controlador.obterEstado().tempo.fracaoDia).toBe(0);
    expect(controlador.entradaDoJogadorAtiva()).toBe(false);
  });

  it('criar a empresa liga o relógio e salva', async () => {
    const { controlador, armazenamento } = semEmpresa();
    controlador.criarEmpresa(dadosDeExemplo());
    controlador.passo(200);
    expect(controlador.obterEstado().tempo.fracaoDia).toBeGreaterThan(0);
    expect(controlador.obterInstantaneo().empresa?.saldo).toBe(9_820_000);
    await controlador.salvar();
    expect((await lerSalvo(armazenamento)).empresa?.dados.nomeFantasia).toBe('Pixel');
  });

  it('dados inválidos não criam a empresa', () => {
    const { controlador } = semEmpresa();
    expect(() => controlador.criarEmpresa(dadosDeExemplo({ razaoSocial: '' }))).toThrow();
    expect(controlador.obterEstado().empresa).toBeNull();
  });

  it('o fechamento do mês pausa o jogo e continuar retoma a velocidade', () => {
    const { controlador } = semEmpresa();
    controlador.criarEmpresa(dadosDeExemplo());
    controlador.definirVelocidade(4);
    for (let i = 0; i < 2000 && !controlador.obterInstantaneo().fechamento; i++) controlador.passo(250);
    const { fechamento, tempo } = controlador.obterInstantaneo();
    expect(fechamento?.competencia).toBe('2026-01');
    expect(tempo.data).toBe('2026-02-01');
    expect(tempo.velocidade).toBe(0);
    controlador.fecharFechamento();
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(4);
  });

  it('pagamentos viram notificações', () => {
    const { controlador } = semEmpresa();
    controlador.criarEmpresa(dadosDeExemplo());
    controlador.definirVelocidade(4);
    for (let i = 0; i < 2000 && controlador.obterEstado().tempo.data < '2026-01-31'; i++) controlador.passo(250);
    const textos = controlador.obterInstantaneo().notificacoes.map((n) => n.texto);
    expect(textos.some((t) => t.startsWith('Pago: Pró-labore 01/2026'))).toBe(true);
  });

  it('conta no vermelho pausa o jogo e mostra um alerta', () => {
    const armazenamento = new ArmazenamentoMemoria();
    const controlador = new ControladorJogo(criarEstadoInicial(1), calendario, armazenamento, contexto);
    controlador.criarEmpresa(dadosDeExemplo({ capitalInicial: 5_000_000 }));
    controlador.definirVelocidade(4);
    for (let i = 0; i < 20_000; i++) {
      if (controlador.obterInstantaneo().fechamento) controlador.fecharFechamento();
      if ((controlador.obterEstado().empresa?.saldo ?? 0) < 0) break;
      controlador.passo(250);
    }
    if (controlador.obterInstantaneo().fechamento) controlador.fecharFechamento();
    expect(controlador.obterEstado().empresa!.saldo).toBeLessThan(0);
    expect(controlador.obterInstantaneo().tempo.velocidade).toBe(0);
    expect(controlador.obterInstantaneo().notificacoes.some((n) => n.tipo === 'alerta')).toBe(true);
  });

  it('alterar o pró-labore abaixo do mínimo é recusado', () => {
    const { controlador } = semEmpresa();
    controlador.criarEmpresa(dadosDeExemplo());
    expect(() => controlador.alterarProLabore(100_000)).toThrow(RangeError);
    controlador.alterarProLabore(600_000);
    expect(controlador.obterEstado().empresa!.dados.proLabore).toBe(600_000);
  });

  it('clientes chegam pela recepção, avisam e o jogador fecha contrato', async () => {
    const armazenamento = new ArmazenamentoMemoria();
    const controlador = new ControladorJogo(criarEstadoInicial(1), calendario, armazenamento, contexto);
    controlador.criarEmpresa(dadosDeExemplo());
    controlador.definirVelocidade(4);
    for (let i = 0; i < 5000 && controlador.obterEstado().empresa!.comercial.oportunidades.length === 0; i++) controlador.passo(250);
    const empresa = controlador.obterEstado().empresa!;
    expect(empresa.comercial.oportunidades).toHaveLength(1);
    expect(controlador.obterInstantaneo().notificacoes.some((n) => n.texto.startsWith('Novo cliente:'))).toBe(true);
    expect(controlador.obterEstado().rng).not.toBe(criarEstadoInicial(1).rng);

    const o = empresa.comercial.oportunidades[0]!;
    expect(controlador.responderProposta(o.id, o.valorSugerido)).toEqual({ aceita: true, projeto: expect.anything() });
    const depois = controlador.obterEstado().empresa!;
    expect(depois.comercial.projetos).toHaveLength(1);
    expect(controlador.obterInstantaneo().notificacoes.at(-1)!.texto).toMatch(/^Contrato fechado com/);
    await controlador.salvar();
    expect((await lerSalvo(armazenamento)).empresa!.comercial.projetos).toHaveLength(1);
  });

  it('pedir mais que o cliente aceita faz ele desistir; recusar tira o pedido', () => {
    const controlador = new ControladorJogo(criarEstadoInicial(1), calendario, new ArmazenamentoMemoria(), contexto);
    controlador.criarEmpresa(dadosDeExemplo());
    controlador.definirVelocidade(4);
    for (let i = 0; i < 20_000 && controlador.obterEstado().empresa!.comercial.oportunidades.length < 2; i++) {
      if (controlador.obterInstantaneo().fechamento) controlador.fecharFechamento();
      controlador.passo(250);
    }
    const [a, b] = controlador.obterEstado().empresa!.comercial.oportunidades;
    expect(controlador.responderProposta(a!.id, a!.valorMaximo + 1)).toEqual({ aceita: false });
    controlador.recusarProposta(b!.id);
    const c = controlador.obterEstado().empresa!.comercial;
    expect(c.oportunidades.map((o) => o.id)).not.toContain(a!.id);
    expect(c.oportunidades.map((o) => o.id)).not.toContain(b!.id);
    expect(c.projetos).toEqual([]);
  });

  it('publica vaga, recebe currículos, entrevista e contrata; o funcionário aparece no dia útil seguinte', async () => {
    const armazenamento = new ArmazenamentoMemoria();
    const controlador = new ControladorJogo(criarEstadoInicial(1), calendario, armazenamento, contexto);
    controlador.criarEmpresa(dadosDeExemplo());
    const saldoAntes = controlador.obterEstado().empresa!.saldo;
    controlador.publicarVaga({ nivel: 'pleno', salario: 650_000, quantidade: 1 });
    const comVaga = controlador.obterEstado().empresa!;
    expect(comVaga.rh.vagas).toHaveLength(1);
    expect(saldoAntes - comVaga.saldo).toBe(30_000);

    controlador.definirVelocidade(4);
    for (let i = 0; i < 20_000 && controlador.obterEstado().empresa!.rh.candidatos.length === 0; i++) {
      if (controlador.obterInstantaneo().fechamento) controlador.fecharFechamento();
      controlador.passo(250);
    }
    expect(controlador.obterInstantaneo().notificacoes.some((n) => n.texto.startsWith('Novo currículo'))).toBe(true);
    const candidato = controlador.obterEstado().empresa!.rh.candidatos[0]!;

    expect(() => controlador.proporSalario(candidato.id, candidato.pretensao)).toThrow(/entrevist/i);
    controlador.entrevistar(candidato.id, ['experiencia', 'motivacao']);
    const entrevistado = controlador.obterEstado().empresa!.rh.candidatos[0]!;
    expect(entrevistado.situacao).toBe('entrevistado');
    expect(entrevistado.respostas).toHaveLength(2);

    // A pretensão declarada é sempre aceita (o mínimo escondido nunca passa dela).
    expect(controlador.proporSalario(candidato.id, candidato.pretensao).tipo).toBe('aceitou');
    const empresa = controlador.obterEstado().empresa!;
    expect(empresa.rh.funcionarios).toHaveLength(1);
    expect(empresa.rh.vagas[0]!.situacao).toBe('preenchida');
    expect(controlador.obterInstantaneo().notificacoes.at(-1)!.texto).toMatch(/foi contratado\(a\)/);
    expect(controlador.equipePresente()).toEqual([]); // ainda no dia da admissão

    const admissao = controlador.obterEstado().tempo.data;
    for (let i = 0; i < 20_000 && controlador.equipePresente().length === 0; i++) {
      if (controlador.obterInstantaneo().fechamento) controlador.fecharFechamento();
      controlador.passo(250);
    }
    expect(controlador.equipePresente().map((f) => f.nome)).toEqual([candidato.nome]);
    expect(controlador.obterEstado().tempo.data > admissao).toBe(true);
    await controlador.salvar();
    expect((await lerSalvo(armazenamento)).empresa!.rh.funcionarios).toHaveLength(1);

    // Desligamento na experiência: justa causa recusada; dispensa com aviso não se aplica;
    // encerrar a experiência antes do fim tira da mesa e cria as contas (com a indenização do art. 479).
    const id = empresa.rh.funcionarios[0]!.id;
    const sim = controlador.simularDesligamento(id);
    expect(sim.justaCausaPermitida).toBe(false);
    expect(sim.experiencia).not.toBeNull();
    expect(() => controlador.desligar(id, 'justa_causa', 'indenizado')).toThrow(/falta grave/);
    expect(() => controlador.desligar(id, 'sem_justa_causa', 'indenizado')).toThrow(/experiência/);
    expect(controlador.desligar(id, 'rescisao_antecipada_experiencia', 'indenizado').tipo).toBe('desligado');
    const depois = controlador.obterEstado().empresa!;
    expect(depois.rh.funcionarios).toEqual([]);
    expect(depois.rh.desligamentos).toHaveLength(1);
    expect(depois.contas.filter((c) => c.id.startsWith(`rescisao:${id}:`))).toHaveLength(2);
    expect(controlador.equipePresente()).toEqual([]);
    expect(controlador.obterInstantaneo().notificacoes.at(-1)!.texto).toMatch(/foi desligado\(a\)/);
    await controlador.salvar();
    expect((await lerSalvo(armazenamento)).empresa!.rh.desligamentos).toHaveLength(1);
  });

  it('ações de RH inválidas são recusadas sem mudar o estado', () => {
    const controlador = new ControladorJogo(criarEstadoInicial(1), calendario, new ArmazenamentoMemoria(), contexto);
    expect(() => controlador.publicarVaga({ nivel: 'pleno', salario: 650_000, quantidade: 1 })).toThrow();
    controlador.criarEmpresa(dadosDeExemplo());
    const antes = controlador.obterEstado().empresa!;
    expect(() => controlador.publicarVaga({ nivel: 'pleno', salario: 100, quantidade: 1 })).toThrow();
    expect(() => controlador.entrevistar(999, ['experiencia'])).toThrow();
    expect(controlador.obterEstado().empresa).toBe(antes);
  });
});

