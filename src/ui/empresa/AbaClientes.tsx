import { useState } from 'react';
import {
  condicaoPorId,
  notasEmAberto,
  previsaoDeEntregas,
  projetosEmAndamento,
  simularAceite,
  totalAReceber,
  type ResultadoProposta,
} from '../../core/clientes/comercial';
import type { NotaFiscal, Oportunidade } from '../../core/clientes/tipos';
import { compararDatas, formatarCurta, type DataISO } from '../../core/datas/data';
import { formatarReais, lerReaisDigitados } from '../../core/dinheiro/dinheiro';
import { capacidadeDiaria, contextoComercial } from '../../core/empresa/empresa';
import type { ContextoEmpresa, EstadoEmpresa } from '../../core/empresa/tipos';

interface Props {
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  aoResponder: (id: number, valor: number) => ResultadoProposta;
  aoRecusar: (id: number) => void;
}

function horas(minutos: number): string {
  const h = minutos / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1).replace('.', ',')} h`;
}

export function AbaClientes({ empresa, contexto, data, aoResponder, aoRecusar }: Props) {
  const { comercial } = empresa;
  const ctx = contextoComercial(contexto);
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'ok' | 'erro' } | null>(null);
  const andamento = projetosEmAndamento(comercial);
  const capacidade = capacidadeDiaria(empresa, contexto);
  const previsao = previsaoDeEntregas(comercial, data, ctx, capacidade);
  const entregues = comercial.projetos.filter((p) => p.entregueEm !== null).slice(-5).reverse();
  const producao = contexto.economia.comercial.producao_do_dono_minutos_por_dia;
  const equipe = empresa.rh.funcionarios.length;

  const responder = (o: Oportunidade, valor: number) => {
    const r = aoResponder(o.id, valor);
    setAviso(
      r.aceita
        ? { texto: `Contrato fechado com ${o.cliente} por ${formatarReais(valor)}. O trabalho começa amanhã.`, tipo: 'ok' }
        : { texto: `${o.cliente} achou ${formatarReais(valor)} caro demais e foi procurar outra empresa.`, tipo: 'erro' },
    );
  };

  return (
    <div className="aba-clientes">
      <div className="reputacao">
        <span>Reputação</span>
        <div className="barra-progresso" aria-label={`Reputação ${comercial.reputacao} de 100`}>
          <span style={{ width: `${comercial.reputacao}%` }} />
        </div>
        <strong>{comercial.reputacao}/100</strong>
      </div>
      <p className="nota">
        {equipe === 0
          ? `Por enquanto, quem faz os projetos é você: ${horas(producao)} por dia de expediente (o resto do dia vai para administração e atendimento). `
          : `Você e ${equipe === 1 ? 'seu funcionário' : `seus ${equipe} funcionários`} rendem ${horas(capacidade)} por dia de expediente nos projetos (você: ${horas(producao)}). `}
        Entregar no prazo aumenta a reputação, que traz mais clientes, projetos maiores e
        clientes dispostos a pagar mais.
      </p>
      {aviso && <p className={aviso.tipo === 'ok' ? 'aviso-ok' : 'erro-campo'}>{aviso.texto}</p>}

      <h3>Pedidos de orçamento</h3>
      {comercial.oportunidades.length === 0 ? (
        <p className="nota">
          Nenhum cliente esperando resposta. O próximo deve aparecer por volta de{' '}
          {formatarCurta(compararDatas(comercial.proximaOportunidadeEm, data) > 0 ? comercial.proximaOportunidadeEm : data)}.
        </p>
      ) : (
        comercial.oportunidades.map((o) => (
          <CartaoProposta
            key={o.id}
            oportunidade={o}
            empresa={empresa}
            contexto={contexto}
            data={data}
            aoAceitar={(valor) => responder(o, valor)}
            aoRecusar={() => {
              aoRecusar(o.id);
              setAviso({ texto: `Você recusou o pedido de ${o.cliente}.`, tipo: 'ok' });
            }}
          />
        ))
      )}

      <h3>Projetos em andamento</h3>
      {andamento.length === 0 ? (
        <p className="nota">Nenhum projeto em andamento.</p>
      ) : (
        <table className="tabela">
          <thead>
            <tr>
              <th>Projeto</th>
              <th>Progresso</th>
              <th>Prazo</th>
              <th>Previsão</th>
              <th className="valor">Valor</th>
            </tr>
          </thead>
          <tbody>
            {andamento.map((p) => {
              const prevista = previsao.get(p.id);
              const vaiAtrasar = !prevista || compararDatas(prevista, p.prazo) > 0;
              return (
                <tr key={p.id}>
                  <td>
                    {p.nome}
                    <small className="detalhe">{p.cliente}</small>
                  </td>
                  <td className="progresso-projeto">
                    <div className="barra-progresso">
                      <span style={{ width: `${Math.floor((p.minutosFeitos / p.minutosTotais) * 100)}%` }} />
                    </div>
                    <small className="detalhe">
                      {horas(p.minutosFeitos)} de {horas(p.minutosTotais)}
                    </small>
                  </td>
                  <td className={p.atrasado ? 'negativo' : ''}>
                    {formatarCurta(p.prazo)}
                    {p.atrasado && <small className="detalhe negativo">atrasado</small>}
                  </td>
                  <td className={vaiAtrasar && !p.atrasado ? 'atencao' : ''}>
                    {prevista ? formatarCurta(prevista) : '—'}
                    {vaiAtrasar && !p.atrasado && <small className="detalhe">vai atrasar</small>}
                  </td>
                  <td className="valor">{formatarReais(p.valor)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <h3>Notas fiscais a receber · total {formatarReais(totalAReceber(comercial))}</h3>
      <TabelaNotas notas={notasEmAberto(comercial)} data={data} />

      {entregues.length > 0 && (
        <>
          <h3>Entregues recentemente</h3>
          <table className="tabela">
            <tbody>
              {entregues.map((p) => (
                <tr key={p.id}>
                  <td>{formatarCurta(p.entregueEm!)}</td>
                  <td>
                    {p.nome} · {p.cliente}
                  </td>
                  <td>{p.atrasado ? <span className="negativo">com atraso</span> : 'no prazo'}</td>
                  <td className="valor">{formatarReais(p.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

export function TabelaNotas({ notas, data }: { notas: NotaFiscal[]; data: DataISO }) {
  if (notas.length === 0) return <p className="nota">Nenhuma nota fiscal em aberto.</p>;
  return (
    <table className="tabela">
      <thead>
        <tr>
          <th>NF</th>
          <th>Cliente</th>
          <th>Emitida</th>
          <th>Vence</th>
          <th className="valor">Valor</th>
        </tr>
      </thead>
      <tbody>
        {notas.map((n) => {
          const atrasada = compararDatas(n.vencimento, data) < 0;
          return (
            <tr key={n.numero}>
              <td>{n.numero}</td>
              <td>
                {n.cliente}
                <small className="detalhe">{n.descricao}</small>
              </td>
              <td>{formatarCurta(n.data)}</td>
              <td className={atrasada ? 'negativo' : ''}>
                {formatarCurta(n.vencimento)}
                {atrasada && <small className="detalhe negativo">pagamento atrasado</small>}
              </td>
              <td className="valor">{formatarReais(n.valor)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CartaoProposta({
  oportunidade: o,
  empresa,
  contexto,
  data,
  aoAceitar,
  aoRecusar,
}: {
  oportunidade: Oportunidade;
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  aoAceitar: (valor: number) => void;
  aoRecusar: () => void;
}) {
  const [contra, setContra] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const sim = simularAceite(empresa.comercial, o, data, contextoComercial(contexto), capacidadeDiaria(empresa, contexto));
  const condicao = condicaoPorId(o.condicao, contexto.economia.comercial);
  const atrasaria = !sim.entrega || compararDatas(sim.entrega, sim.prazo) > 0;
  const precoHora = formatarReais(Math.round(o.valorSugerido / o.horas));

  const propor = () => {
    const valor = lerReaisDigitados(contra);
    if (valor === null || valor <= 0) {
      setErro('Digite um valor em reais, por exemplo 12.000,00.');
      return;
    }
    setErro(null);
    aoAceitar(valor);
  };

  return (
    <div className="cartao-proposta">
      <div className="cabecalho-proposta">
        <div>
          <strong>{o.cliente}</strong>
          <small>
            {o.nome} · cerca de {o.horas} h de trabalho · responda até {formatarCurta(o.validaAte)}
          </small>
        </div>
        <div className="valor-proposta">
          <strong>{formatarReais(o.valorSugerido)}</strong>
          <small>{precoHora} por hora</small>
        </div>
      </div>
      <ul className="detalhes-proposta">
        <li>
          Prazo: {o.prazoDias} dias de expediente (até {formatarCurta(sim.prazo)})
        </li>
        <li>Pagamento: {condicao.rotulo}</li>
        <li className={atrasaria ? 'negativo' : ''}>
          {sim.entrega
            ? `Se aceitar hoje, você termina por volta de ${formatarCurta(sim.entrega)}${atrasaria ? ': depois do prazo!' : '.'}`
            : 'Com a fila atual, você não daria conta deste projeto.'}
        </li>
        {sim.atrasariaOutros.length > 0 && (
          <li className="negativo">Aceitar faria atrasar: {sim.atrasariaOutros.join(', ')}.</li>
        )}
      </ul>
      <div className="acoes-proposta">
        <button type="button" className="botao botao-aceitar" onClick={() => aoAceitar(o.valorSugerido)}>
          Aceitar por {formatarReais(o.valorSugerido)}
        </button>
        <span className="entrada-reais">
          <span>R$</span>
          <input
            inputMode="decimal"
            aria-label={`Contraproposta para ${o.cliente}`}
            placeholder="outro valor"
            value={contra}
            onChange={(e) => setContra(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') propor();
            }}
          />
        </span>
        <button type="button" className="botao" onClick={propor}>
          Propor
        </button>
        <button type="button" className="botao botao-recusar" onClick={aoRecusar}>
          Recusar
        </button>
      </div>
      {erro && <p className="erro-campo">{erro}</p>}
      <small className="nota">Pedir mais que o cliente aceita pagar faz ele desistir. Quanto melhor a reputação, mais ele aceita.</small>
    </div>
  );
}
