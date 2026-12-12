/**
 * Controlador do jogo (camada de aplicação).
 *
 * Mantém o estado, faz o relógio andar, aplica a pausa automática, salva
 * automaticamente e avisa a interface (React) e o mundo (Phaser) quando algo
 * muda. É a única porta de entrada para alterar o estado.
 */

import { CONFIG_TEMPO, type Velocidade } from '../core/config/jogo';
import { criarEstadoInicial, type EstadoJogador, type EstadoJogo } from '../core/estado/estado';
import { serializarSave } from '../core/estado/save';
import { avancarTempo, formatarHora, type CalendarioExpediente, type EstadoTempo } from '../core/tempo/relogio';
import type { Armazenamento, TipoArmazenamento } from '../persistencia/armazenamento';

export const CHAVE_SAVE = 'autosave';
export const CHAVE_SAVE_CORROMPIDO = 'autosave-corrompido';

export interface ObjetoInterativo {
  id: string;
  titulo: string;
  texto: string;
}

export interface Instantaneo {
  tempo: EstadoTempo;
  /** Objeto ao alcance do jogador (mostra a dica "E"). */
  dica: ObjetoInterativo | null;
  /** Objeto com a janela de interação aberta. */
  interacao: ObjetoInterativo | null;
  /** Hora real do último salvamento bem-sucedido. */
  salvoEm: Date | null;
  erroAoSalvar: string | null;
  tipoArmazenamento: TipoArmazenamento;
}

type Ouvinte = () => void;

const INTERVALO_SALVAR_POSICAO_MS = 5_000;

export class ControladorJogo {
  private estado: EstadoJogo;
  private instantaneo: Instantaneo;
  private readonly ouvintes = new Set<Ouvinte>();
  private dica: ObjetoInterativo | null = null;
  private interacao: ObjetoInterativo | null = null;
  /** Velocidade a restaurar ao sair da pausa automática (null = não há pausa automática). */
  private velocidadeAntesDaPausaAutomatica: Velocidade | null = null;
  /** Última velocidade diferente de zero, usada ao despausar. */
  private ultimaVelocidade: Velocidade = 1;
  private salvoEm: Date | null = null;
  private erroAoSalvar: string | null = null;
  private posicaoAlterada = false;
  private filaDeSalvamento: Promise<void> = Promise.resolve();
  private chaveExibida = '';
  /** Depois de "novo jogo", ignora a cena antiga até a página recarregar. */
  private reiniciando = false;

  constructor(
    estadoInicial: EstadoJogo,
    private readonly calendario: CalendarioExpediente,
    private readonly armazenamento: Armazenamento,
  ) {
    this.estado = estadoInicial;
    if (estadoInicial.tempo.velocidade !== 0) this.ultimaVelocidade = estadoInicial.tempo.velocidade;
    this.instantaneo = this.montarInstantaneo();
    this.chaveExibida = this.chaveDoRelogio();
  }

  // ---- assinatura (useSyncExternalStore) -------------------------------

  assinar = (ouvinte: Ouvinte): (() => void) => {
    this.ouvintes.add(ouvinte);
    return () => this.ouvintes.delete(ouvinte);
  };

  obterInstantaneo = (): Instantaneo => this.instantaneo;

  private montarInstantaneo(): Instantaneo {
    return {
      tempo: this.estado.tempo,
      dica: this.dica,
      interacao: this.interacao,
      salvoEm: this.salvoEm,
      erroAoSalvar: this.erroAoSalvar,
      tipoArmazenamento: this.armazenamento.tipo,
    };
  }

  private notificar(): void {
    this.instantaneo = this.montarInstantaneo();
    this.chaveExibida = this.chaveDoRelogio();
    for (const ouvinte of this.ouvintes) ouvinte();
  }

  private chaveDoRelogio(): string {
    return `${this.estado.tempo.data} ${formatarHora(this.estado.tempo.fracaoDia)} ${this.estado.tempo.velocidade}`;
  }

  // ---- leitura ----------------------------------------------------------

  obterEstado(): Readonly<EstadoJogo> {
    return this.estado;
  }

  entradaDoJogadorAtiva(): boolean {
    return this.interacao === null;
  }

  // ---- tempo ------------------------------------------------------------

  /** Avança o jogo por `msReais` de tempo real. Chamado a cada quadro. */
  passo(msReais: number): void {
    const ms = Math.min(Math.max(msReais, 0), CONFIG_TEMPO.msMaximoPorPasso);
    const { tempo, diasIniciados } = avancarTempo(this.estado.tempo, ms, this.calendario);
    if (tempo === this.estado.tempo) return;
    this.estado = { ...this.estado, tempo };
    if (diasIniciados.length > 0) void this.salvar();
    if (this.chaveDoRelogio() !== this.chaveExibida) this.notificar();
  }

