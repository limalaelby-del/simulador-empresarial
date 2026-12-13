import { useState } from 'react';
import { compararDatas, formatarCurta, type DataISO } from '../../core/datas/data';
import { formatarReais, lerReaisDigitados, reaisParaCentavos } from '../../core/dinheiro/dinheiro';
import { capacidadeDiaria, custoDoSalario, custoMensalDaEquipe, estacaoLivreDaEmpresa, salarioMinimoEm } from '../../core/empresa/empresa';
import type { ContextoEmpresa, EstadoEmpresa } from '../../core/empresa/tipos';
import {
  candidatoAtivo,
  chanceDeCandidatura,
  nivelPorId,
  perguntasDisponiveis,
  producaoDiaria,
  salarioDeMercado,
  type NovaVaga,
  type ResultadoProposta,
} from '../../core/rh/recrutamento';
import { idContaDecimo } from '../../core/empresa/folhaEmpresa';
import { vigenciaEm } from '../../core/legislacao/tabelas';
import { feriasNoDia, ocorrenciasPendentes, presencaNoDia } from '../../core/rh/equipe';
import type { Candidato, Faixa, Funcionario, Vaga } from '../../core/rh/tipos';
import { fimDasFerias } from '../../core/tributos/ferias';
import { HistoricoDesligamentos, PainelDesligamento, type AcoesDesligamento } from './Desligamento';
import { ControleHorasExtras, PainelFerias, PainelOcorrencias, PainelPropostaExterna, PainelSalario, type AcoesGestao } from './GestaoFuncionario';

export interface AcoesEquipe extends AcoesDesligamento, AcoesGestao {
  publicarVaga: (nova: NovaVaga) => void;
  cancelarVaga: (id: number) => void;
  entrevistar: (candidatoId: number, perguntas: string[]) => void;
  proporSalario: (candidatoId: number, salario: number) => ResultadoProposta;
  aceitarContraproposta: (candidatoId: number) => void;
  dispensarCandidato: (candidatoId: number) => void;
}

interface Props {
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesEquipe;
}

const ROTULO_FAIXA: Record<Faixa, string> = { fraco: 'fraca', medio: 'razoável', bom: 'boa' };

function horas(minutos: number): string {
  return `${(minutos / 60).toFixed(1).replace('.', ',')} h`;
}

function dataCurta({ dia, mes }: { dia: number; mes: number }): string {
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}

function meses(m: number): string {
  if (m < 12) return `${m} ${m === 1 ? 'mês' : 'meses'}`;
  const anos = Math.floor(m / 12);
  const resto = m % 12;
  return `${anos} ${anos === 1 ? 'ano' : 'anos'}${resto ? ` e ${resto} ${resto === 1 ? 'mês' : 'meses'}` : ''}`;
}

