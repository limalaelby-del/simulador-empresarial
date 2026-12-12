/**
 * Cena do escritório: desenha o mapa com placeholders, move o personagem e
 * detecta objetos interativos. Não contém regra de negócio: tudo passa pelo
 * ControladorJogo.
 */

import Phaser from 'phaser';
import type { ControladorJogo } from '../../app/controlador';
import type { Direcao } from '../../core/estado/estado';
import { MAPA_ESCRITORIO, TAMANHO_TILE, TIPOS_DE_TILE, pontoInicial } from '../mapas/escritorio';
import { moverComColisao, objetoAoAlcance, posicaoLivre } from '../fisica';

const VELOCIDADE_JOGADOR = 130; // px por segundo
const TILES_VISIVEIS_NA_ALTURA = 13;

type Teclas = Record<'cima' | 'baixo' | 'esquerda' | 'direita' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

export class CenaEscritorio extends Phaser.Scene {
  private controlador!: ControladorJogo;
  private teclas!: Teclas;
  private jogador!: Phaser.GameObjects.Container;
  private corpo!: Phaser.GameObjects.Rectangle;
  private olhos!: Phaser.GameObjects.Graphics;
  private sombra!: Phaser.GameObjects.Ellipse;
  private dica!: Phaser.GameObjects.Container;
  private textoDica!: Phaser.GameObjects.Text;
  private destaque!: Phaser.GameObjects.Rectangle;
  private direcao: Direcao = 'baixo';
  private tempoAndando = 0;
  private posX = 0;
  private posY = 0;

  constructor() {
    super('escritorio');
  }

  init(dados: { controlador: ControladorJogo }): void {
    this.controlador = dados.controlador;
  }

  create(): void {
    const largura = MAPA_ESCRITORIO[0]!.length * TAMANHO_TILE;
    const altura = MAPA_ESCRITORIO.length * TAMANHO_TILE;
    this.cameras.main.setBackgroundColor('#1b1d2a');

    this.desenharMapa();
    this.criarJogador();
    this.criarDica();

    const camera = this.cameras.main;
    camera.setBounds(0, 0, largura, altura);
    camera.startFollow(this.jogador, true, 0.15, 0.15);
    camera.setRoundPixels(true);
    this.ajustarZoom();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.ajustarZoom, this);

