import { useEffect, useRef, useState } from 'react';
import { formatarCurta, type DataISO } from '../../core/datas/data';
import { formatarReais, lerReaisDigitados } from '../../core/dinheiro/dinheiro';
import {
  calcularProLaboreEm,
  cidadePorId,
  contasEmAberto,
  custoMensalFixo,
  mesesDeFolego,
  nomeDaCompetencia,
  salarioMinimoEm,
} from '../../core/empresa/empresa';
import { progressoDoObjetivo } from '../../core/empresa/objetivos';
import type { ContextoEmpresa, EstadoEmpresa } from '../../core/empresa/tipos';
import { vigenciaEm } from '../../core/legislacao/tabelas';
import { Logotipo } from '../componentes/Logotipo';

export type AbaPainel = 'resumo' | 'contas' | 'extrato' | 'empresa';

const ABAS: { id: AbaPainel; rotulo: string }[] = [
  { id: 'resumo', rotulo: 'Resumo' },
  { id: 'contas', rotulo: 'Contas a pagar' },
  { id: 'extrato', rotulo: 'Extrato' },
  { id: 'empresa', rotulo: 'Empresa' },
];

interface Props {
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  abaInicial: AbaPainel;
  aoFechar: () => void;
  aoAlterarProLabore: (valor: number) => void;
}

function Valor({ centavos }: { centavos: number }) {
  return <span className={centavos < 0 ? 'negativo' : ''}>{formatarReais(centavos)}</span>;
}

export function PainelEmpresa({ empresa, contexto, data, abaInicial, aoFechar, aoAlterarProLabore }: Props) {
  const [aba, setAba] = useState<AbaPainel>(abaInicial);
  const fechar = useRef<HTMLButtonElement>(null);
  useEffect(() => fechar.current?.focus(), []);

  const cor = contexto.economia.inicial.logotipos.cores.find((c) => c.id === empresa.dados.logotipo.cor)?.hex ?? '#888';

  return (
    <div className="fundo-dialogo" onClick={aoFechar}>
      <div
        className="dialogo painel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-painel"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
        }}
      >
        <header className="cabecalho-painel">
          <Logotipo simbolo={empresa.dados.logotipo.simbolo} cor={cor} tamanho={36} />
          <div>
            <h2 id="titulo-painel">{empresa.dados.nomeFantasia}</h2>
            <small>{empresa.dados.razaoSocial}</small>
          </div>
          <div className="saldo-painel">
            <small>Saldo em conta</small>
            <strong>
              <Valor centavos={empresa.saldo} />
            </strong>
          </div>
        </header>

        <nav className="abas" role="tablist">
          {ABAS.map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={aba === a.id}
              className={aba === a.id ? 'ativa' : ''}
              onClick={() => setAba(a.id)}
            >
              {a.rotulo}
            </button>
          ))}
        </nav>

        <div className="conteudo-painel" role="tabpanel">
          {aba === 'resumo' && <AbaResumo empresa={empresa} contexto={contexto} />}
          {aba === 'contas' && <AbaContas empresa={empresa} />}
          {aba === 'extrato' && <AbaExtrato empresa={empresa} />}
          {aba === 'empresa' && (
            <AbaEmpresa empresa={empresa} contexto={contexto} data={data} aoAlterarProLabore={aoAlterarProLabore} />
          )}
        </div>

        <div className="rodape-dialogo">
          <span className="nota">Jogo pausado enquanto o painel estiver aberto.</span>
          <button ref={fechar} type="button" onClick={aoFechar}>
            Fechar <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