export function AbaEquipe({ empresa, contexto, data, acoes }: Props) {
  const config = contexto.economia.recrutamento;
  const { rh } = empresa;
  const mesas = contexto.economia.inicial.sala.estacoes_de_trabalho;
  const clt = vigenciaEm(contexto.legislacao.clt, data).vigencia;
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'ok' | 'erro' } | null>(null);
  const vagas = rh.vagas.filter((v) => v.situacao === 'aberta' || rh.candidatos.some((c) => c.vagaId === v.id && candidatoAtivo(c)));
  const tentar = (acao: () => void) => {
    try {
      acao();
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : String(e), tipo: 'erro' });
    }
  };

  return (
    <div className="aba-equipe">
      <div className="indicadores">
        <div className="indicador">
          <small>Funcionários</small>
          <strong>
            {rh.funcionarios.length} / {mesas} mesas
          </strong>
        </div>
        <div className="indicador">
          <small>Folha por mês (salários + FGTS)</small>
          <strong>{formatarReais(custoMensalDaEquipe(empresa, data, contexto))}</strong>
        </div>
        <div className="indicador">
          <small>Trabalho por dia nos projetos</small>
          <strong>{horas(capacidadeDiaria(empresa, contexto))}</strong>
          <small>você: {horas(contexto.economia.comercial.producao_do_dono_minutos_por_dia)}</small>
        </div>
      </div>
      {aviso && <p className={aviso.tipo === 'ok' ? 'aviso-ok' : 'erro-campo'}>{aviso.texto}</p>}

      <h3>Equipe</h3>
      {rh.funcionarios.length > 0 && (
        <ControleHorasExtras empresa={empresa} contexto={contexto} data={data} acoes={acoes} avisar={(texto, tipo) => setAviso({ texto, tipo })} />
      )}
      {rh.funcionarios.length === 0 ? (
        <p className="nota">Ninguém contratado ainda. Publique uma vaga abaixo; os currículos chegam nos dias de expediente.</p>
      ) : (
        rh.funcionarios.map((f) => (
          <LinhaFuncionario
            key={f.id}
            funcionario={f}
            contexto={contexto}
            data={data}
            acoes={acoes}
            avisar={(texto, tipo) => setAviso({ texto, tipo })}
          />
        ))
      )}

      <h3>Vagas e candidatos</h3>
      <FormularioVaga
        contexto={contexto}
        data={data}
        aoPublicar={(nova) =>
          tentar(() => {
            acoes.publicarVaga(nova);
            setAviso({ texto: 'Vaga publicada. Os currículos chegam nos próximos dias de expediente.', tipo: 'ok' });
          })
        }
      />
      {vagas.length === 0 && <p className="nota">Nenhuma vaga aberta.</p>}
      {vagas.map((v) => (
        <BlocoVaga
          key={v.id}
          vaga={v}
          empresa={empresa}
          contexto={contexto}
          data={data}
          acoes={acoes}
          tentar={tentar}
          avisar={(texto, tipo) => setAviso({ texto, tipo })}
        />
      ))}

      {rh.folhas.length > 0 && <FolhaDoMes empresa={empresa} />}
      {rh.decimos.length > 0 && <DecimoTerceiro empresa={empresa} />}
      {rh.desligamentos.length > 0 && <HistoricoDesligamentos desligamentos={rh.desligamentos} />}
      <p className="nota">
        Todos são contratados pela CLT, com {config.pessoal.experiencia.dias} dias de experiência (prorrogáveis por mais{' '}
        {config.pessoal.experiencia.prorrogacao_dias}). Os salários do mês são pagos até o 5º dia útil do mês seguinte; o FGTS e o DARF do INSS e do
        IRRF retidos vencem no dia 20. O 13º sai em duas parcelas (até {dataCurta(clt.decimo_terceiro.primeira_parcela.ate)} e até{' '}
        {dataCurta(clt.decimo_terceiro.segunda_parcela.ate)}), as férias são pagas {clt.ferias.pagamento_antecedencia_dias} dias antes de começar e a
        rescisão em até {clt.rescisao.prazo_pagamento_dias} dias. O vale-transporte é comprado no início do mês para quem gasta com passagem mais de{' '}
        {clt.vale_transporte.desconto_maximo_percentual_salario_base}% do salário (é o máximo que se desconta dele).
      </p>
    </div>
  );
}

type Painel = 'custo' | 'ferias' | 'ocorrencias' | 'salario' | 'desligar';

/** Etiquetas da situação do funcionário hoje. */
function Etiquetas({ funcionario: f, data, contexto }: { funcionario: Funcionario; data: DataISO; contexto: ContextoEmpresa }) {
  const etiquetas: string[] = [];
  if (f.aviso) etiquetas.push(`${f.aviso.modalidade === 'pedido_de_demissao' ? 'pediu demissão' : 'aviso-prévio'} até ${formatarCurta(f.aviso.ultimoDia)}`);
  if (f.experiencia) {
    const fim = f.experiencia.prorrogacao && compararDatas(data, f.experiencia.termino) > 0 ? f.experiencia.prorrogacao : f.experiencia.termino;
    etiquetas.push(f.experiencia.encerrarNoTermino ? `sai em ${formatarCurta(fim)} (fim da experiência)` : `experiência até ${formatarCurta(fim)}`);
  }
  const ferias = feriasNoDia(f, data);
  const presenca = presencaNoDia(f, data);
  if (ferias) etiquetas.push(`de férias até ${formatarCurta(fimDasFerias(ferias.inicio, ferias.dias))}`);
  else if (presenca === 'atestado') etiquetas.push('de atestado');
  else if (presenca === 'suspenso') etiquetas.push('suspenso(a)');
  else if (presenca === 'falta') etiquetas.push('faltou hoje');
  const proxima = f.ferias.find((x) => compararDatas(x.inicio, data) > 0);
  if (!ferias && proxima) etiquetas.push(`férias em ${formatarCurta(proxima.inicio)}`);
  if (f.propostaExterna) etiquetas.push('proposta de fora');
  const pendentes = ocorrenciasPendentes(f, data, vigenciaEm(contexto.legislacao.clt, data).vigencia.disciplina).length;
  if (pendentes > 0) etiquetas.push(`${pendentes} ${pendentes === 1 ? 'ocorrência' : 'ocorrências'} a decidir`);
  return (
    <>
      {etiquetas.map((t) => (
        <span key={t} className="etiqueta-aviso">
          {t}
        </span>
      ))}
    </>
  );
}

