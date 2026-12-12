import Phaser from 'phaser';
import type { ControladorJogo } from '../app/controlador';
import { CenaEscritorio } from './cenas/CenaEscritorio';

/** Cria o jogo Phaser dentro do elemento indicado. Devolve a função que o destrói. */
export function iniciarMundo(elemento: HTMLElement, controlador: ControladorJogo): () => void {
  const jogo = new Phaser.Game({
    type: Phaser.AUTO,
    parent: elemento,
    pixelArt: true,
    backgroundColor: '#1b1d2a',
    scale: { mode: Phaser.Scale.RESIZE, width: elemento.clientWidth, height: elemento.clientHeight },
    banner: false,
    audio: { noAudio: true },
  });
  jogo.scene.add('escritorio', CenaEscritorio, true, { controlador });
  return () => jogo.destroy(true);
}