    const teclado = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.teclas = {
      cima: teclado.addKey(K.UP),
      baixo: teclado.addKey(K.DOWN),
      esquerda: teclado.addKey(K.LEFT),
      direita: teclado.addKey(K.RIGHT),
      w: teclado.addKey(K.W),
      a: teclado.addKey(K.A),
      s: teclado.addKey(K.S),
      d: teclado.addKey(K.D),
    };
    // Um único tratador para E: abre a janela se houver objeto, ou fecha a que estiver aberta.
    teclado.on('keydown-E', () => {
      const { interacao, dica } = this.controlador.obterInstantaneo();
      if (interacao) this.controlador.fecharInteracao();
      else if (dica) this.controlador.abrirInteracao(dica);
    });
  }

  private ajustarZoom(): void {
    const camera = this.cameras.main;
    const zoom = Phaser.Math.Clamp(this.scale.height / (TILES_VISIVEIS_NA_ALTURA * TAMANHO_TILE), 1, 3);
    camera.setZoom(Math.round(zoom * 4) / 4);
  }

  private desenharMapa(): void {
    const g = this.add.graphics();
    const T = TAMANHO_TILE;
    MAPA_ESCRITORIO.forEach((linha, l) => {
      [...linha].forEach((caractere, c) => {
        const tipo = TIPOS_DE_TILE[caractere];
        if (!tipo) return;
        const x = c * T;
        const y = l * T;
        if (tipo.piso !== undefined || !tipo.solido) {
          g.fillStyle(tipo.piso ?? tipo.cor, 1).fillRect(x, y, T, T);
          g.lineStyle(1, 0x000000, 0.06).strokeRect(x, y, T, T);
        }
        switch (tipo.nome) {
          case 'parede':
            g.fillStyle(tipo.cor, 1).fillRect(x, y, T, T);
            g.fillStyle(0x6c7096, 1).fillRect(x, y, T, 6);
            break;
          case 'porta':
          case 'porta de entrada':
            g.fillStyle(tipo.cor, 1).fillRect(x, y, T, T);
            g.fillStyle(0x000000, 0.15).fillRect(x + 2, y + 2, T - 4, T - 4);
            break;
          case 'piso':
          case 'piso da sala':
          case 'piso da copa':
          case 'ponto inicial':
            break;
          case 'estação de trabalho':
          case 'computador do dono':
            g.fillStyle(0x8d6e63, 1).fillRect(x, y + 6, T, T - 10);
            g.fillStyle(tipo.cor, 1).fillRect(x + 8, y + 4, T - 16, 14);
            g.fillStyle(0x90caf9, 1).fillRect(x + 10, y + 6, T - 20, 9);
            break;
          case 'planta':
            g.fillStyle(0x6d4c41, 1).fillRect(x + 10, y + 20, 12, 10);
            g.fillStyle(tipo.cor, 1).fillCircle(x + T / 2, y + 14, 11);
            break;
          case 'cafeteira':
            g.fillStyle(0xa1887f, 1).fillRect(x + 2, y + 8, T - 4, T - 12);
            g.fillStyle(tipo.cor, 1).fillRect(x + 9, y + 4, 14, 18);
            g.fillStyle(0xff7043, 1).fillRect(x + 12, y + 16, 3, 3);
            break;
          case 'quadro branco':
            g.fillStyle(0x90a4ae, 1).fillRect(x, y + 4, T, T - 12);
            g.fillStyle(tipo.cor, 1).fillRect(x + 2, y + 6, T - 4, T - 16);
            break;
          default:
            g.fillStyle(tipo.cor, 1).fillRect(x + 2, y + 4, T - 4, T - 8);
            g.lineStyle(2, 0x000000, 0.2).strokeRect(x + 2, y + 4, T - 4, T - 8);
        }
      });
    });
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

    this.sombra = this.add.ellipse(0, 11, 20, 7, 0x000000, 0.25);
    this.corpo = this.add.rectangle(0, 3, 18, 16, 0x2a9d8f).setStrokeStyle(2, 0x1d6f65);
    const cabeca = this.add.circle(0, -9, 8, 0xffd6a5).setStrokeStyle(2, 0xc9a27e);
    this.olhos = this.add.graphics();
    this.jogador = this.add.container(this.posX, this.posY, [this.sombra, this.corpo, cabeca, this.olhos]);
    this.jogador.setDepth(10);
    this.desenharOlhos();
  }

  private desenharOlhos(): void {
    const g = this.olhos.clear().fillStyle(0x264653, 1);
    switch (this.direcao) {
      case 'baixo':
        g.fillRect(-4, -9, 2, 3).fillRect(2, -9, 2, 3);
        break;
      case 'esquerda':
        g.fillRect(-6, -9, 2, 3);
        break;
      case 'direita':
        g.fillRect(4, -9, 2, 3);
        break;
      case 'cima':
        break; // de costas
    }
  }

  private criarDica(): void {
    this.destaque = this.add
      .rectangle(0, 0, TAMANHO_TILE, TAMANHO_TILE)
      .setStrokeStyle(2, 0xffd166)
      .setOrigin(0)
      .setVisible(false)
      .setDepth(5);
    this.textoDica = this.add
      .text(0, 0, '', { fontFamily: 'system-ui, sans-serif', fontSize: '11px', color: '#1b1d2a', resolution: 3 })
      .setOrigin(0.5);
    const fundo = this.add.rectangle(0, 0, 10, 16, 0xffd166).setStrokeStyle(1, 0x1b1d2a);
    this.dica = this.add.container(0, 0, [fundo, this.textoDica]).setDepth(20).setVisible(false);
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
      const novo = moverComColisao(MAPA_ESCRITORIO, this.posX, this.posY, (vx / norma) * distancia, (vy / norma) * distancia);
      this.posX = novo.x;
      this.posY = novo.y;
      const horizontal: Direcao | null = vx < 0 ? 'esquerda' : vx > 0 ? 'direita' : null;
      const vertical: Direcao | null = vy < 0 ? 'cima' : vy > 0 ? 'baixo' : null;
      // Na diagonal, mantém a direção atual se ela fizer parte do movimento.
      const novaDirecao: Direcao =
        horizontal && vertical
          ? this.direcao === horizontal || this.direcao === vertical
            ? this.direcao
            : vertical
          : (horizontal ?? vertical)!;
      if (novaDirecao !== this.direcao) {
        this.direcao = novaDirecao;
        this.desenharOlhos();
      }
      this.tempoAndando += deltaMs;
    } else {
      this.tempoAndando = 0;
    }

    // "Animação" de caminhada do placeholder: balanço vertical.
    const balanco = andando ? Math.round(Math.sin(this.tempoAndando / 70) * 1.5) : 0;
    this.jogador.setPosition(Math.round(this.posX), Math.round(this.posY) + balanco);
    this.sombra.setY(11 - balanco);

    this.controlador.atualizarJogador({ x: this.posX, y: this.posY, direcao: this.direcao });
    this.atualizarDica();
  }

  private atualizarDica(): void {
    const objeto = objetoAoAlcance(MAPA_ESCRITORIO, this.posX, this.posY, this.direcao);
    if (!objeto) {
      this.controlador.definirDica(null);
      this.destaque.setVisible(false);
      this.dica.setVisible(false);
      return;
    }
    const { coluna, linha, tipo } = objeto;
    this.controlador.definirDica({ id: `${coluna},${linha}`, titulo: tipo.interativo.titulo, texto: tipo.interativo.texto });
    this.destaque.setPosition(coluna * TAMANHO_TILE, linha * TAMANHO_TILE).setVisible(true);
    const rotulo = `E  ${tipo.interativo.titulo}`;
    if (this.textoDica.text !== rotulo) {
      this.textoDica.setText(rotulo);
      (this.dica.list[0] as Phaser.GameObjects.Rectangle).setSize(this.textoDica.width + 12, 16);
    }
    this.dica
      .setPosition((coluna + 0.5) * TAMANHO_TILE, linha * TAMANHO_TILE - 10)
      .setVisible(this.controlador.entradaDoJogadorAtiva());
  }
}
