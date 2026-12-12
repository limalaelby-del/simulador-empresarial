import { useState } from 'react';
import type { ControladorJogo, Instantaneo } from '../../app/controlador';
import type { Velocidade } from '../../core/config/jogo';
import { formatarPorExtenso } from '../../core/datas/data';
import type { Calendario } from '../../core/tempo/calendario';
import { ehHorarioDeAlmoco, formatarHora } from '../../core/tempo/relogio';
import { DialogoConfirmacao } from './DialogoConfirmacao';

interface Props {
  controlador: ControladorJogo;
  instantaneo: Instantaneo;
  calendario: Calendario;
}

const BOTOES: { velocidade: Velocidade; rotulo: string; titulo: string }[] = [
  { velocidade: 0, rotulo: '❚❚', titulo: 'Pausar (Espaço)' },
  { velocidade: 1, rotulo: '1x', titulo: 'Velocidade normal (tecla 1)' },
  { velocidade: 2, rotulo: '2x', titulo: 'Velocidade 2x (tecla 2)' },
  { velocidade: 4, rotulo: '4x', titulo: 'Velocidade 4x (tecla 3)' },
];

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function formatarHoraReal(data: Date): string {
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function BarraSuperior({ controlador, instantaneo, calendario }: Props) {
  const { tempo, interacao, salvoEm, erroAoSalvar } = instantaneo;
  const dia = calendario.descreverDia(tempo.data);
  const almoco = dia.expediente && ehHorarioDeAlmoco(tempo.fracaoDia);

  const [confirmando, setConfirmando] = useState(false);

  const novoJogo = async () => {
    setConfirmando(false);
    const valores = new Uint32Array(1);
    crypto.getRandomValues(valores);
    await controlador.novoJogo(valores[0]!);
    window.location.reload();
  };

  return (
    <header className="barra-superior">
      <div className="marca">
        <span className="logo" aria-hidden>
          SE
        </span>
        <div>
          <strong>Sua empresa</strong>
          <small>Protótipo · Fase 2</small>
        </div>
      </div>

      <div className="relogio" aria-live="polite">
        <span className="data">{capitalizar(formatarPorExtenso(tempo.data))}</span>
        <span className="hora">{formatarHora(tempo.fracaoDia)}</span>
        <span className={`tipo-dia ${almoco ? 'almoco' : dia.expediente ? 'expediente' : 'folga'}`}>
          {almoco ? 'Horário de almoço' : dia.rotulo}
        </span>
      </div>

      <div className="controles">
        <div className="velocidades" role="group" aria-label="Velocidade do tempo">
          {BOTOES.map((b) => (
            <button
              key={b.velocidade}
              type="button"
              title={b.titulo}
              aria-pressed={tempo.velocidade === b.velocidade}
              className={tempo.velocidade === b.velocidade ? 'ativo' : ''}
              disabled={interacao !== null}
              onClick={() => controlador.definirVelocidade(b.velocidade)}
            >
              {b.rotulo}
            </button>
          ))}
        </div>
        <span className={`estado-save ${erroAoSalvar ? 'erro' : ''}`} title={erroAoSalvar ?? 'Salvamento automático'}>
          {erroAoSalvar ? 'Erro ao salvar' : salvoEm ? `Salvo às ${formatarHoraReal(salvoEm)}` : 'Salvamento automático'}
        </span>
        <button type="button" className="botao botao-secundario" onClick={() => setConfirmando(true)}>
          Novo jogo
        </button>
      </div>
      {confirmando && (
        <DialogoConfirmacao
          titulo="Começar um jogo novo?"
          texto="Todo o progresso atual será apagado. Esta ação não pode ser desfeita."
          rotuloConfirmar="Apagar e começar de novo"
          aoConfirmar={novoJogo}
          aoCancelar={() => setConfirmando(false)}
        />
      )}
    </header>
  );
}
