import { useState } from 'react';
import { formatarCurta, type DataISO } from '../../core/datas/data';
import { formatarReais } from '../../core/dinheiro/dinheiro';
import type { ResultadoDesligamento, SimulacaoDesligamento } from '../../core/empresa/empresa';
import type { ContextoEmpresa } from '../../core/empresa/tipos';
import { vigenciaEm } from '../../core/legislacao/tabelas';
import type { Desligamento, Funcionario, TipoAviso } from '../../core/rh/tipos';
import type { CalculoRescisao, ModalidadeDesligamento } from '../../core/tributos/rescisao';

export interface AcoesDesligamento {
  simularDesligamento: (funcionarioId: number) => SimulacaoDesligamento;
  desligar: (funcionarioId: number, modalidade: ModalidadeDesligamento, aviso: TipoAviso) => ResultadoDesligamento;
  proporAcordo: (funcionarioId: number) => ResultadoDesligamento;
  manterExperiencia: (funcionarioId: number) => void;
}

/** A escolha à espera de confirmação. */
interface Escolha {
  modalidade: ModalidadeDesligamento;
  aviso: TipoAviso;
  pergunta: string;
}

/** Mensagem depois da decisão. */
export function textoDoResultado(nome: string, r: ResultadoDesligamento): string {
  switch (r.tipo) {
    case 'desligado':
      return `${nome} foi desligado(a). A rescisão (${formatarReais(r.desligamento.calculo.custoTotal)}) aparece em Contas e é paga em até 10 dias.`;
    case 'cumprindo_aviso':
      return `${nome} cumpre aviso-prévio até ${formatarCurta(r.ultimoDia)}. A rescisão é feita no dia seguinte.`;
    case 'encerra_no_termino':
      return `O contrato de ${nome} acaba no fim da experiência, em ${formatarCurta(r.ultimoDia)}. A rescisão é feita no dia seguinte.`;
    case 'acordo_recusado':
      return `${nome} recusou o acordo. Dá para tentar de novo depois de ${formatarCurta(r.ate)}.`;
  }
}