function LinhaFuncionario({
  funcionario: f,
  contexto,
  data,
  acoes,
  avisar,
}: {
  funcionario: Funcionario;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesEquipe;
  avisar: (texto: string, tipo: 'ok' | 'erro') => void;
}) {
  const [painel, setPainel] = useState<Painel | null>(null);
  const config = contexto.economia.recrutamento;
  const custo = custoDoSalario(f.salario, data, contexto);
  const producao = producaoDiaria(f, config);
  const adaptando = f.diasTrabalhados < config.trabalho.adaptacao_dias;
  const reduzida = f.aviso?.modalidade === 'sem_justa_causa';
  const ocorrencias = f.ocorrencias.filter((o) => o.tipo === 'falta' || o.tipo === 'atraso' || o.tipo === 'atestado').length;
  const alternar = (p: Painel) => setPainel(painel === p ? null : p);
  const botoes: { id: Painel; texto: string; mostrar: boolean }[] = [
    { id: 'custo', texto: 'Custo', mostrar: true },
    { id: 'ferias', texto: 'Férias', mostrar: true },
    { id: 'ocorrencias', texto: `Faltas e atrasos${ocorrencias ? ` (${ocorrencias})` : ''}`, mostrar: true },
    { id: 'salario', texto: 'Salário', mostrar: !f.aviso },
  ];
  return (
    <div className="cartao-proposta">
      <div className="cabecalho-proposta">
        <div>
          <strong>
            {f.nome}
            <Etiquetas funcionario={f} data={data} contexto={contexto} />
          </strong>
          <small>
            {f.cargo} · {formatarReais(f.salario)} · desde {formatarCurta(f.admissao)} · rende {horas(producao)} por dia
            {adaptando ? ' (em adaptação)' : reduzida ? ' (jornada reduzida no aviso)' : ''}
          </small>
        </div>
        <div className="valor-proposta">
          <strong>{formatarReais(custo.total)}</strong>
          <small>custo real por mês</small>
        </div>
      </div>
      <PainelPropostaExterna funcionario={f} acoes={acoes} avisar={avisar} />
      <div className="acoes-proposta abas-funcionario">
        {botoes
          .filter((b) => b.mostrar)
          .map((b) => (
            <button key={b.id} type="button" className={`botao${painel === b.id ? ' ativo' : ''}`} aria-pressed={painel === b.id} onClick={() => alternar(b.id)}>
              {b.texto}
            </button>
          ))}
        {!f.aviso && (
          <button type="button" className={`botao botao-recusar${painel === 'desligar' ? ' ativo' : ''}`} onClick={() => alternar('desligar')}>
            Desligar…
          </button>
        )}
      </div>
      {painel === 'desligar' && !f.aviso && (
        <PainelDesligamento funcionario={f} contexto={contexto} data={data} acoes={acoes} aoFechar={() => setPainel(null)} avisar={avisar} />
      )}
      {painel === 'ferias' && <PainelFerias funcionario={f} contexto={contexto} data={data} acoes={acoes} avisar={avisar} />}
      {painel === 'ocorrencias' && <PainelOcorrencias funcionario={f} contexto={contexto} data={data} acoes={acoes} avisar={avisar} />}
      {painel === 'salario' && !f.aviso && <PainelSalario funcionario={f} contexto={contexto} acoes={acoes} avisar={avisar} />}
      {painel === 'custo' && (
        <div className="custo-funcionario">
          <table className="tabela">
            <tbody>
              <tr>
                <td>Salário bruto</td>
                <td className="valor">{formatarReais(custo.salario.bruto)}</td>
              </tr>
              <tr>
                <td>INSS descontado do funcionário</td>
                <td className="valor">− {formatarReais(custo.salario.inss)}</td>
              </tr>
              <tr>
                <td>IRRF descontado do funcionário</td>
                <td className="valor">− {formatarReais(custo.salario.irrf.imposto)}</td>
              </tr>
              <tr className="total">
                <td>Líquido que o funcionário recebe</td>
                <td className="valor">{formatarReais(custo.salario.liquido)}</td>
              </tr>
            </tbody>
          </table>
          <table className="tabela">
            <tbody>
              <tr>
                <td>Salário bruto</td>
                <td className="valor">{formatarReais(custo.salario.bruto)}</td>
              </tr>
              <tr>
                <td>FGTS (8%, depositado pela empresa)</td>
                <td className="valor">+ {formatarReais(custo.salario.fgts)}</td>
              </tr>
              <tr>
                <td>Provisão de 13º (1/12)</td>
                <td className="valor">+ {formatarReais(custo.decimoTerceiro)}</td>
              </tr>
              <tr>
                <td>Provisão de férias (1/12) + 1/3</td>
                <td className="valor">+ {formatarReais(custo.ferias + custo.tercoFerias)}</td>
              </tr>
              <tr>
                <td>FGTS sobre as provisões</td>
                <td className="valor">+ {formatarReais(custo.fgtsSobreProvisoes)}</td>
              </tr>
              <tr className="total">
                <td>Custo para a empresa</td>
                <td className="valor">{formatarReais(custo.total)}</td>
              </tr>
            </tbody>
          </table>
          <p className="nota">
            No Simples Nacional (Anexos III e V), a contribuição patronal ao INSS já está dentro do DAS. As provisões são
            dinheiro a guardar: o 13º e as férias serão pagos mais adiante.
          </p>
        </div>
      )}
    </div>
  );
}

