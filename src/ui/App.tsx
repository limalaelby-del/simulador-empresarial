import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ControladorJogo } from '../app/controlador';
import { tabelasComStatus, type Legislacao } from '../app/legislacao';
import type { Calendario } from '../core/tempo/calendario';
import { iniciarMundo } from '../mundo/iniciarMundo';
import { BarraSuperior } from './componentes/BarraSuperior';
import { DialogoInteracao } from './componentes/DialogoInteracao';
import { Rodape } from './componentes/Rodape';

interface Props {
  controlador: ControladorJogo;
  calendario: Calendario;
  legislacao: Legislacao;
  avisosIniciais: string[];
}

export function App({ controlador, calendario, legislacao, avisosIniciais }: Props) {
  const instantaneo = useSyncExternalStore(controlador.assinar, controlador.obterInstantaneo);
  const [avisos, setAvisos] = useState(avisosIniciais);
  const areaDoMundo = useRef<HTMLDivElement>(null);
  const [comFoco, setComFoco] = useState(() => document.hasFocus());

  // Quando o jogo está dentro de outra página, o teclado só funciona depois de um clique.
  useEffect(() => {
    const ganhou = () => setComFoco(true);
    const perdeu = () => setComFoco(false);
    window.addEventListener('focus', ganhou);
    window.addEventListener('blur', perdeu);
    return () => {
      window.removeEventListener('focus', ganhou);
      window.removeEventListener('blur', perdeu);
    };
  }, []);

  useEffect(() => controlador.iniciarLaco(), [controlador]);

  useEffect(() => {
    if (!areaDoMundo.current) return;
    return iniciarMundo(areaDoMundo.current, controlador);
  }, [controlador]);

  // Atalhos de teclado da interface (a tecla E é tratada pela cena).
  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.repeat) return;
      if (evento.key === 'Escape') {
        controlador.fecharInteracao();
        return;
      }
      if (controlador.obterInstantaneo().interacao) return;
      if (evento.code === 'Space') {
        evento.preventDefault();
        controlador.alternarPausa();
      } else if (evento.key === '1') controlador.definirVelocidade(1);
      else if (evento.key === '2') controlador.definirVelocidade(2);
      else if (evento.key === '3') controlador.definirVelocidade(4);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [controlador]);

  const pendentes = tabelasComStatus(legislacao, 'A VALIDAR');

  return (
    <div className="app">
      <BarraSuperior controlador={controlador} instantaneo={instantaneo} calendario={calendario} />
      {avisos.length > 0 && (
        <div className="avisos" role="alert">
          {avisos.map((aviso) => (
            <p key={aviso}>{aviso}</p>
          ))}
          <button type="button" onClick={() => setAvisos([])}>
            Entendi
          </button>
        </div>
      )}
      <main className="mundo">
        <div className="mundo-canvas" ref={areaDoMundo} onPointerDown={() => window.focus()} />
        {!comFoco && !instantaneo.interacao && <div className="aviso-foco">Clique no escritório para usar o teclado</div>}
        {instantaneo.tempo.velocidade === 0 && !instantaneo.interacao && <div className="selo-pausa">PAUSADO</div>}
        {instantaneo.interacao && (
          <DialogoInteracao objeto={instantaneo.interacao} aoFechar={() => controlador.fecharInteracao()} />
        )}
      </main>
      <Rodape tabelasPendentes={pendentes} />
    </div>
  );
}
