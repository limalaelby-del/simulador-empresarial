import { useEffect, useRef } from 'react';
import { formatarReais } from '../../core/dinheiro/dinheiro';
import { nomeDaCompetencia } from '../../core/empresa/empresa';
import { progressoDoObjetivo } from '../../core/empresa/objetivos';
import type { ContextoEmpresa, EstadoEmpresa, FechamentoMensal } from '../../core/empresa/tipos';

interface Props {
  fechamento: FechamentoMensal;
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  aoFechar: () => void;
}

/** Resumo do mês que acabou (pausa automática, D-007). */
export function DialogoFechamento({ fechamento, empresa, contexto, aoFechar }: Props) {
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => botao.current?.focus(), []);
  const objetivo = contexto.economia.inicial.objetivos.find((o) => o.id === empresa.dados.objetivo);
  const progresso = objetivo ? progressoDoObjetivo(objetivo, empresa) : null;
  // O capital inicial entra como depósito, mas não é ganho da operação: fica de fora do resultado.
  const capital = empresa.extrato
    .filter((l) => l.categoria === 'capital' && l.data.startsWith(fechamento.competencia))
    .reduce((s, l) => s + l.valor, 0);
  const resultado = fechamento.entradas - capital - fechamento.saidas;
  const apuracao = empresa.fiscal.find((a) => a.competencia === fechamento.competencia);

  return (
    <div className="fundo-dialogo">
      <div className="dialogo fechamento" role="dialog" aria-modal="true" aria-labelledby="titulo-fechamento">
        <h2 id="titulo-fechamento">Fechamento de {nomeDaCompetencia(fechamento.competencia)}</h2>
        <table className="tabela">
          <tbody>
            <tr>
              <td>Saldo no início do mês</td>
              <td className="valor">{formatarReais(fechamento.saldoInicial)}</td>
            </tr>
            <tr>
              <td>Entradas</td>
              <td className="valor">{formatarReais(fechamento.entradas)}</td>
            </tr>
            <tr>
              <td>Saídas</td>
              <td className="valor">− {formatarReais(fechamento.saidas)}</td>
            </tr>
            {apuracao && (
              <tr>
                <td>
                  Faturado (notas emitidas)
                  {apuracao.das > 0 && <small className="detalhe">DAS de {formatarReais(apuracao.das)} vence no dia 20</small>}
                </td>
                <td className="valor">{formatarReais(apuracao.receita)}</td>
              </tr>
            )}
            <tr className="total">
              <td>Saldo no fim do mês</td>
              <td className={`valor ${fechamento.saldoFinal < 0 ? 'negativo' : ''}`}>{formatarReais(fechamento.saldoFinal)}</td>
            </tr>
          </tbody>
        </table>
        <p className="nota">
          {capital > 0 && `As entradas incluem o capital inicial de ${formatarReais(capital)}. `}
          {resultado >= 0
            ? `${capital > 0 ? 'Sem contar o capital, o' : 'O'} caixa cresceu ${formatarReais(resultado)} no mês.`
            : `${capital > 0 ? 'Sem contar o capital, o' : 'O'} caixa diminuiu ${formatarReais(-resultado)} no mês.${apuracao && apuracao.receita === 0 ? ' Sem projetos faturados, a empresa só tem despesas: atenda os clientes na recepção.' : ''}`}
        </p>
        {progresso && objetivo && (
          <p className="nota">
            Objetivo "{objetivo.titulo}": {progresso.concluido ? 'concluído!' : progresso.texto}.
          </p>
        )}
        <div className="rodape-dialogo">
          <span className="nota">Jogo pausado no fechamento do mês.</span>
          <button
            ref={botao}
            type="button"
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
            }}
            onClick={aoFechar}
          >
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}
