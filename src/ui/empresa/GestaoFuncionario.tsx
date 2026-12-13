import { useState } from 'react';
import { compararDatas, formatarCurta, somarDias, type DataISO } from '../../core/datas/data';
import { formatarReais, lerReaisDigitados } from '../../core/dinheiro/dinheiro';
import { competenciaDe } from '../../core/empresa/base';
import { custoMensalDeHorasExtras } from '../../core/empresa/folhaEmpresa';
import type { PedidoDeFerias, SimulacaoFerias } from '../../core/empresa/pessoal';
import type { ContextoEmpresa, EstadoEmpresa } from '../../core/empresa/tipos';
import { vigenciaEm } from '../../core/legislacao/tabelas';
import { faltasPorPeriodo, feriasNoDia, ocorrenciaPendente, periodosCompletos, valorDeMercado } from '../../core/rh/equipe';
import type { Funcionario, MedidaDisciplinar, Ocorrencia } from '../../core/rh/tipos';
import { abonoMaximo, diasDeFeriasPorFaltas, fimDasFerias, indiceDoPeriodo, periodoAquisitivo } from '../../core/tributos/ferias';

export type RespostaPropostaExterna = 'cobrir' | 'cumprir_aviso' | 'dispensar_aviso';

export interface AcoesGestao {
  responderPropostaExterna: (funcionarioId: number, resposta: RespostaPropostaExterna) => void;
  darAumento: (funcionarioId: number, novo: number) => void;
  simularFerias: (funcionarioId: number, pedido: PedidoDeFerias) => SimulacaoFerias;
  programarFerias: (funcionarioId: number, pedido: PedidoDeFerias) => void;
  cancelarFerias: (funcionarioId: number, feriasId: number) => void;
  tratarOcorrencia: (funcionarioId: number, ocorrenciaId: number, medida: MedidaDisciplinar, diasSuspensao?: number) => void;
  definirHorasExtras: (minutos: number) => void;
}

type Avisar = (texto: string, tipo: 'ok' | 'erro') => void;

function cltEm(data: DataISO, contexto: ContextoEmpresa) {
  return vigenciaEm(contexto.legislacao.clt, data).vigencia;
}

function tentarCom(avisar: Avisar, acao: () => void, sucesso?: string) {
  try {
    acao();
    if (sucesso) avisar(sucesso, 'ok');
  } catch (e) {
    avisar(e instanceof Error ? e.message : String(e), 'erro');
  }
}

