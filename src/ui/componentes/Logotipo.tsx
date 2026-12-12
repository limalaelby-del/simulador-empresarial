import { useEffect, useRef } from 'react';
import { renderizarLogotipo } from '../../mundo/pixelart/logotipos';

interface Props {
  simbolo: string;
  cor: string;
  /** Tamanho na tela, em pixels (múltiplo de 12 fica mais nítido). */
  tamanho?: number;
  titulo?: string;
}

/** Logotipo em pixel art, desenhado num canvas ampliado sem suavização. */
export function Logotipo({ simbolo, cor, tamanho = 36, titulo }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const alvo = canvas.current;
    const ctx = alvo?.getContext('2d');
    if (!alvo || !ctx) return;
    const imagem = renderizarLogotipo(simbolo, cor);
    alvo.width = imagem.largura;
    alvo.height = imagem.altura;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(imagem.dados), imagem.largura, imagem.altura), 0, 0);
  }, [simbolo, cor]);
  return (
    <canvas
      ref={canvas}
      className="logotipo"
      style={{ width: tamanho, height: tamanho }}
      role="img"
      aria-label={titulo ?? `Logotipo: ${simbolo}`}
    />
  );
}
