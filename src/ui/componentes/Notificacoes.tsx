import { useEffect } from 'react';
import type { Notificacao } from '../../app/controlador';

interface Props {
  notificacoes: Notificacao[];
  aoDispensar: (id: number) => void;
}

const DURACAO_MS = 6_000;

function Item({ notificacao, aoDispensar }: { notificacao: Notificacao; aoDispensar: (id: number) => void }) {
  useEffect(() => {
    if (notificacao.tipo === 'alerta') return; // alertas ficam até o jogador fechar
    const t = setTimeout(() => aoDispensar(notificacao.id), DURACAO_MS);
    return () => clearTimeout(t);
  }, [notificacao, aoDispensar]);
  return (
    <li className={`notificacao ${notificacao.tipo}`}>
      <span>{notificacao.texto}</span>
      <button type="button" aria-label="Dispensar" onClick={() => aoDispensar(notificacao.id)}>
        ×
      </button>
    </li>
  );
}

export function Notificacoes({ notificacoes, aoDispensar }: Props) {
  if (notificacoes.length === 0) return null;
  return (
    <ul className="notificacoes" aria-live="polite">
      {notificacoes.map((n) => (
        <Item key={n.id} notificacao={n} aoDispensar={aoDispensar} />
      ))}
    </ul>
  );
}