function textoHoras(minutos: number): string {
  if (minutos === 0) return 'nenhuma';
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${h ? `${h} h` : ''}${h && m ? ' ' : ''}${m ? `${m} min` : ''} por dia`;
}

// ---- horas extras da equipe -------------------------------------------------------------

export function ControleHorasExtras({
  empresa,
  contexto,
  data,
  acoes,
  avisar,
}: {
  empresa: EstadoEmpresa;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesGestao;
  avisar: Avisar;
}) {
  const config = contexto.economia.recrutamento.pessoal.horas_extras;
  const atual = empresa.rh.horasExtrasPorDia;
  const adicional = vigenciaEm(contexto.legislacao.jornada, data).vigencia.adicional_hora_extra;
  const rendimento = Math.round(Number(config.rendimento) * 100);
  const custo = custoMensalDeHorasExtras(empresa, atual, competenciaDe(data), contexto);
  return (
    <div className="horas-extras">
      <label>
        <span>Horas extras da equipe</span>
        <select value={atual} aria-label="Horas extras por dia" onChange={(e) => tentarCom(avisar, () => acoes.definirHorasExtras(Number(e.target.value)))}>
          {config.opcoes_minutos.map((m) => (
            <option key={m} value={m}>
              {textoHoras(m)}
            </option>
          ))}
        </select>
      </label>
      <small className="nota">
        {atual === 0
          ? `Cada hora extra custa o valor da hora com ${adicional}% a mais, mais o reflexo no repouso e o FGTS. Cansada, a equipe rende ${rendimento}% nessas horas.`
          : `Custo estimado neste mês: ${formatarReais(custo)} (hora com ${adicional}% a mais, reflexo no repouso e FGTS). A equipe rende ${rendimento}% nessas horas; quem cumpre aviso dado pela empresa não faz extras.`}
      </small>
    </div>
  );
}

// ---- proposta de outra empresa ---------------------------------------------------------------

export function PainelPropostaExterna({ funcionario: f, acoes, avisar }: { funcionario: Funcionario; acoes: AcoesGestao; avisar: Avisar }) {
  const p = f.propostaExterna;
  if (!p) return null;
  const aumento = Math.round((p.salario / f.salario - 1) * 100);
  return (
    <div className="painel-proposta-externa">
      <p>
        <strong>{f.nome}</strong> recebeu uma proposta da <strong>{p.empresa}</strong>: {formatarReais(p.salario)} ({aumento}% a mais). Se você
        não responder até {formatarCurta(p.respostaAte)}, {f.nome.split(' ')[0]} pede demissão e cumpre o aviso de 30 dias.
      </p>
      <div className="acoes-proposta">
        <button type="button" className="botao botao-aceitar" onClick={() => tentarCom(avisar, () => acoes.responderPropostaExterna(f.id, 'cobrir'))}>
          Cobrir a proposta ({formatarReais(p.salario)})
        </button>
        <button type="button" className="botao" onClick={() => tentarCom(avisar, () => acoes.responderPropostaExterna(f.id, 'cumprir_aviso'))}>
          Deixar sair, cumprindo o aviso
        </button>
        <button type="button" className="botao botao-recusar" onClick={() => tentarCom(avisar, () => acoes.responderPropostaExterna(f.id, 'dispensar_aviso'))}>
          Deixar sair hoje
        </button>
      </div>
      <small className="nota">
        No pedido de demissão não há multa do FGTS nem saque do fundo. Se você dispensar o aviso, ele não é pago; cumprindo, a pessoa trabalha
        normalmente até o fim.
      </small>
    </div>
  );
}

// ---- aumento ----------------------------------------------------------------------------------

export function PainelSalario({
  funcionario: f,
  contexto,
  acoes,
  avisar,
}: {
  funcionario: Funcionario;
  contexto: ContextoEmpresa;
  acoes: AcoesGestao;
  avisar: Avisar;
}) {
  const mercado = valorDeMercado(f, contexto.economia.recrutamento);
  const [texto, setTexto] = useState(formatarReais(Math.max(mercado, f.salario)).replace('R$ ', ''));
  const valor = lerReaisDigitados(texto);
  const dar = () => {
    if (valor === null) return avisar('Digite o novo salário, por exemplo 7.000,00.', 'erro');
    tentarCom(avisar, () => acoes.darAumento(f.id, valor));
  };
  return (
    <div className="painel-gestao">
      <p className="nota">
        Hoje: {formatarReais(f.salario)}. Pelo que {f.nome.split(' ')[0]} sabe fazer, outras empresas pagariam cerca de {formatarReais(mercado)}
        {f.salario < mercado ? ': quem ganha abaixo disso recebe propostas de fora.' : '.'} A lei não permite reduzir salário.
      </p>
      <div className="acoes-proposta">
        <span className="entrada-reais">
          <span>R$</span>
          <input inputMode="decimal" aria-label={`Novo salário de ${f.nome}`} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </span>
        <button type="button" className="botao botao-aceitar" disabled={valor === null || valor <= f.salario} onClick={dar}>
          Dar aumento
        </button>
      </div>
    </div>
  );
}

// ---- faltas, atrasos e punições -----------------------------------------------------------

const ROTULO_OCORRENCIA: Record<Ocorrencia['tipo'], string> = {
  falta: 'Falta sem justificativa',
  atraso: 'Atraso',
  atestado: 'Atestado médico',
  advertencia: 'Advertência',
  suspensao: 'Suspensão',
};

const ROTULO_MEDIDA: Record<MedidaDisciplinar, string> = {
  advertencia: 'advertido(a)',
  suspensao: 'suspenso(a)',
  relevada: 'relevada',
};

function descreverOcorrencia(o: Ocorrencia): string {
  const quando = formatarCurta(o.data);
  if (o.tipo === 'atraso') return `${ROTULO_OCORRENCIA.atraso} de ${o.minutos ?? 0} min em ${quando}`;
  if (o.tipo === 'atestado' || o.tipo === 'suspensao') {
    const dias = o.dias ?? 1;
    return `${ROTULO_OCORRENCIA[o.tipo]} de ${dias} ${dias === 1 ? 'dia' : 'dias'} a partir de ${quando}`;
  }
  return `${ROTULO_OCORRENCIA[o.tipo]} em ${quando}`;
}

export function PainelOcorrencias({
  funcionario: f,
  contexto,
  data,
  acoes,
  avisar,
}: {
  funcionario: Funcionario;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesGestao;
  avisar: Avisar;
}) {
  const regras = cltEm(data, contexto);
  const opcoes = contexto.economia.recrutamento.pessoal.suspensao_opcoes_dias;
  const [dias, setDias] = useState(opcoes[0] ?? 1);
  const lista = [...f.ocorrencias].sort((a, b) => compararDatas(b.data, a.data) || b.id - a.id);
  const tolerancia = regras.faltas.atrasos.tolerancia_minutos_diarios;
  if (lista.length === 0) return <p className="nota">Nenhuma falta, atraso ou atestado até agora.</p>;
  return (
    <div className="painel-gestao">
      <ul className="lista-ocorrencias">
        {lista.slice(0, 12).map((o) => {
          const pendente = ocorrenciaPendente(o, data, regras.disciplina);
          return (
            <li key={o.id} className={pendente ? 'pendente' : undefined}>
              <span>
                {descreverOcorrencia(o)}
                {o.tipo === 'atestado' && <small className="detalhe">justificada: não desconta</small>}
                {o.medida && <small className="detalhe">{ROTULO_MEDIDA[o.medida]}</small>}
                {(o.tipo === 'falta' || o.tipo === 'atraso') && !o.medida && !pendente && <small className="detalhe">prazo para punir passou</small>}
              </span>
              {pendente && (
                <span className="acoes-ocorrencia">
                  <button type="button" className="botao" onClick={() => tentarCom(avisar, () => acoes.tratarOcorrencia(f.id, o.id, 'advertencia'))}>
                    Advertir
                  </button>
                  <select value={dias} aria-label="Dias de suspensão" onChange={(e) => setDias(Number(e.target.value))}>
                    {opcoes.map((d) => (
                      <option key={d} value={d}>
                        {d} {d === 1 ? 'dia' : 'dias'}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="botao botao-recusar" onClick={() => tentarCom(avisar, () => acoes.tratarOcorrencia(f.id, o.id, 'suspensao', dias))}>
                    Suspender
                  </button>
                  <button type="button" className="link" onClick={() => tentarCom(avisar, () => acoes.tratarOcorrencia(f.id, o.id, 'relevada'))}>
                    Relevar
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <small className="nota">
        A falta desconta o dia e o domingo da semana; atrasos acima de {tolerancia} min por dia são descontados. A suspensão (até{' '}
        {regras.disciplina.suspensao_dias_maximos} dias) começa amanhã, sem salário. A punição precisa vir em até {regras.disciplina.imediatidade_dias}{' '}
        dias. Para a justa causa por desídia, a lei pede gradação: advertência, suspensão e uma nova falta.
      </small>
    </div>
  );
}

// ---- férias -----------------------------------------------------------------------------------

export function PainelFerias({
  funcionario: f,
  contexto,
  data,
  acoes,
  avisar,
}: {
  funcionario: Funcionario;
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesGestao;
  avisar: Avisar;
}) {
  const regras = cltEm(data, contexto).ferias;
  const faltas = faltasPorPeriodo(f, data, regras);
  const periodos = periodosCompletos(f, data, regras)
    .map((p) => ({ ...p, direito: diasDeFeriasPorFaltas(faltas[p.indice] ?? 0, regras) }))
    .filter((p) => p.direito - p.usados > 0);
  const programadas = [...f.ferias].sort((a, b) => compararDatas(a.inicio, b.inicio));

  return (
    <div className="painel-gestao">
      {programadas.length > 0 && (
        <ul className="lista-ferias">
          {programadas.map((x) => {
            const fim = fimDasFerias(x.inicio, x.dias);
            const acabou = compararDatas(fim, data) < 0;
            const paga = compararDatas(x.pagamento, data) <= 0;
            return (
              <li key={x.id}>
                <span>
                  {formatarCurta(x.inicio)} a {formatarCurta(fim)} · {x.dias} dias{x.abono ? ` + ${x.abono} vendidos` : ''}
                  {x.diasEmDobro > 0 && ` · ${x.diasEmDobro} em dobro`}
                  <small className="detalhe">
                    líquido {formatarReais(x.recibo.liquido)} · {paga ? 'pago em' : 'pagar até'} {formatarCurta(x.pagamento)}
                    {acabou ? ' · gozadas' : ''}
                  </small>
                </span>
                {!paga && (
                  <button type="button" className="link" onClick={() => tentarCom(avisar, () => acoes.cancelarFerias(f.id, x.id), 'Férias desmarcadas.')}>
                    Desmarcar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {f.aviso ? (
        <p className="nota">Em aviso-prévio: as férias que faltam são pagas na rescisão.</p>
      ) : periodos.length === 0 ? (
        <p className="nota">
          Sem férias a marcar agora. O período aquisitivo atual vai até{' '}
          {formatarCurta(periodoAquisitivo(f.admissao, indiceDoPeriodo(f.admissao, data, regras), regras).fim)}: depois dele, {f.nome.split(' ')[0]} tem
          direito a 30 dias (menos, se faltar muito).
        </p>
      ) : (
        <FormularioFerias key={periodos.map((p) => `${p.indice}:${p.usados}`).join()} funcionario={f} periodos={periodos} contexto={contexto} data={data} acoes={acoes} avisar={avisar} />
      )}
      <small className="nota">
        Aviso de {regras.aviso_antecedencia_dias} dias, pagamento {regras.pagamento_antecedencia_dias} dias antes do início, até{' '}
        {regras.fracionamento.periodos_maximos} partes (uma com {regras.fracionamento.um_periodo_minimo_dias} dias ou mais, as outras com{' '}
        {regras.fracionamento.demais_periodos_minimo_dias} ou mais) e venda de até 1/3. Férias que terminam depois do prazo de concessão são pagas em
        dobro nesses dias.
      </small>
    </div>
  );
}

interface PeriodoComSaldo {
  indice: number;
  inicio: DataISO;
  fim: DataISO;
  limiteConcessao: DataISO;
  usados: number;
  direito: number;
}

/** Primeiro dia, a partir do aviso, em que as férias podem começar. */
function primeiroInicioValido(f: Funcionario, periodo: PeriodoComSaldo, dias: number, data: DataISO, simular: AcoesGestao['simularFerias'], aviso: number): DataISO {
  const base = somarDias(data, aviso);
  for (let i = 0; i < 21; i++) {
    const inicio = somarDias(base, i);
    if (feriasNoDia(f, inicio)) continue;
    if (!simular(f.id, { periodo: periodo.indice, inicio, dias, abono: 0 }).erro) return inicio;
  }
  return base;
}

function FormularioFerias({
  funcionario: f,
  periodos,
  contexto,
  data,
  acoes,
  avisar,
}: {
  funcionario: Funcionario;
  periodos: PeriodoComSaldo[];
  contexto: ContextoEmpresa;
  data: DataISO;
  acoes: AcoesGestao;
  avisar: Avisar;
}) {
  const regras = cltEm(data, contexto).ferias;
  const [indice, setIndice] = useState(periodos[0]!.indice);
  const periodo = periodos.find((p) => p.indice === indice) ?? periodos[0]!;
  const saldo = periodo.direito - periodo.usados;
  const [dias, setDias] = useState(saldo);
  const [abono, setAbono] = useState(0);
  const [inicio, setInicio] = useState(() => primeiroInicioValido(f, periodo, saldo, data, acoes.simularFerias, regras.aviso_antecedencia_dias));
  const pedido: PedidoDeFerias = { periodo: periodo.indice, inicio, dias, abono };
  const sim = acoes.simularFerias(f.id, pedido);
  const r = sim.recibo;
  const maxAbono = abonoMaximo(periodo.direito, regras);
  const vencido = compararDatas(periodo.limiteConcessao, data) < 0;

  return (
    <div className="formulario-ferias">
      <div className="campos-ferias">
        <label>
          <span>Período</span>
          <select
            value={periodo.indice}
            aria-label="Período aquisitivo"
            onChange={(e) => {
              const novo = periodos.find((p) => p.indice === Number(e.target.value))!;
              setIndice(novo.indice);
              setDias(novo.direito - novo.usados);
              setAbono(0);
            }}
          >
            {periodos.map((p) => (
              <option key={p.indice} value={p.indice}>
                {p.indice + 1}º ano de contrato · {p.direito - p.usados} dias
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Início</span>
          <input type="date" aria-label="Início das férias" value={inicio} min={somarDias(data, regras.aviso_antecedencia_dias)} onChange={(e) => e.target.value && setInicio(e.target.value)} />
        </label>
        <label>
          <span>Dias de descanso</span>
          <input type="number" aria-label="Dias de férias" min={1} max={saldo} value={dias} onChange={(e) => setDias(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </label>
        <label>
          <span>Dias vendidos</span>
          <input type="number" aria-label="Dias vendidos" min={0} max={maxAbono} value={abono} onChange={(e) => setAbono(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </label>
      </div>
      <small className={vencido ? 'erro-campo' : 'nota'}>
        {vencido
          ? `O prazo para conceder essas férias acabou em ${formatarCurta(periodo.limiteConcessao)}: os dias serão pagos em dobro.`
          : `Período aquisitivo de ${formatarCurta(periodo.inicio)} a ${formatarCurta(periodo.fim)}${periodo.usados ? ` (${periodo.usados} dias já usados)` : ''}. Conceder até ${formatarCurta(periodo.limiteConcessao)}; dias depois disso são pagos em dobro.`}
      </small>
      {sim.erro ? (
        <p className="erro-campo">{sim.erro}</p>
      ) : (
        r && (
          <>
            <table className="tabela">
              <tbody>
                <tr>
                  <td>Férias ({dias} dias)</td>
                  <td className="valor">{formatarReais(r.ferias)}</td>
                </tr>
                <tr>
                  <td>1/3 constitucional</td>
                  <td className="valor">{formatarReais(r.terco)}</td>
                </tr>
                {r.dobra > 0 && (
                  <tr>
                    <td>Dobra ({sim.diasEmDobro} dias fora do prazo)</td>
                    <td className="valor">{formatarReais(r.dobra)}</td>
                  </tr>
                )}
                {r.abono > 0 && (
                  <tr>
                    <td>Abono: {abono} dias vendidos + 1/3 (sem INSS e IRRF)</td>
                    <td className="valor">{formatarReais(r.abono + r.tercoAbono)}</td>
                  </tr>
                )}
                <tr>
                  <td>INSS e IRRF descontados</td>
                  <td className="valor">− {formatarReais(r.inss + r.irrf)}</td>
                </tr>
                <tr className="total">
                  <td>Líquido, pago até {formatarCurta(sim.pagamento!)}</td>
                  <td className="valor">{formatarReais(r.liquido)}</td>
                </tr>
                <tr>
                  <td>FGTS da empresa (vence no dia 20 do mês seguinte)</td>
                  <td className="valor">{formatarReais(r.fgts)}</td>
                </tr>
              </tbody>
            </table>
            <div className="acoes-proposta">
              <button
                type="button"
                className="botao botao-aceitar"
                onClick={() => tentarCom(avisar, () => acoes.programarFerias(f.id, pedido), `Férias de ${f.nome} marcadas para ${formatarCurta(inicio)}.`)}
              >
                Marcar férias
              </button>
            </div>
          </>
        )
      )}
    </div>
  );
}