function FormularioVaga({ contexto, data, aoPublicar }: { contexto: ContextoEmpresa; data: DataISO; aoPublicar: (nova: NovaVaga) => void }) {
  const config = contexto.economia.recrutamento;
  const [nivel, setNivel] = useState(config.niveis[1]?.id ?? config.niveis[0]!.id);
  const mercado = salarioDeMercado(nivel, config);
  const [texto, setTexto] = useState(formatarReais(mercado).replace('R$ ', ''));
  const [quantidade, setQuantidade] = useState(1);
  const [erro, setErro] = useState<string | null>(null);
  const salario = lerReaisDigitados(texto);
  const minimo = salarioMinimoEm(data, contexto);
  const valido = salario !== null && salario >= minimo;
  const chance = valido
    ? chanceDeCandidatura({ id: 0, nivel, salario, quantidade, contratados: 0, publicadaEm: data, encerraEm: data, situacao: 'aberta' }, config)
    : 0;
  const procura = chance < 0.25 ? 'poucos currículos' : chance < 0.45 ? 'procura normal' : 'muitos currículos';
  const custoAnuncio = reaisParaCentavos(config.custo_publicacao);

  const mudarNivel = (id: string) => {
    setNivel(id);
    setTexto(formatarReais(salarioDeMercado(id, config)).replace('R$ ', ''));
  };
  const publicar = () => {
    if (!valido) {
      setErro(`Digite um salário de pelo menos ${formatarReais(minimo)}.`);
      return;
    }
    setErro(null);
    aoPublicar({ nivel, salario: salario!, quantidade });
  };

  return (
    <div className="formulario-vaga">
      <label>
        <span>Nível</span>
        <select value={nivel} onChange={(e) => mudarNivel(e.target.value)} aria-label="Nível da vaga">
          {config.niveis.map((n) => (
            <option key={n.id} value={n.id}>
              {n.nome} ({n.experiencia_anos[0]} a {n.experiencia_anos[1]} anos)
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Salário oferecido</span>
        <span className="entrada-reais">
          <span>R$</span>
          <input inputMode="decimal" aria-label="Salário oferecido" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </span>
      </label>
      <label>
        <span>Vagas</span>
        <select value={quantidade} onChange={(e) => setQuantidade(Number(e.target.value))} aria-label="Quantidade de vagas">
          {Array.from({ length: config.vaga.quantidade_maxima }, (_, i) => i + 1).map((q) => (
            <option key={q} value={q}>
              {q}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="botao botao-aceitar" onClick={publicar}>
        Publicar vaga ({formatarReais(custoAnuncio)})
      </button>
      <small className="nota dica-vaga">
        Mercado para {nivelPorId(nivel, config).nome.toLowerCase()}: cerca de {formatarReais(mercado)}.
        {valido && ` Com esse salário: ${procura}. Custo real por mês: ${formatarReais(custoDoSalario(salario!, data, contexto).total)}.`}
      </small>
      {erro && <p className="erro-campo">{erro}</p>}
    </div>
  );
}

function BlocoVaga({
  vaga,
  empresa,
  contexto,
  data,
  acoes,
  tentar,
  avisar,
}: {
  vaga: Vaga;
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesEquipe;
  tentar: (acao: () => void) => void;
  avisar: (texto: string, tipo: 'ok' | 'erro') => void;
}) {
  const config = contexto.economia.recrutamento;
  const candidatos = empresa.rh.candidatos.filter((c) => c.vagaId === vaga.id && candidatoAtivo(c));
  const nivel = nivelPorId(vaga.nivel, config).nome;
  return (
    <div className="bloco-vaga">
      <div className="cabecalho-vaga">
        <strong>
          {config.cargo} {nivel.toLowerCase()} · {formatarReais(vaga.salario)}
        </strong>
        <small>
          {vaga.contratados} de {vaga.quantidade} contratados ·{' '}
          {vaga.situacao === 'aberta' ? `anúncio no ar até ${formatarCurta(vaga.encerraEm)}` : 'anúncio encerrado'}
        </small>
        {(vaga.situacao === 'aberta' || vaga.situacao === 'expirada') && (
          <button type="button" className="botao botao-recusar" onClick={() => tentar(() => acoes.cancelarVaga(vaga.id))}>
            Encerrar vaga
          </button>
        )}
      </div>
      {candidatos.length === 0 ? (
        <p className="nota">Nenhum currículo ainda.</p>
      ) : (
        candidatos.map((c) => (
          <CartaoCandidato key={c.id} candidato={c} empresa={empresa} contexto={contexto} data={data} acoes={acoes} tentar={tentar} avisar={avisar} />
        ))
      )}
    </div>
  );
}

function CartaoCandidato({
  candidato: c,
  empresa,
  contexto,
  data,
  acoes,
  tentar,
  avisar,
}: {
  candidato: Candidato;
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesEquipe;
  tentar: (acao: () => void) => void;
  avisar: (texto: string, tipo: 'ok' | 'erro') => void;
}) {
  const config = contexto.economia.recrutamento;
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [entrevistando, setEntrevistando] = useState(false);
  const [oferta, setOferta] = useState(formatarReais(c.pretensao).replace('R$ ', ''));
  const disponiveis = perguntasDisponiveis(c, config);
  const limite = config.entrevista.perguntas_por_entrevista;
  const podeEntrevistar = (c.situacao === 'inscrito' || c.situacao === 'entrevistado') && c.entrevistas < 2 && disponiveis.length > 0;
  const semMesa = estacaoLivreDaEmpresa(empresa, contexto) === null;
  const textoPergunta = (id: string) => config.perguntas.find((p) => p.id === id)?.texto ?? id;

  const alternar = (id: string) =>
    setEscolhidas((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : atual.length < limite ? [...atual, id] : atual));

  const propor = () => {
    const valor = lerReaisDigitados(oferta);
    if (valor === null) {
      avisar('Digite o salário da proposta, por exemplo 6.500,00.', 'erro');
      return;
    }
    tentar(() => {
      const r = acoes.proporSalario(c.id, valor);
      if (r.tipo === 'aceitou') avisar(`${c.nome} aceitou ${formatarReais(valor)} e começa no próximo dia útil!`, 'ok');
      else if (r.tipo === 'contraproposta') avisar(`${c.nome} pediu ${formatarReais(r.valor)} para aceitar.`, 'erro');
      else avisar(`${c.nome} recusou a proposta e saiu do processo.`, 'erro');
    });
  };

  return (
    <div className="cartao-proposta cartao-candidato">
      <div className="cabecalho-proposta">
        <div>
          <strong>
            {c.nome}, {c.idade} anos
          </strong>
          <small>
            {nivelPorId(c.nivel, config).nome} · {c.anosExperiencia} {c.anosExperiencia === 1 ? 'ano' : 'anos'} de experiência ·{' '}
            {c.formacao}
          </small>
        </div>
        <div className="valor-proposta">
          <strong>{formatarReais(c.pretensao)}</strong>
          <small>pretensão · disponível até {formatarCurta(c.disponivelAte)}</small>
        </div>
      </div>
      <ul className="detalhes-proposta">
        {[...c.historico].reverse().map((h, i) => (
          <li key={i}>
            {h.cargo} na {h.empresa}, {meses(h.meses)}
            {i === 0 ? ' (último emprego)' : ''}
          </li>
        ))}
        <li>Conhece: {c.competencias.join(', ')}</li>
        <li>Diz ter: {c.comportamentais.join(' e ')}</li>
      </ul>

      {c.respostas.length > 0 && (
        <div className="transcricao">
          {c.respostas.map((r) => (
            <p key={r.pergunta}>
              <strong>{textoPergunta(r.pergunta)}</strong>
              <br />“{r.resposta}” <span className={`impressao ${r.impressao}`}>impressão {ROTULO_FAIXA[r.impressao]}</span>
            </p>
          ))}
        </div>
      )}

      {entrevistando && (
        <div className="perguntas">
          <small className="nota">
            Escolha até {limite} perguntas ({c.entrevistas === 0 ? 'primeira' : 'segunda'} entrevista):
          </small>
          {disponiveis.map((p) => (
            <label key={p.id} className="pergunta">
              <input type="checkbox" checked={escolhidas.includes(p.id)} onChange={() => alternar(p.id)} />
              {p.texto}
            </label>
          ))}
          <div className="acoes-proposta">
            <button
              type="button"
              className="botao botao-aceitar"
              disabled={escolhidas.length === 0}
              onClick={() =>
                tentar(() => {
                  acoes.entrevistar(c.id, escolhidas);
                  setEscolhidas([]);
                  setEntrevistando(false);
                })
              }
            >
              Fazer as perguntas
            </button>
            <button type="button" className="botao" onClick={() => setEntrevistando(false)}>
              Voltar
            </button>
          </div>
        </div>
      )}

      {!entrevistando && (
        <div className="acoes-proposta">
          {c.situacao === 'contraproposta' && c.contraproposta !== null ? (
            <>
              <span>Pede {formatarReais(c.contraproposta)} para aceitar.</span>
              <button type="button" className="botao botao-aceitar" disabled={semMesa} onClick={() => tentar(() => acoes.aceitarContraproposta(c.id))}>
                Contratar por {formatarReais(c.contraproposta)}
              </button>
            </>
          ) : (
            <>
              {podeEntrevistar && (
                <button type="button" className="botao" onClick={() => setEntrevistando(true)}>
                  {c.entrevistas === 0 ? 'Entrevistar' : 'Segunda entrevista'}
                </button>
              )}
              {c.situacao === 'entrevistado' && (
                <>
                  <span className="entrada-reais">
                    <span>R$</span>
                    <input
                      inputMode="decimal"
                      aria-label={`Proposta para ${c.nome}`}
                      value={oferta}
                      onChange={(e) => setOferta(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') propor();
                      }}
                    />
                  </span>
                  <button type="button" className="botao botao-aceitar" disabled={semMesa} onClick={propor}>
                    Fazer proposta
                  </button>
                </>
              )}
            </>
          )}
          <button type="button" className="botao botao-recusar" onClick={() => tentar(() => acoes.dispensarCandidato(c.id))}>
            Dispensar
          </button>
        </div>
      )}
      {c.situacao === 'inscrito' && !entrevistando && <small className="nota">Entreviste antes de fazer uma proposta.</small>}
      {semMesa && <small className="erro-campo">Todas as mesas estão ocupadas.</small>}
    </div>
  );
}

function FolhaDoMes({ empresa }: { empresa: EstadoEmpresa }) {
  const folha = empresa.rh.folhas[empresa.rh.folhas.length - 1]!;
  type Campo = 'bruto' | 'inss' | 'irrf' | 'liquido' | 'fgts' | 'horasExtras' | 'descontos' | 'valeTransporte';
  const soma = (campo: Campo) => folha.itens.reduce((s, i) => s + (campo === 'horasExtras' ? (i.horasExtras ?? 0) + (i.dsr ?? 0) : (i[campo] ?? 0)), 0);
  const temExtras = soma('horasExtras') > 0;
  const temDescontos = soma('descontos') > 0;
  const temVt = soma('valeTransporte') > 0;
  return (
    <>
      <h3>Última folha ({folha.competencia.slice(5, 7)}/{folha.competencia.slice(0, 4)})</h3>
      <table className="tabela">
        <thead>
          <tr>
            <th>Funcionário</th>
            {temExtras && <th className="valor">Extras + DSR</th>}
            {temDescontos && <th className="valor">Faltas</th>}
            <th className="valor">Bruto</th>
            <th className="valor">INSS</th>
            <th className="valor">IRRF</th>
            {temVt && <th className="valor">VT</th>}
            <th className="valor">Líquido</th>
            <th className="valor">FGTS</th>
          </tr>
        </thead>
        <tbody>
          {folha.itens.map((i) => (
            <tr key={i.funcionarioId}>
              <td>
                {i.nome}
                {i.dias < 30 && (
                  <small className="detalhe">
                    {i.dias} dias de salário{i.baseInssFerias ? ' (férias pagas à parte)' : ''}
                  </small>
                )}
                {i.minutosExtras ? <small className="detalhe">{horas(i.minutosExtras)} extras</small> : null}
              </td>
              {temExtras && <td className="valor">{formatarReais((i.horasExtras ?? 0) + (i.dsr ?? 0))}</td>}
              {temDescontos && <td className="valor">{i.descontos ? `− ${formatarReais(i.descontos)}` : '—'}</td>}
              <td className="valor">{formatarReais(i.bruto)}</td>
              <td className="valor">{formatarReais(i.inss)}</td>
              <td className="valor">{formatarReais(i.irrf)}</td>
              {temVt && <td className="valor">{i.valeTransporte ? formatarReais(i.valeTransporte) : '—'}</td>}
              <td className="valor">{formatarReais(i.liquido)}</td>
              <td className="valor">{formatarReais(i.fgts)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total</td>
            {temExtras && <td className="valor">{formatarReais(soma('horasExtras'))}</td>}
            {temDescontos && <td className="valor">− {formatarReais(soma('descontos'))}</td>}
            <td className="valor">{formatarReais(soma('bruto'))}</td>
            <td className="valor">{formatarReais(soma('inss'))}</td>
            <td className="valor">{formatarReais(soma('irrf'))}</td>
            {temVt && <td className="valor">{formatarReais(soma('valeTransporte'))}</td>}
            <td className="valor">{formatarReais(soma('liquido'))}</td>
            <td className="valor">{formatarReais(soma('fgts'))}</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}

/** Parcelas do 13º do ano mais recente. */
function DecimoTerceiro({ empresa }: { empresa: EstadoEmpresa }) {
  const ano = Math.max(...empresa.rh.decimos.map((d) => d.ano));
  const parcelas = empresa.rh.decimos.filter((d) => d.ano === ano).sort((a, b) => a.parcela - b.parcela);
  const conta = (id: string) => empresa.contas.find((c) => c.id === id);
  return (
    <>
      <h3>13º salário de {ano}</h3>
      <table className="tabela">
        <thead>
          <tr>
            <th>Parcela</th>
            <th className="valor">Bruto</th>
            <th className="valor">INSS + IRRF</th>
            <th className="valor">Líquido</th>
            <th className="valor">FGTS</th>
            <th>Situação</th>
          </tr>
        </thead>
        <tbody>
          {parcelas.map((p) => {
            const c = conta(idContaDecimo(ano, p.parcela));
            const total = (campo: 'bruto' | 'inss' | 'irrf' | 'liquido' | 'fgts') => p.itens.reduce((s, i) => s + i[campo], 0);
            return (
              <tr key={p.parcela}>
                <td>
                  {p.parcela}ª parcela
                  <small className="detalhe">{p.itens.map((i) => `${i.nome.split(' ')[0]} ${i.avos}/12`).join(' · ')}</small>
                </td>
                <td className="valor">{formatarReais(total('bruto'))}</td>
                <td className="valor">{formatarReais(total('inss') + total('irrf'))}</td>
                <td className="valor">{formatarReais(total('liquido'))}</td>
                <td className="valor">{formatarReais(total('fgts'))}</td>
                <td>{c ? (c.pagaEm ? `pago em ${formatarCurta(c.pagaEm)}` : `vence em ${formatarCurta(c.vencimento)}`) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">A 1ª parcela é metade do 13º, sem descontos. Na 2ª saem o INSS e o IRRF de todo o 13º (o DARF vence junto).</p>
    </>
  );
}