function AbaResumo({ empresa, contexto }: { empresa: EstadoEmpresa; contexto: ContextoEmpresa }) {
  const custo = custoMensalFixo(empresa.dados.cidade, empresa.dados.proLabore, contexto);
  const folego = mesesDeFolego(empresa.saldo, custo);
  const proximas = contasEmAberto(empresa).slice(0, 5);
  const objetivo = contexto.economia.inicial.objetivos.find((o) => o.id === empresa.dados.objetivo);
  const progresso = objetivo ? progressoDoObjetivo(objetivo, empresa) : null;
  const ultimo = empresa.fechamentos[empresa.fechamentos.length - 1];

  return (
    <div className="resumo">
      <div className="indicadores">
        <div className="indicador">
          <small>Saldo</small>
          <strong>
            <Valor centavos={empresa.saldo} />
          </strong>
        </div>
        <div className="indicador">
          <small>Custo fixo por mês</small>
          <strong>{formatarReais(custo)}</strong>
        </div>
        <div className="indicador">
          <small>Fôlego sem faturar</small>
          <strong>
            {folego} {folego === 1 ? 'mês' : 'meses'}
          </strong>
        </div>
        <div className="indicador">
          <small>Faturamento</small>
          <strong>{formatarReais(0)}</strong>
          <small>Ainda sem clientes</small>
        </div>
      </div>

      {progresso && objetivo && (
        <div className="objetivo">
          <div>
            <strong>Objetivo: {objetivo.titulo}</strong>
            <small>{objetivo.descricao}</small>
          </div>
          <div className="barra-progresso" aria-label={progresso.texto}>
            <span style={{ width: `${Math.round(progresso.fracao * 100)}%` }} />
          </div>
          <small>{progresso.concluido ? 'Concluído!' : progresso.texto}</small>
        </div>
      )}

      <h3>Próximos vencimentos</h3>
      {proximas.length === 0 ? (
        <p className="nota">Nenhuma conta em aberto.</p>
      ) : (
        <table className="tabela">
          <tbody>
            {proximas.map((c) => (
              <tr key={c.id}>
                <td>{formatarCurta(c.vencimento)}</td>
                <td>{c.descricao}</td>
                <td className="valor">{formatarReais(c.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {ultimo && (
        <p className="nota">
          Último mês fechado ({nomeDaCompetencia(ultimo.competencia)}): entradas {formatarReais(ultimo.entradas)}, saídas{' '}
          {formatarReais(ultimo.saidas)}, saldo final {formatarReais(ultimo.saldoFinal)}.
        </p>
      )}
    </div>
  );
}

function AbaContas({ empresa }: { empresa: EstadoEmpresa }) {
  const abertas = contasEmAberto(empresa);
  const total = abertas.reduce((s, c) => s + c.valor, 0);
  const pagas = empresa.contas.filter((c) => c.pagaEm !== null).slice(-10).reverse();
  return (
    <div>
      <p className="nota">
        As contas são pagas automaticamente no vencimento (débito automático). Vencimento em fim de semana ou feriado passa
        para o próximo dia útil; os tributos são antecipados para o dia útil anterior.
      </p>
      <h3>Em aberto · total {formatarReais(total)}</h3>
      <table className="tabela">
        <thead>
          <tr>
            <th>Vence</th>
            <th>Conta</th>
            <th>Mês</th>
            <th className="valor">Valor</th>
          </tr>
        </thead>
        <tbody>
          {abertas.map((c) => (
            <tr key={c.id} title={c.detalhe}>
              <td>{formatarCurta(c.vencimento)}</td>
              <td>
                {c.descricao}
                {c.detalhe && <small className="detalhe">{c.detalhe}</small>}
              </td>
              <td>{nomeDaCompetencia(c.competencia)}</td>
              <td className="valor">{formatarReais(c.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pagas.length > 0 && (
        <>
          <h3>Pagas recentemente</h3>
          <table className="tabela">
            <tbody>
              {pagas.map((c) => (
                <tr key={c.id}>
                  <td>{formatarCurta(c.pagaEm!)}</td>
                  <td>{c.descricao}</td>
                  <td className="valor">{formatarReais(c.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function AbaExtrato({ empresa }: { empresa: EstadoEmpresa }) {
  const linhas = [...empresa.extrato].reverse();
  return (
    <table className="tabela">
      <thead>
        <tr>
          <th>Data</th>
          <th>Descrição</th>
          <th className="valor">Valor</th>
          <th className="valor">Saldo</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.id}>
            <td>{formatarCurta(l.data)}</td>
            <td>{l.descricao}</td>
            <td className="valor">
              <Valor centavos={l.valor} />
            </td>
            <td className="valor">
              <Valor centavos={l.saldoApos} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AbaEmpresa({
  empresa,
  contexto,
  data,
  aoAlterarProLabore,
}: {
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  aoAlterarProLabore: (valor: number) => void;
}) {
  const { dados } = empresa;
  const tipo = vigenciaEm(contexto.legislacao.naturezas, data).vigencia.tipos.find((t) => t.codigo === dados.naturezaJuridica);
  const segmento = contexto.economia.segmentos.find((s) => s.segmento === dados.segmento);
  const cidade = cidadePorId(dados.cidade, contexto);
  const minimo = salarioMinimoEm(data, contexto);
  const [texto, setTexto] = useState(formatarReais(dados.proLabore).replace('R$ ', ''));
  const [erro, setErro] = useState<string | null>(null);
  const valor = lerReaisDigitados(texto);
  const calculo = valor !== null && valor >= minimo ? calcularProLaboreEm(valor, data, contexto) : null;

  const salvar = () => {
    if (valor === null || valor < minimo) {
      setErro(`Digite um valor de pelo menos ${formatarReais(minimo)}.`);
      return;
    }
    setErro(null);
    aoAlterarProLabore(valor);
  };

  return (
    <div className="aba-empresa">
      <dl className="ficha">
        <dt>Razão social</dt>
        <dd>{dados.razaoSocial}</dd>
        <dt>Nome fantasia</dt>
        <dd>{dados.nomeFantasia}</dd>
        <dt>Tipo</dt>
        <dd>
          {tipo ? `${tipo.nome} (${tipo.sigla}) · responsabilidade ${tipo.responsabilidade}` : dados.naturezaJuridica}
        </dd>
        <dt>Atividade</dt>
        <dd>{segmento ? `${segmento.nome} · CNAE ${segmento.cnae.codigo}` : dados.segmento}</dd>
        <dt>Regime tributário</dt>
        <dd>Simples Nacional</dd>
        <dt>Cidade</dt>
        <dd>{cidade ? `${cidade.nome} (${cidade.uf})` : dados.cidade}</dd>
        <dt>Abertura</dt>
        <dd>{formatarCurta(empresa.dataAbertura)}</dd>
        <dt>Capital social</dt>
        <dd>{formatarReais(dados.capitalInicial)}</dd>
      </dl>

      <h3>Pró-labore</h3>
      <p className="nota">
        Retirada mensal do dono, paga no último dia útil do mês. A empresa retém 11% de INSS e o IRRF e recolhe os dois
        num DARF até o dia 20 do mês seguinte. A mudança vale para o mês atual se o pró-labore dele ainda não foi pago.
      </p>
      <div className="editar-pro-labore">
        <span className="entrada-reais">
          <span>R$</span>
          <input
            inputMode="decimal"
            aria-label="Novo pró-labore"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') salvar();
            }}
          />
        </span>
        <button type="button" className="botao" onClick={salvar} disabled={valor === dados.proLabore}>
          Salvar
        </button>
      </div>
      {calculo && (
        <dl className="calculo-pro-labore">
          <dt>Bruto</dt>
          <dd>{formatarReais(calculo.bruto)}</dd>
          <dt>INSS retido</dt>
          <dd>− {formatarReais(calculo.inss)}</dd>
          <dt>IRRF</dt>
          <dd>− {formatarReais(calculo.irrf.imposto)}</dd>
          <dt>Líquido</dt>
          <dd>
            <strong>{formatarReais(calculo.liquido)}</strong>
          </dd>
        </dl>
      )}
      {erro && <p className="erro-campo">{erro}</p>}
    </div>
  );
}