  definirVelocidade(velocidade: Velocidade): void {
    if (this.interacao) return; // com uma janela aberta, o jogo fica pausado
    this.velocidadeAntesDaPausaAutomatica = null;
    if (velocidade !== 0) this.ultimaVelocidade = velocidade;
    this.estado = { ...this.estado, tempo: { ...this.estado.tempo, velocidade } };
    this.notificar();
    void this.salvar();
  }

  alternarPausa(): void {
    this.definirVelocidade(this.estado.tempo.velocidade === 0 ? this.ultimaVelocidade : 0);
  }

  // ---- mundo ------------------------------------------------------------

  /** A cena informa a posição do jogador; salva periodicamente, sem notificar a interface. */
  atualizarJogador(jogador: EstadoJogador): void {
    if (this.reiniciando) return;
    const atual = this.estado.mundo.jogador;
    if (atual && atual.x === jogador.x && atual.y === jogador.y && atual.direcao === jogador.direcao) return;
    this.estado = { ...this.estado, mundo: { ...this.estado.mundo, jogador } };
    this.posicaoAlterada = true;
  }

  definirDica(objeto: ObjetoInterativo | null): void {
    if (this.dica?.id === objeto?.id) return;
    this.dica = objeto;
    this.notificar();
  }

  abrirInteracao(objeto: ObjetoInterativo): void {
    if (this.interacao) return;
    this.interacao = objeto;
    if (this.estado.tempo.velocidade !== 0) {
      this.velocidadeAntesDaPausaAutomatica = this.estado.tempo.velocidade;
      this.estado = { ...this.estado, tempo: { ...this.estado.tempo, velocidade: 0 } };
    }
    this.notificar();
  }

  fecharInteracao(): void {
    if (!this.interacao) return;
    this.interacao = null;
    if (this.velocidadeAntesDaPausaAutomatica !== null) {
      const velocidade = this.velocidadeAntesDaPausaAutomatica;
      this.velocidadeAntesDaPausaAutomatica = null;
      this.estado = { ...this.estado, tempo: { ...this.estado.tempo, velocidade } };
    }
    this.notificar();
  }

  // ---- salvamento -------------------------------------------------------

  /** Estado que vai para o disco: a pausa automática não é gravada como pausa. */
  private estadoParaSalvar(): EstadoJogo {
    if (this.velocidadeAntesDaPausaAutomatica === null) return this.estado;
    return { ...this.estado, tempo: { ...this.estado.tempo, velocidade: this.velocidadeAntesDaPausaAutomatica } };
  }

  salvar(): Promise<void> {
    if (this.reiniciando) return this.filaDeSalvamento;
    return this.gravarAgora();
  }

  private gravarAgora(): Promise<void> {
    const texto = serializarSave(this.estadoParaSalvar());
    this.posicaoAlterada = false;
    this.filaDeSalvamento = this.filaDeSalvamento
      .then(() => this.armazenamento.gravar(CHAVE_SAVE, texto))
      .then(
        () => {
          this.salvoEm = new Date();
          this.erroAoSalvar = null;
          this.notificar();
        },
        (erro: unknown) => {
          this.erroAoSalvar = erro instanceof Error ? erro.message : String(erro);
          this.notificar();
        },
      );
    return this.filaDeSalvamento;
  }

  /** Salva só se o jogador se moveu desde o último salvamento. */
  salvarSeNecessario(): Promise<void> {
    return this.posicaoAlterada ? this.salvar() : this.filaDeSalvamento;
  }

  /**
   * Apaga o progresso e grava o estado inicial. Depois disso o controlador
   * ignora a cena antiga e não salva mais nada: quem chama deve recarregar a página.
   */
  async novoJogo(seed: number): Promise<void> {
    this.reiniciando = true;
    this.estado = criarEstadoInicial(seed);
    this.interacao = null;
    this.dica = null;
    this.velocidadeAntesDaPausaAutomatica = null;
    await this.gravarAgora();
  }

  // ---- laço principal ---------------------------------------------------

  /** Liga o relógio (requestAnimationFrame) e o salvamento periódico. Devolve a função que desliga. */
  iniciarLaco(): () => void {
    let ultimo = performance.now();
    let quadro = 0;
    const aoQuadro = (agora: number) => {
      this.passo(agora - ultimo);
      ultimo = agora;
      quadro = requestAnimationFrame(aoQuadro);
    };
    quadro = requestAnimationFrame(aoQuadro);
    const intervalo = setInterval(() => void this.salvarSeNecessario(), INTERVALO_SALVAR_POSICAO_MS);
    const aoSair = () => void this.salvar();
    window.addEventListener('pagehide', aoSair);
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'hidden') void this.salvar();
    };
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      cancelAnimationFrame(quadro);
      clearInterval(intervalo);
      window.removeEventListener('pagehide', aoSair);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
  }
}
