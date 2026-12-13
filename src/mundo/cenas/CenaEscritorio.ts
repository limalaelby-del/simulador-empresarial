/**
 * Cena do escritório: mostra o mapa em pixel art, move o personagem e detecta
 * objetos interativos. Não contém regra de negócio: tudo passa pelo
 * ControladorJogo.
 */

import Phaser from 'phaser';
import type { ControladorJogo, ObjetoInterativo } from '../../app/controlador';
import { digitandoEmCampo } from '../../app/teclado';
import type { Direcao } from '../../core/estado/estado';
import { presencaNoDia, type Presenca } from '../../core/rh/equipe';
import type { Funcionario } from '../../core/rh/tipos';
import {
  MAPA_ESCRITORIO,
  TAMANHO_TILE,
  estacoesDeTrabalho,
  mapaComAssentosOcupados,
  pontoInicial,
} from '../mapas/escritorio';
import { moverComColisao, objetoAoAlcance, posicaoLivre } from '../fisica';
import { renderizarEscritorio, TAMANHO_TILE_ARTE } from '../pixelart/escritorio';
import {
  ALTURA_PERSONAGEM,
  APARENCIA_DONO,
  DIRECOES_SPRITE,
  LARGURA_PERSONAGEM,
  QUADROS_POR_DIRECAO,
  aparenciaDaSemente,
  folhaDePersonagem,
  indiceNaFolha,
  type Aparencia,
  type DirecaoSprite,
} from '../pixelart/personagens';
import type { ImagemPixels } from '../pixelart/pintar';

const MOTIVO_AUSENCIA: Record<Presenca, string> = {
  trabalhando: 'fora do expediente, no almoço ou começa no próximo dia útil',
  ferias: 'está de férias',
  falta: 'faltou hoje',
  atestado: 'de atestado médico',
  suspenso: 'cumprindo suspensão',
};

const VELOCIDADE_JOGADOR = 130; // px do mundo por segundo
const TILES_VISIVEIS_NA_ALTURA = 11;
/** Cada pixel de arte ocupa ESCALA_ARTE pixels do mundo (16 px de arte = 1 tile de 32). */
const ESCALA_ARTE = TAMANHO_TILE / TAMANHO_TILE_ARTE;
const QUADROS_POR_SEGUNDO_ANDANDO = 8;
const ESTACOES = estacoesDeTrabalho(MAPA_ESCRITORIO);

interface SpriteFuncionario {
  sprite: Phaser.GameObjects.Sprite;
  sombra: Phaser.GameObjects.Ellipse;
}

type Teclas = Record<'cima' | 'baixo' | 'esquerda' | 'direita' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/** Cria (uma vez) uma textura do Phaser a partir de pixels já pintados. */
function criarTextura(cena: Phaser.Scene, chave: string, imagem: ImagemPixels): Phaser.Textures.CanvasTexture {
  const existente = cena.textures.get(chave);
  if (existente && existente.key === chave) cena.textures.remove(chave);
  const textura = cena.textures.createCanvas(chave, imagem.largura, imagem.altura)!;
  textura.context.putImageData(new ImageData(new Uint8ClampedArray(imagem.dados), imagem.largura, imagem.altura), 0, 0);
  textura.refresh();
  return textura;
}

/** Folha de sprites de um personagem com quadros numerados e animações de caminhada. */
function registrarPersonagem(cena: Phaser.Scene, chave: string, aparencia: Aparencia): void {
  const textura = criarTextura(cena, chave, folhaDePersonagem(aparencia));
  DIRECOES_SPRITE.forEach((direcao, linha) => {
    for (let quadro = 0; quadro < QUADROS_POR_DIRECAO; quadro++) {
      textura.add(indiceNaFolha(direcao, quadro), 0, quadro * LARGURA_PERSONAGEM, linha * ALTURA_PERSONAGEM, LARGURA_PERSONAGEM, ALTURA_PERSONAGEM);
    }
    const chaveAnimacao = `${chave}-andar-${direcao}`;
    if (!cena.anims.exists(chaveAnimacao)) {
      cena.anims.create({
        key: chaveAnimacao,
        frames: [1, 0, 2, 0].map((q) => ({ key: chave, frame: indiceNaFolha(direcao, q) })),
        frameRate: QUADROS_POR_SEGUNDO_ANDANDO,
        repeat: -1,
      });
    }
  });
}

