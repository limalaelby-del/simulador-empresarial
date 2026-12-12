import { useEffect, useRef } from 'react';

interface Props {
  titulo: string;
  texto: string;
  rotuloConfirmar: string;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}

/** Confirmação dentro do jogo (window.confirm é bloqueado em alguns ambientes, como páginas incorporadas). */
export function DialogoConfirmacao({ titulo, texto, rotuloConfirmar, aoConfirmar, aoCancelar }: Props) {
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelar.current?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoCancelar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoCancelar]);

  return (
    <div className="fundo-dialogo fundo-tela" onClick={aoCancelar}>
      <div className="dialogo" role="alertdialog" aria-modal="true" aria-labelledby="titulo-confirmacao" onClick={(e) => e.stopPropagation()}>
        <h2 id="titulo-confirmacao">{titulo}</h2>
        <p>{texto}</p>
        <div className="rodape-dialogo acoes">
          <button ref={cancelar} type="button" className="botao-secundario" onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="button" className="botao-perigo" onClick={aoConfirmar}>
            {rotuloConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