/** Termo de rescisão: verbas, descontos, FGTS e o custo total. */
export function TabelaRescisao({ calculo: c }: { calculo: CalculoRescisao }) {
  return (
    <table className="tabela tabela-rescisao">
      <tbody>
        {c.verbas.map((v) => (
          <tr key={v.id}>
            <td>
              {v.descricao}
              <small className="detalhe">{v.referencia}</small>
            </td>
            <td className="valor">{formatarReais(v.valor)}</td>
          </tr>
        ))}
        <tr className="subtotal">
          <td>Total das verbas</td>
          <td className="valor">{formatarReais(c.bruto)}</td>
        </tr>
        <tr>
          <td>INSS descontado</td>
          <td className="valor">− {formatarReais(c.inss)}</td>
        </tr>
        <tr>
          <td>IRRF descontado</td>
          <td className="valor">− {formatarReais(c.irrf)}</td>
        </tr>
        <tr className="subtotal">
          <td>Funcionário recebe (líquido)</td>
          <td className="valor">{formatarReais(c.liquido)}</td>
        </tr>
        <tr>
          <td>FGTS do mês (8%, sem as férias indenizadas)</td>
          <td className="valor">+ {formatarReais(c.fgtsRescisorio)}</td>
        </tr>
        <tr>
          <td>
            Multa do FGTS ({c.percentualMulta.replace('.', ',')}%)
            {c.multaFgts > 0 && <small className="detalhe">sobre {formatarReais(c.baseMulta)} depositados no contrato</small>}
          </td>
          <td className="valor">+ {formatarReais(c.multaFgts)}</td>
        </tr>
        <tr className="total">
          <td>Custo para a empresa</td>
          <td className="valor">{formatarReais(c.custoTotal)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Direitos({ calculo: c }: { calculo: CalculoRescisao }) {
  const saque = c.percentualSaqueFgts && c.percentualSaqueFgts !== '100' && c.sacaFgts ? `Saca ${c.percentualSaqueFgts}% do FGTS` : c.sacaFgts ? 'Saca o FGTS' : 'Não saca o FGTS';
  return (
    <small className="nota">
      {saque} · {c.seguroDesemprego ? 'tem seguro-desemprego' : 'sem seguro-desemprego'}
    </small>
  );
}

function CartaoOpcao({
  titulo,
  descricao,
  calculo,
  rotuloValor,
  extra,
  rotuloBotao,
  indisponivel,
  aoEscolher,
}: {
  titulo: string;
  descricao: React.ReactNode;
  calculo: CalculoRescisao;
  rotuloValor: string;
  extra?: React.ReactNode;
  rotuloBotao: string;
  indisponivel?: boolean;
  aoEscolher?: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className={`opcao-desligamento${indisponivel ? ' indisponivel' : ''}`}>
      <strong className="titulo-opcao">{titulo}</strong>
      <div className="descricao-opcao">{descricao}</div>
      <div className="valor-opcao">
        <small>{rotuloValor}</small>
        <strong>{formatarReais(calculo.custoTotal)}</strong>
        <small>
          {formatarReais(calculo.bruto)} em verbas + {formatarReais(calculo.fgtsRescisorio + calculo.multaFgts)} de FGTS
          {calculo.multaFgts > 0 ? ' e multa' : ''}
        </small>
      </div>
      {extra}
      <Direitos calculo={calculo} />
      <button type="button" className="link" onClick={() => setAberto(!aberto)}>
        {aberto ? 'Esconder as verbas' : 'Ver as verbas'}
      </button>
      {aberto && <TabelaRescisao calculo={calculo} />}
      <button type="button" className={`botao ${indisponivel ? '' : 'botao-perigo'}`} disabled={indisponivel} onClick={aoEscolher}>
        {rotuloBotao}
      </button>
    </div>
  );
}

/** Comparação das formas de desligar o funcionário hoje, com confirmação. */
export function PainelDesligamento({
  funcionario: f,
  contexto,
  data,
  acoes,
  aoFechar,
  avisar,
}: {
  funcionario: Funcionario;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesDesligamento;
  aoFechar: () => void;
  avisar: (texto: string, tipo: 'ok' | 'erro') => void;
}) {
  const [confirmando, setConfirmando] = useState<Escolha | null>(null);
  let sim: SimulacaoDesligamento;
  try {
    sim = acoes.simularDesligamento(f.id);
  } catch (e) {
    return <p className="erro-campo">{e instanceof Error ? e.message : String(e)}</p>;
  }
  const justa = vigenciaEm(contexto.legislacao.clt, data).vigencia.rescisao.modalidades.justa_causa;
  const t = sim.trabalhado;
  const exp = sim.experiencia;

  const executar = (acao: () => ResultadoDesligamento) => {
    try {
      avisar(textoDoResultado(f.nome, acao()), 'ok');
      aoFechar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : String(e), 'erro');
      setConfirmando(null);
    }
  };
  const confirmar = (e: Escolha) =>
    executar(() => (e.modalidade === 'acordo_entre_as_partes' ? acoes.proporAcordo(f.id) : acoes.desligar(f.id, e.modalidade, e.aviso)));

  const cartaoJustaCausa = (
    <CartaoOpcao
      titulo="Por justa causa"
      descricao={
        <>
          {sim.justaCausaPermitida ? <span className="ok-campo">Possível.</span> : <span className="erro-campo">Indisponível.</span>}{' '}
          {sim.motivoSemJustaCausa}
          <details className="quando-justa-causa">
            <summary>Quando a justa causa é possível?</summary>
            {justa?.exige && <>Ela exige {justa.exige}, por exemplo:</>}
            {justa?.exemplos_de_falta_grave && (
              <ul className="detalhes-proposta">
                {justa.exemplos_de_falta_grave.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            {justa?.sem_motivo && <>Sem motivo, {justa.sem_motivo}.</>}
          </details>
        </>
      }
      calculo={sim.justaCausa}
      rotuloValor={sim.justaCausaPermitida ? 'Custo da rescisão' : 'Se fosse possível, custaria'}
      rotuloBotao={sim.justaCausaPermitida ? 'Desligar por justa causa' : 'Indisponível'}
      indisponivel={!sim.justaCausaPermitida}
      aoEscolher={() =>
        setConfirmando({
          modalidade: 'justa_causa',
          aviso: 'indenizado',
          pergunta: `Desligar ${f.nome} hoje por justa causa? Recebe só o saldo de salário e as férias vencidas: ${formatarReais(sim.justaCausa.custoTotal)}.`,
        })
      }
    />
  );

  return (
    <div className="painel-desligamento">
      <div className="cabecalho-vaga">
        <strong>Desligar {f.nome}</strong>
        <small>
          Admissão em {formatarCurta(f.admissao)} ·{' '}
          {exp ? (
            <>experiência até {formatarCurta(exp.termino)}</>
          ) : (
            <>
              aviso-prévio de {sim.diasDeAviso} dias{sim.diasDeAviso > 30 ? ' (30 + 3 por ano completo)' : ''}
            </>
          )}
        </small>
        <button type="button" className="botao" onClick={aoFechar}>
          Voltar
        </button>
      </div>

      {sim.bloqueio ? (
        <p className="erro-campo">{sim.bloqueio}</p>
      ) : confirmando ? (
        <div className="confirmar-desligamento">
          <p>{confirmando.pergunta} Não dá para desfazer.</p>
          <div className="acoes-proposta">
            <button type="button" className="botao botao-perigo" onClick={() => confirmar(confirmando)}>
              Confirmar
            </button>
            <button type="button" className="botao" onClick={() => setConfirmando(null)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : exp ? (
        <div className="opcoes-desligamento">
          <CartaoOpcao
            titulo="Encerrar a experiência agora"
            descricao={
              <>
                Sai hoje, sem aviso-prévio. Como o contrato tinha data para acabar, a empresa paga metade do salário dos {exp.diasRestantes}{' '}
                dias que faltavam (CLT, art. 479) e a multa de 40% do FGTS.
              </>
            }
            calculo={exp.antecipada}
            rotuloValor="Custo da rescisão"
            rotuloBotao="Encerrar hoje"
            aoEscolher={() =>
              setConfirmando({
                modalidade: 'rescisao_antecipada_experiencia',
                aviso: 'indenizado',
                pergunta: `Encerrar hoje a experiência de ${f.nome}? A rescisão custa ${formatarReais(exp.antecipada.custoTotal)}.`,
              })
            }
          />
          {exp.encerrarNoTermino ? (
            <div className="opcao-desligamento">
              <strong className="titulo-opcao">Não continuar depois de {formatarCurta(exp.termino)}</strong>
              <div className="descricao-opcao">
                Já decidido: o contrato acaba no término da experiência, sem aviso e sem multa. A rescisão estimada é de{' '}
                {formatarReais(exp.noTermino.custoTotal)}.
              </div>
              <button
                type="button"
                className="botao"
                onClick={() => {
                  acoes.manterExperiencia(f.id);
                  avisar(`O contrato de ${f.nome} segue depois da experiência.`, 'ok');
                  aoFechar();
                }}
              >
                Mudar de ideia: manter
              </button>
            </div>
          ) : (
            <CartaoOpcao
              titulo={`Não continuar depois de ${formatarCurta(exp.termino)}`}
              descricao={<>Trabalha até o fim da experiência e sai sem aviso-prévio e sem multa. Saldo, 13º e férias proporcionais são pagos.</>}
              calculo={exp.noTermino}
              rotuloValor="Rescisão no término (estimativa)"
              rotuloBotao="Não continuar"
              aoEscolher={() =>
                setConfirmando({
                  modalidade: 'termino_contrato_prazo_determinado',
                  aviso: 'trabalhado',
                  pergunta: `Encerrar o contrato de ${f.nome} no fim da experiência (${formatarCurta(exp.termino)})?`,
                })
              }
            />
          )}
          {cartaoJustaCausa}
        </div>
      ) : (
        <div className="opcoes-desligamento">
          <CartaoOpcao
            titulo="Sem justa causa, aviso indenizado"
            descricao={
              <>
                Sai hoje. Você paga os {sim.diasDeAviso} dias de aviso sem trabalho, e eles contam para o 13º e as férias (até{' '}
                {formatarCurta(sim.indenizado.dataProjetada)}).
              </>
            }
            calculo={sim.indenizado}
            rotuloValor="Custo da rescisão"
            rotuloBotao="Desligar hoje"
            aoEscolher={() =>
              setConfirmando({
                modalidade: 'sem_justa_causa',
                aviso: 'indenizado',
                pergunta: `Desligar ${f.nome} hoje, sem justa causa, com aviso indenizado? A rescisão custa ${formatarReais(sim.indenizado.custoTotal)}.`,
              })
            }
          />
          <CartaoOpcao
            titulo="Sem justa causa, aviso trabalhado"
            descricao={
              <>
                Trabalha até {formatarCurta(t.ultimoDia)} com 2 horas a menos por dia (rende menos). O salário desses dias continua na
                folha.{t.diasIndenizados > 0 ? ` Os ${t.diasIndenizados} dias além dos 30 são pagos na rescisão.` : ''}
              </>
            }
            calculo={t.calculo}
            rotuloValor="Rescisão no fim do aviso (estimativa)"
            extra={<small className="nota">Mais os salários do período: cerca de {formatarReais(t.salariosNoAviso)}.</small>}
            rotuloBotao="Dar aviso-prévio"
            aoEscolher={() =>
              setConfirmando({
                modalidade: 'sem_justa_causa',
                aviso: 'trabalhado',
                pergunta: `Dar aviso-prévio a ${f.nome}? Trabalha até ${formatarCurta(t.ultimoDia)} e a rescisão custa cerca de ${formatarReais(t.calculo.custoTotal)}.`,
              })
            }
          />
          <CartaoOpcao
            titulo="Acordo entre as partes"
            descricao={
              <>
                Sai hoje com metade do aviso indenizado e multa de 20% do FGTS; saca 80% do FGTS e não tem seguro-desemprego (CLT, art.
                484-A). {sim.motivoAcordo}
              </>
            }
            calculo={sim.acordo}
            rotuloValor="Custo se aceitar"
            rotuloBotao={sim.acordoDisponivel ? 'Propor acordo' : 'Indisponível'}
            indisponivel={!sim.acordoDisponivel}
            aoEscolher={() =>
              setConfirmando({
                modalidade: 'acordo_entre_as_partes',
                aviso: 'indenizado',
                pergunta: `Propor um acordo a ${f.nome}? Se aceitar, sai hoje e a rescisão custa ${formatarReais(sim.acordo.custoTotal)}. Se recusar, só dá para tentar de novo em 30 dias.`,
              })
            }
          />
          {cartaoJustaCausa}
        </div>
      )}
    </div>
  );
}

const ROTULO_MODALIDADE: Record<ModalidadeDesligamento, string> = {
  sem_justa_causa: 'sem justa causa',
  justa_causa: 'por justa causa',
  pedido_de_demissao: 'a pedido do funcionário',
  acordo_entre_as_partes: 'por acordo',
  termino_contrato_prazo_determinado: 'no fim da experiência',
  rescisao_antecipada_experiencia: 'antes do fim da experiência',
};

/** Rescisões já feitas, com o termo de cada uma. */
export function HistoricoDesligamentos({ desligamentos }: { desligamentos: Desligamento[] }) {
  return (
    <>
      <h3>Desligamentos</h3>
      {[...desligamentos].reverse().map((d) => (
        <ItemHistorico key={`${d.funcionario.id}-${d.calculo.ultimoDia}`} desligamento={d} />
      ))}
    </>
  );
}

function ItemHistorico({ desligamento: d }: { desligamento: Desligamento }) {
  const [aberto, setAberto] = useState(false);
  const f = d.funcionario;
  return (
    <div className="cartao-proposta">
      <div className="cabecalho-proposta">
        <div>
          <strong>{f.nome}</strong>
          <small>
            {f.cargo} · de {formatarCurta(f.admissao)} a {formatarCurta(d.calculo.ultimoDia)} · {ROTULO_MODALIDADE[d.modalidade]}
            {d.aviso && d.modalidade !== 'acordo_entre_as_partes' ? `, aviso ${d.aviso}` : ''}
          </small>
        </div>
        <div className="valor-proposta">
          <strong>{formatarReais(d.calculo.custoTotal)}</strong>
          <small>custo da rescisão</small>
        </div>
      </div>
      <button type="button" className="link" onClick={() => setAberto(!aberto)}>
        {aberto ? 'Esconder o termo de rescisão' : 'Ver o termo de rescisão'}
      </button>
      {aberto && <TabelaRescisao calculo={d.calculo} />}
    </div>
  );
}
