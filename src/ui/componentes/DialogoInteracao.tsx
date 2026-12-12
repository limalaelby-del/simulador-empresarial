import { useEffect, useRef } from 'react';
import type { ObjetoInterativo } from '../../app/controlador';

interface Props {
  objeto: ObjetoInterativo;
  aoFechar: () => void;
}

export function DialogoInteracao({ objeto, aoFechar }: Props) {
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => botao.current?.focus(), []);

  return (
    <div className="fundo-dialogo" onClick={aoFechar}>
      <div
        className="dialogo"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-dialogo"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="titulo-dialogo">{objeto.titulo}</h2>
        <p>{objeto.texto}</p>
        <div className="rodape-dialogo">
          <span className="nota">Jogo pausado enquanto esta janela estiver aberta.</span>
          <button
            ref={botao}
            type="button"
            // Evita que Espaço/Enter no botão também acionem atalhos globais.
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
            }}
            onClick={aoFechar}
          >
            Fechar <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