function direcaoDoSprite(direcao: Direcao): { sprite: DirecaoSprite; espelhar: boolean } {
  if (direcao === 'esquerda') return { sprite: 'lado', espelhar: true };
  if (direcao === 'direita') return { sprite: 'lado', espelhar: false };
  return { sprite: direcao, espelhar: false };
}

export class CenaEscritorio extends Phaser.Scene {
  private controlador!: ControladorJogo;
  private teclas!: Teclas;
  private jogador!: Phaser.GameObjects.Sprite;
  private sombra!: Phaser.GameObjects.Ellipse;
  private dica!: Phaser.GameObjects.Container;
  private textoDica!: Phaser.GameObjects.Text;
  private fundoDica!: Phaser.GameObjects.Rectangle;
  private destaque!: Phaser.GameObjects.Rectangle;
  private direcao: Direcao = 'baixo';
  private posX = 0;
  private posY = 0;
  /** Mapa usado na colisão: o original com os assentos ocupados virando obstáculo. */
  private mapaAtual: readonly string[] = MAPA_ESCRITORIO;
  private equipe = new Map<number, SpriteFuncionario>();
  private chaveEquipe = '';
  private assentoPendente = false;

  constructor() {
    super('escritorio');
  }

  init(dados: { controlador: ControladorJogo }): void {
    this.controlador = dados.controlador;
  }

  create(): void {
    const largura = MAPA_ESCRITORIO[0]!.length * TAMANHO_TILE;
    const altura = MAPA_ESCRITORIO.length * TAMANHO_TILE;
    this.cameras.main.setBackgroundColor('#141020');

    criarTextura(this, 'escritorio', renderizarEscritorio(MAPA_ESCRITORIO));
    this.add.image(0, 0, 'escritorio').setOrigin(0).setScale(ESCALA_ARTE);

    registrarPersonagem(this, 'dono', APARENCIA_DONO);
    this.criarJogador();
    this.criarDica();

    const camera = this.cameras.main;
    camera.setBounds(0, 0, largura, altura);
    camera.startFollow(this.jogador, true, 0.15, 0.15, 0, ALTURA_PERSONAGEM * 0.5);
    camera.setRoundPixels(true);
    this.ajustarZoom();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.ajustarZoom, this);

