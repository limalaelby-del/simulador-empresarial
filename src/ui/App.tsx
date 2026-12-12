import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ControladorJogo } from '../app/controlador';
import { tabelasComStatus, type Legislacao } from '../app/legislacao';
import type { ContextoEmpresa } from '../core/empresa/tipos';
import type { Calendario } from '../core/tempo/calendario';
import { iniciarMundo } from '../mundo/iniciarMundo';
import { BarraSuperior } from './componentes/BarraSuperior';
import { DialogoInteracao } from './componentes/DialogoInteracao';
import { Notificacoes } from './componentes/Notificacoes';
import { Rodape } from './componentes/Rodape';
import { DialogoFechamento } from './empresa/DialogoFechamento';
import type { AcoesEquipe } from './empresa/AbaEquipe';
import { PainelEmpresa } from './empresa/PainelEmpresa';
import { TelaCriacaoEmpresa } from './empresa/TelaCriacaoEmpresa';

interface Props {
  controlador: ControladorJogo;
  calendario: Calendario;
  legislacao: Legislacao;
  contexto: ContextoEmpresa;
  avisosIniciais: string[];
}

export function App({ controlador, calendario, legislacao, contexto, avisosIniciais }: Props) {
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
  const dispensar = useCallback((id: number) => controlador.dispensarNotificacao(id), [controlador]);
  const acoesEquipe = useMemo<AcoesEquipe>(
    () => ({
      publicarVaga: (nova) => controlador.publicarVaga(nova),
      cancelarVaga: (id) => controlador.cancelarVaga(id),
      entrevistar: (candidatoId, perguntas) => controlador.entrevistar(candidatoId, perguntas),
      proporSalario: (candidatoId, salario) => controlador.proporSalario(candidatoId, salario),
      aceitarContraproposta: (candidatoId) => controlador.aceitarContraproposta(candidatoId),
      dispensarCandidato: (candidatoId) => controlador.dispensarCandidato(candidatoId),
    }),
    [controlador],
  );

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
        controlador.fecharFechamento();
        return;
      }
      const atual = controlador.obterInstantaneo();
      if (atual.interacao || atual.fechamento || !atual.empresa) return;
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
  const { interacao, fechamento, empresa } = instantaneo;
  const janelaAberta = interacao !== null || fechamento !== null;

  return (
    <div className="app">
      <BarraSuperior controlador={controlador} instantaneo={instantaneo} calendario={calendario} contexto={contexto} />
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
        {empresa && !comFoco && !janelaAberta && <div className="aviso-foco">Clique no escritório para usar o teclado</div>}
        {empresa && instantaneo.tempo.velocidade === 0 && !janelaAberta && <div className="selo-pausa">PAUSADO</div>}
        {empresa && <Notificacoes notificacoes={instantaneo.notificacoes} aoDispensar={dispensar} />}
        {interacao && empresa && interacao.acao ? (
          <PainelEmpresa
            empresa={empresa}
            contexto={contexto}
            data={instantaneo.tempo.data}
            abaInicial={
              interacao.acao === 'documentos'
                ? 'empresa'
                : interacao.acao === 'clientes' || interacao.acao === 'equipe'
                  ? interacao.acao
                  : 'resumo'
            }
            aoFechar={() => controlador.fecharInteracao()}
            aoAlterarProLabore={(valor) => controlador.alterarProLabore(valor)}
            aoResponderProposta={(id, valor) => controlador.responderProposta(id, valor)}
            aoRecusarProposta={(id) => controlador.recusarProposta(id)}
            acoesEquipe={acoesEquipe}
          />
        ) : (
          interacao && <DialogoInteracao objeto={interacao} aoFechar={() => controlador.fecharInteracao()} />
        )}
        {fechamento && empresa && !interacao && (
          <DialogoFechamento
            fechamento={fechamento}
            empresa={empresa}
            contexto={contexto}
            aoFechar={() => controlador.fecharFechamento()}
          />
        )}
        {!empresa && (
          <TelaCriacaoEmpresa
            contexto={contexto}
            data={instantaneo.tempo.data}
            aoCriar={(dados) => controlador.criarEmpresa(dados)}
          />
        )}
      </main>
      <Rodape tabelasPendentes={pendentes} />
    </div>
  );
}
