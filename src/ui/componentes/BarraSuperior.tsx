import { useState } from 'react';
import type { ControladorJogo, Instantaneo } from '../../app/controlador';
import type { Velocidade } from '../../core/config/jogo';
import { formatarPorExtenso } from '../../core/datas/data';
import { formatarReais } from '../../core/dinheiro/dinheiro';
import type { ContextoEmpresa } from '../../core/empresa/tipos';
import type { Calendario } from '../../core/tempo/calendario';
import { ehHorarioDeAlmoco, formatarHora } from '../../core/tempo/relogio';
import { DialogoConfirmacao } from './DialogoConfirmacao';
import { Logotipo } from './Logotipo';

interface Props {
  controlador: ControladorJogo;
  instantaneo: Instantaneo;
  calendario: Calendario;
  contexto: ContextoEmpresa;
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

export function BarraSuperior({ controlador, instantaneo, calendario, contexto }: Props) {
  const { tempo, interacao, fechamento, empresa, salvoEm, erroAoSalvar, nuvem } = instantaneo;
  const naConta = nuvem.situacao === 'ativa';
  const corLogo = empresa
    ? (contexto.economia.inicial.logotipos.cores.find((c) => c.id === empresa.dados.logotipo.cor)?.hex ?? '#888888')
    : null;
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
        {empresa && corLogo ? (
          <Logotipo simbolo={empresa.dados.logotipo.simbolo} cor={corLogo} tamanho={36} />
        ) : (
          <span className="logo" aria-hidden>
            SE
          </span>
        )}
        <div>
          <strong>{empresa ? empresa.dados.nomeFantasia : 'Simulador Empresarial'}</strong>
          {empresa ? (
            <small className={`saldo ${empresa.saldo < 0 ? 'negativo' : ''}`} title="Saldo em conta">
              {formatarReais(empresa.saldo)}
            </small>
          ) : (
            <small>Versão de testes</small>
          )}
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
              disabled={interacao !== null || fechamento !== null || empresa === null}
              onClick={() => controlador.definirVelocidade(b.velocidade)}
            >
              {b.rotulo}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`estado-save ${erroAoSalvar ? 'erro' : ''} ${naConta ? 'na-conta' : ''}`}
          title={erroAoSalvar ?? (naConta ? 'Salvo na sua conta Claude. Clique para ver.' : 'Salvo neste navegador. Clique para ver.')}
          disabled={interacao !== null || fechamento !== null}
          onClick={() => controlador.abrirInteracao({ id: 'save', titulo: 'Jogo salvo', texto: '', acao: 'save' })}
        >
          {erroAoSalvar
            ? 'Erro ao salvar'
            : `${salvoEm ? `Salvo às ${formatarHoraReal(salvoEm)}` : 'Salvamento automático'}${naConta ? ' na conta' : ''}`}
        </button>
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