    const teclado = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    // Sem "captura": o Phaser não pode engolir as letras W, A, S, D digitadas nos campos de texto.
    const tecla = (codigo: number) => teclado.addKey(codigo, false);
    this.teclas = {
      cima: tecla(K.UP),
      baixo: tecla(K.DOWN),
      esquerda: tecla(K.LEFT),
      direita: tecla(K.RIGHT),
      w: tecla(K.W),
      a: tecla(K.A),
      s: tecla(K.S),
      d: tecla(K.D),
    };
    // Um único tratador para E: abre a janela se houver objeto, ou fecha a que estiver aberta.
    teclado.on('keydown-E', (evento: KeyboardEvent) => {
      if (digitandoEmCampo(evento)) return;
      const { interacao, dica } = this.controlador.obterInstantaneo();
      if (interacao) this.controlador.fecharInteracao();
      else if (dica) this.controlador.abrirInteracao(dica);
    });
  }

  /** Zoom em múltiplos de 0,5: cada pixel de arte vira um número inteiro de pixels na tela. */
  private ajustarZoom(): void {
    const zoom = Phaser.Math.Clamp(this.scale.height / (TILES_VISIVEIS_NA_ALTURA * TAMANHO_TILE), 1, 3);
    this.cameras.main.setZoom(Math.max(1, Math.floor(zoom * 2) / 2));
  }

  private criarJogador(): void {
    const salvo = this.controlador.obterEstado().mundo.jogador;
    const inicio = pontoInicial(MAPA_ESCRITORIO);
    const padraoX = (inicio.coluna + 0.5) * TAMANHO_TILE;
    const padraoY = (inicio.linha + 0.5) * TAMANHO_TILE;
    const usarSalvo = salvo !== null && posicaoLivre(MAPA_ESCRITORIO, salvo.x, salvo.y);
    this.posX = usarSalvo ? salvo.x : padraoX;
    this.posY = usarSalvo ? salvo.y : padraoY;
    this.direcao = usarSalvo ? salvo.direcao : 'cima';

    this.sombra = this.add.ellipse(this.posX, this.posY + 12, 22, 8, 0x000000, 0.28).setDepth(9);
    // Origem nos pés: o corpo ocupa o tile e a cabeça sobe para o tile de cima (visão 3/4).
    this.jogador = this.add.sprite(this.posX, this.posY, 'dono', indiceNaFolha('cima', 0)).setOrigin(0.5, 1).setScale(ESCALA_ARTE).setDepth(10);
    this.atualizarSprite(false);
  }

  private criarDica(): void {
    this.destaque = this.add
      .rectangle(0, 0, TAMANHO_TILE, TAMANHO_TILE)
      .setStrokeStyle(2, 0xffd166)
      .setOrigin(0)
      .setVisible(false)
      .setDepth(5);
    this.textoDica = this.add
      .text(0, 0, '', { fontFamily: '"Pixelify Sans", system-ui, sans-serif', fontSize: '12px', color: '#1b1420', resolution: 4 })
      .setOrigin(0.5);
    this.fundoDica = this.add.rectangle(0, 0, 10, 18, 0xffd166).setStrokeStyle(2, 0x1b1420);
    this.dica = this.add.container(0, 0, [this.fundoDica, this.textoDica]).setDepth(20).setVisible(false);
  }

  private atualizarSprite(andando: boolean): void {
    const { sprite, espelhar } = direcaoDoSprite(this.direcao);
    this.jogador.setFlipX(espelhar);
    if (andando) {
      this.jogador.play(`dono-andar-${sprite}`, true);
    } else {
      this.jogador.stop();
      this.jogador.setFrame(indiceNaFolha(sprite, 0));
    }
  }

  override update(_tempo: number, deltaMs: number): void {
    const ativo = this.controlador.entradaDoJogadorAtiva();
    let vx = 0;
    let vy = 0;
    if (ativo) {
      const t = this.teclas;
      if (t.esquerda.isDown || t.a.isDown) vx -= 1;
      if (t.direita.isDown || t.d.isDown) vx += 1;
      if (t.cima.isDown || t.w.isDown) vy -= 1;
      if (t.baixo.isDown || t.s.isDown) vy += 1;
    }

    const andando = vx !== 0 || vy !== 0;
    if (andando) {
      const norma = Math.hypot(vx, vy);
      const distancia = (VELOCIDADE_JOGADOR * Math.min(deltaMs, 50)) / 1000;
      const novo = moverComColisao(this.mapaAtual, this.posX, this.posY, (vx / norma) * distancia, (vy / norma) * distancia);
      this.posX = novo.x;
      this.posY = novo.y;
      const horizontal: Direcao | null = vx < 0 ? 'esquerda' : vx > 0 ? 'direita' : null;
      const vertical: Direcao | null = vy < 0 ? 'cima' : vy > 0 ? 'baixo' : null;
      // Na diagonal, mantém a direção atual se ela fizer parte do movimento.
      this.direcao =
        horizontal && vertical
          ? this.direcao === horizontal || this.direcao === vertical
            ? this.direcao
            : vertical
          : (horizontal ?? vertical)!;
    }
    this.atualizarSprite(andando);

    // Pés na base da caixa de colisão.
    this.jogador.setPosition(Math.round(this.posX), Math.round(this.posY) + 14);
    this.sombra.setPosition(Math.round(this.posX), Math.round(this.posY) + 13);

    this.controlador.atualizarJogador({ x: this.posX, y: this.posY, direcao: this.direcao });
    this.atualizarEquipe();
    this.atualizarDica();
  }

  private atualizarDica(): void {
    const objeto = objetoAoAlcance(this.mapaAtual, this.posX, this.posY, this.direcao);
    if (!objeto) {
      this.controlador.definirDica(null);
      this.destaque.setVisible(false);
      this.dica.setVisible(false);
      return;
    }
    const { coluna, linha, tipo } = objeto;
    const interativo = this.interativoDaEstacao(coluna, linha) ?? { id: `${coluna},${linha}`, ...tipo.interativo };
    this.controlador.definirDica(interativo);
    this.destaque.setPosition(coluna * TAMANHO_TILE, linha * TAMANHO_TILE).setVisible(true);
    const rotulo = `E  ${interativo.titulo}`;
    if (this.textoDica.text !== rotulo) {
      this.textoDica.setText(rotulo);
      this.fundoDica.setSize(this.textoDica.width + 14, 18);
    }
    this.dica
      .setPosition((coluna + 0.5) * TAMANHO_TILE, linha * TAMANHO_TILE - 12)
      .setVisible(this.controlador.entradaDoJogadorAtiva());
  }

  /** Mesa ou funcionário: o texto depende de quem trabalha ali. */
  private interativoDaEstacao(coluna: number, linha: number): ObjetoInterativo | null {
    const indice = ESTACOES.findIndex(
      (e) => (e.coluna === coluna && e.linha === linha) || (e.assento.coluna === coluna && e.assento.linha === linha),
    );
    if (indice < 0) return null;
    const empresa = this.controlador.obterEstado().empresa;
    const dono = empresa?.rh.funcionarios.find((f) => f.estacao === indice);
    if (!dono) {
      return {
        id: `estacao-${indice}`,
        titulo: 'Mesa livre',
        texto: 'Esta mesa ainda não tem ninguém. Publique uma vaga para contratar quem vai trabalhar aqui.',
        acao: 'equipe',
      };
    }
    const presente = this.equipe.has(dono.id);
    return {
      id: `estacao-${indice}-${dono.id}-${presente ? 'p' : 'a'}`,
      titulo: presente ? dono.nome : `Mesa de ${dono.nome.split(' ')[0]}`,
      texto: presente
        ? `${dono.cargo}. Trabalhando nos projetos dos clientes.`
        : `${dono.nome} não está na mesa agora (${MOTIVO_AUSENCIA[presencaNoDia(dono, this.controlador.obterEstado().tempo.data)]}).`,
      acao: 'equipe',
    };
  }

  /** Mostra quem está trabalhando agora, cada um na sua estação. */
  private atualizarEquipe(): void {
    const presentes = this.controlador.equipePresente();
    const chave = presentes.map((f) => `${f.id}@${f.estacao}`).join('|');
    if (chave === this.chaveEquipe && !this.assentoPendente) return;
    this.chaveEquipe = chave;

    const ids = new Set(presentes.map((f) => f.id));
    for (const [id, s] of this.equipe) {
      if (ids.has(id)) continue;
      s.sprite.destroy();
      s.sombra.destroy();
      this.equipe.delete(id);
    }
    for (const f of presentes) {
      if (!this.equipe.has(f.id)) this.criarFuncionario(f);
    }

    // Assento ocupado vira obstáculo, exceto se o jogador estiver em cima dele agora.
    const assentos = presentes.map((f) => ESTACOES[f.estacao]?.assento).filter((a) => a !== undefined);
    const livres = assentos.filter((a) => posicaoLivre(mapaComAssentosOcupados(MAPA_ESCRITORIO, [a]), this.posX, this.posY));
    this.assentoPendente = livres.length < assentos.length;
    this.mapaAtual = mapaComAssentosOcupados(MAPA_ESCRITORIO, livres);
  }

  private criarFuncionario(f: Funcionario): void {
    const estacao = ESTACOES[f.estacao];
    if (!estacao) return;
    const chave = `funcionario-${f.id}`;
    if (!this.textures.exists(chave)) registrarPersonagem(this, chave, aparenciaDaSemente(f.visual));
    const x = (estacao.assento.coluna + 0.5) * TAMANHO_TILE;
    const y = (estacao.assento.linha + 0.5) * TAMANHO_TILE;
    const sombra = this.add.ellipse(x, y + 13, 22, 8, 0x000000, 0.28).setDepth(8);
    const sprite = this.add
      .sprite(x, y + 14, chave, indiceNaFolha('cima', 0))
      .setOrigin(0.5, 1)
      .setScale(ESCALA_ARTE)
      .setDepth(9);
    this.equipe.set(f.id, { sprite, sombra });
  }
}
