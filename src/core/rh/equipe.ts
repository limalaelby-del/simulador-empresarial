/**
 * O dia a dia de quem já está contratado: presença (férias, faltas, atestados,
 * suspensões), sorteio de ocorrências, medidas disciplinares, justa causa por
 * desídia, horas extras e propostas de outras empresas. Funções puras sobre o
 * estado de RH; as contas a pagar ficam em empresa/pessoal.ts.
 */

import { compararDatas, diferencaEmDias, formatarCurta, somarDias, type DataISO } from '../datas/data';
import type { Centavos } from '../dinheiro/dinheiro';
import { proximoAleatorio, proximoInteiro, type EstadoRng } from '../rng/rng';
import { fimDasFerias, indiceDoPeriodo, periodoAquisitivo, type RegrasDeFerias } from '../tributos/ferias';
import type { RegrasDisciplina } from '../tributos/remuneracao';
import { arredondarSalario, salarioDeMercado } from './recrutamento';
import type {
  ConfigRecrutamento,
  EstadoRh,
  EventoRh,
  FeriasProgramadas,
  Funcionario,
  MedidaDisciplinar,
  Ocorrencia,
} from './tipos';

// ---- presença -----------------------------------------------------------------

export type Presenca = 'trabalhando' | 'ferias' | 'falta' | 'atestado' | 'suspenso';

export function feriasNoDia(f: Funcionario, dia: DataISO): FeriasProgramadas | undefined {
  return f.ferias.find((x) => compararDatas(x.inicio, dia) <= 0 && compararDatas(dia, fimDasFerias(x.inicio, x.dias)) <= 0);
}

function cobre(o: Ocorrencia, dia: DataISO): boolean {
  return compararDatas(o.data, dia) <= 0 && compararDatas(dia, somarDias(o.data, (o.dias ?? 1) - 1)) <= 0;
}

/** Onde o funcionário está no dia (num dia de expediente). */
export function presencaNoDia(f: Funcionario, dia: DataISO): Presenca {
  if (feriasNoDia(f, dia)) return 'ferias';
  for (const o of f.ocorrencias) {
    if (o.tipo === 'falta' && o.data === dia) return 'falta';
    if (o.tipo === 'atestado' && cobre(o, dia)) return 'atestado';
    if (o.tipo === 'suspensao' && cobre(o, dia)) return 'suspenso';
  }
  return 'trabalhando';
}

/** Dias de um intervalo que caem na competência ("AAAA-MM"). */
function diasNaCompetencia(inicio: DataISO, dias: number, competencia: string): number {
  let n = 0;
  for (let i = 0; i < dias; i++) if (somarDias(inicio, i).startsWith(competencia)) n++;
  return n;
}

export function diasDeFeriasNoMes(f: Funcionario, competencia: string): number {
  return f.ferias.reduce((s, x) => s + diasNaCompetencia(x.inicio, x.dias, competencia), 0);
}

export function diasDeSuspensaoNoMes(f: Funcionario, competencia: string): number {
  return f.ocorrencias.filter((o) => o.tipo === 'suspensao').reduce((s, o) => s + diasNaCompetencia(o.data, o.dias ?? 1, competencia), 0);
}

export function faltasNoMes(f: Funcionario, competencia: string): DataISO[] {
  return f.ocorrencias.filter((o) => o.tipo === 'falta' && o.data.startsWith(competencia)).map((o) => o.data);
}

export function minutosDeAtrasoNoMes(f: Funcionario, competencia: string, toleranciaDiaria: number): number {
  return f.ocorrencias
    .filter((o) => o.tipo === 'atraso' && o.data.startsWith(competencia) && (o.minutos ?? 0) > toleranciaDiaria)
    .reduce((s, o) => s + (o.minutos ?? 0), 0);
}

/** Faltas sem justificativa em cada período aquisitivo, até `ate` (reduzem as férias, art. 130). */
export function faltasPorPeriodo(f: Funcionario, ate: DataISO, regras: RegrasDeFerias): number[] {
  const total = indiceDoPeriodo(f.admissao, ate, regras) + 1;
  const lista = new Array<number>(total).fill(0);
  for (const o of f.ocorrencias) {
    if (o.tipo !== 'falta' || compararDatas(o.data, ate) > 0) continue;
    const k = indiceDoPeriodo(f.admissao, o.data, regras);
    if (k < total) lista[k]! += 1;
  }
  return lista;
}

/** Dias de férias já gozados ou vendidos (programados) em cada período aquisitivo. */
export function feriasUsadas(f: Funcionario): number[] {
  const lista: number[] = [];
  for (const x of f.ferias) {
    while (lista.length <= x.periodo) lista.push(0);
    lista[x.periodo]! += x.dias + x.abono;
  }
  return lista;
}

/** Situação de cada período aquisitivo completo: direito, usado e limite sem dobra. */
export function periodosCompletos(f: Funcionario, data: DataISO, regras: RegrasDeFerias) {
  const atual = indiceDoPeriodo(f.admissao, data, regras);
  const usados = feriasUsadas(f);
  return Array.from({ length: atual }, (_, k) => ({ ...periodoAquisitivo(f.admissao, k, regras), usados: usados[k] ?? 0 }));
}

// ---- sorteio de ocorrências -----------------------------------------------------

function interpolar(faixa: [string, string], comportamento: number): number {
  const a = Number(faixa[0]);
  const b = Number(faixa[1]);
  return a + (b - a) * (comportamento / 100);
}

/** Fator sobre as chances de falta e atraso depois das medidas disciplinares já aplicadas. */
export function fatorDasMedidas(f: Funcionario, config: ConfigRecrutamento): number {
  const e = config.pessoal.efeito_medida;
  return f.ocorrencias.reduce((fator, o) => {
    if (o.tipo === 'advertencia') return fator * Number(e.advertencia);
    if (o.tipo === 'suspensao') return fator * Number(e.suspensao);
    return fator;
  }, 1);
}

/**
 * Sorteia, para um dia de expediente, quem falta, chega atrasado ou apresenta
 * atestado. Só quem já começou a trabalhar e está na empresa no dia.
 */
export function sortearOcorrencias(
  rhInicial: EstadoRh,
  data: DataISO,
  config: ConfigRecrutamento,
  rngInicial: EstadoRng,
): { rh: EstadoRh; eventos: EventoRh[]; rng: EstadoRng } {
  let rh = rhInicial;
  let rng = rngInicial;
  const eventos: EventoRh[] = [];
  const o = config.pessoal.ocorrencias;
  for (const f of rhInicial.funcionarios) {
    if (compararDatas(f.admissao, data) >= 0 || presencaNoDia(f, data) !== 'trabalhando') continue;
    const fator = fatorDasMedidas(f, config);
    const pAtestado = Number(o.chance_atestado);
    const pFalta = interpolar(o.chance_falta, f.comportamento) * fator;
    const pAtraso = interpolar(o.chance_atraso, f.comportamento) * fator;
    const [u, r1] = proximoAleatorio(rng);
    rng = r1;
    let nova: Ocorrencia | null = null;
    if (u < pAtestado) {
      const [dias, r2] = proximoInteiro(rng, o.atestado_dias[0], o.atestado_dias[1]);
      rng = r2;
      nova = { id: rh.proximoId, tipo: 'atestado', data, dias };
    } else if (u < pAtestado + pFalta) {
      nova = { id: rh.proximoId, tipo: 'falta', data };
    } else if (u < pAtestado + pFalta + pAtraso) {
      const [minutos, r2] = proximoInteiro(rng, o.atraso_minutos[0], o.atraso_minutos[1]);
      rng = r2;
      nova = { id: rh.proximoId, tipo: 'atraso', data, minutos };
    }
    if (!nova) continue;
    const ocorrencia = nova;
    const atualizado: Funcionario = { ...f, ocorrencias: [...f.ocorrencias, ocorrencia] };
    rh = { ...rh, proximoId: rh.proximoId + 1, funcionarios: rh.funcionarios.map((x) => (x.id === f.id ? atualizado : x)) };
    eventos.push({ tipo: 'ocorrencia', data, funcionario: atualizado, ocorrencia });
  }
  return { rh, eventos, rng };
}

// ---- disciplina -------------------------------------------------------------------

/** Falta ou atraso ainda sem decisão e dentro do prazo para punir (imediatidade). */
export function ocorrenciaPendente(o: Ocorrencia, data: DataISO, regras: RegrasDisciplina): boolean {
  return (o.tipo === 'falta' || o.tipo === 'atraso') && o.medida === undefined && diferencaEmDias(o.data, data) <= regras.imediatidade_dias;
}

export function ocorrenciasPendentes(f: Funcionario, data: DataISO, regras: RegrasDisciplina): Ocorrencia[] {
  return f.ocorrencias.filter((o) => ocorrenciaPendente(o, data, regras));
}

/**
 * Responde a uma falta ou atraso: advertência, suspensão (a partir do dia
 * seguinte, sem salário) ou relevar. Precisa ser logo depois do fato.
 */
export function aplicarMedida(
  rh: EstadoRh,
  funcionarioId: number,
  ocorrenciaId: number,
  medida: MedidaDisciplinar,
  diasSuspensao: number,
  data: DataISO,
  regras: RegrasDisciplina,
): EstadoRh {
  const f = rh.funcionarios.find((x) => x.id === funcionarioId);
  if (!f) throw new RangeError('Esse funcionário não está mais na empresa.');
  const o = f.ocorrencias.find((x) => x.id === ocorrenciaId);
  if (!o || (o.tipo !== 'falta' && o.tipo !== 'atraso')) throw new RangeError('Ocorrência não encontrada.');
  if (o.medida !== undefined) throw new RangeError('Essa ocorrência já foi tratada.');
  if (!ocorrenciaPendente(o, data, regras)) {
    throw new RangeError(`Passou o prazo: a punição precisa vir logo depois do fato (até ${regras.imediatidade_dias} dias).`);
  }
  const novas: Ocorrencia[] = [];
  let proximoId = rh.proximoId;
  if (medida === 'advertencia') {
    novas.push({ id: proximoId++, tipo: 'advertencia', data, motivo: o.id });
  } else if (medida === 'suspensao') {
    if (!Number.isInteger(diasSuspensao) || diasSuspensao < 1 || diasSuspensao > regras.suspensao_dias_maximos) {
      throw new RangeError(`A suspensão vai de 1 a ${regras.suspensao_dias_maximos} dias.`);
    }
    const inicio = somarDias(data, 1);
    for (let i = 0; i < diasSuspensao; i++) {
      if (feriasNoDia(f, somarDias(inicio, i))) throw new RangeError('A suspensão cairia nas férias do funcionário.');
    }
    novas.push({ id: proximoId++, tipo: 'suspensao', data: inicio, dias: diasSuspensao, motivo: o.id });
  }
  const ocorrencias = [...f.ocorrencias.map((x) => (x.id === o.id ? { ...x, medida } : x)), ...novas];
  return { ...rh, proximoId, funcionarios: rh.funcionarios.map((x) => (x.id === f.id ? { ...f, ocorrencias } : x)) };
}

/**
 * Justa causa por desídia (CLT, art. 482, e): exige gradação das penas. Só é
 * possível quando, depois de uma suspensão, o funcionário volta a faltar ou a
 * se atrasar, e a empresa reage logo (imediatidade).
 */
export function justaCausaPermitida(f: Funcionario, data: DataISO, regras: RegrasDisciplina): { permitida: boolean; motivo: string; falta?: Ocorrencia } {
  const suspensoes = f.ocorrencias.filter((o) => o.tipo === 'suspensao').sort((a, b) => compararDatas(a.data, b.data));
  const ultima = suspensoes[suspensoes.length - 1];
  if (ultima) {
    const falta = f.ocorrencias.find((o) => compararDatas(o.data, ultima.data) > 0 && ocorrenciaPendente(o, data, regras));
    if (falta) {
      const fato = falta.tipo === 'falta' ? 'faltou' : 'chegou atrasado';
      return {
        permitida: true,
        falta,
        motivo: `Desídia (CLT, art. 482, e): ${f.nome} ${fato} em ${formatarCurta(falta.data)}, depois da suspensão de ${formatarCurta(ultima.data)}.`,
      };
    }
    return {
      permitida: false,
      motivo: `${f.nome} já foi suspenso(a). Se voltar a faltar ou a se atrasar, a justa causa por desídia passa a ser possível, desde que aplicada logo depois.`,
    };
  }
  const registradas = f.ocorrencias.some((o) => o.tipo === 'falta' || o.tipo === 'atraso');
  return {
    permitida: false,
    motivo: registradas
      ? `Faltas e atrasos isolados não bastam: a justa causa por desídia exige gradação (advertência, depois suspensão) e uma nova falta depois da suspensão.`
      : `Não há nenhuma falta grave registrada para ${f.nome}. Sem falta grave comprovada, a justa causa é revertida na Justiça do Trabalho.`,
  };
}

// ---- horas extras ---------------------------------------------------------------------

export function definirHorasExtras(rh: EstadoRh, minutos: number, config: ConfigRecrutamento, limiteDiarioHoras: number): EstadoRh {
  if (!config.pessoal.horas_extras.opcoes_minutos.includes(minutos) || minutos > limiteDiarioHoras * 60) {
    throw new RangeError(`Escolha até ${limiteDiarioHoras} horas extras por dia.`);
  }
  return { ...rh, horasExtrasPorDia: minutos };
}

// ---- propostas de outras empresas ---------------------------------------------------------

/** Quanto o mercado pagaria ao funcionário: salário de mercado do nível ajustado pela técnica. */
export function valorDeMercado(f: Funcionario, config: ConfigRecrutamento): Centavos {
  const [a, b] = config.pessoal.proposta_externa.valor_de_mercado.map(Number) as [number, number];
  return arredondarSalario(salarioDeMercado(f.nivel, config) * (a + b * (f.tecnica / 100)), config);
}

/** Pode receber proposta: efetivado, sem aviso, sem proposta pendente e fora da carência. */
function procuraEmprego(f: Funcionario, data: DataISO, config: ConfigRecrutamento): boolean {
  if (f.aviso || f.experiencia || f.propostaExterna) return false;
  if (f.semPropostaAte && compararDatas(data, f.semPropostaAte) <= 0) return false;
  return f.salario < valorDeMercado(f, config);
}

/** Quem ganha abaixo do mercado pode receber proposta de outra empresa (sorteio por dia de expediente). */
export function sortearPropostas(
  rhInicial: EstadoRh,
  data: DataISO,
  config: ConfigRecrutamento,
  rngInicial: EstadoRng,
): { rh: EstadoRh; eventos: EventoRh[]; rng: EstadoRng } {
  let rh = rhInicial;
  let rng = rngInicial;
  const eventos: EventoRh[] = [];
  const p = config.pessoal.proposta_externa;
  for (const f of rhInicial.funcionarios) {
    if (!procuraEmprego(f, data, config)) continue;
    const [u, r1] = proximoAleatorio(rng);
    rng = r1;
    if (u >= Number(p.chance_por_dia)) continue;
    const [v, r2] = proximoAleatorio(rng);
    const [i, r3] = proximoInteiro(r2, 0, config.empresas_anteriores.length - 1);
    rng = r3;
    const fator = Number(p.aumento_oferecido[0]) + (Number(p.aumento_oferecido[1]) - Number(p.aumento_oferecido[0])) * v;
    const salario = Math.max(arredondarSalario(f.salario * fator, config), f.salario + 1);
    const proposta = { recebidaEm: data, empresa: config.empresas_anteriores[i]!, salario, respostaAte: somarDias(data, p.prazo_resposta_dias) };
    const atualizado: Funcionario = { ...f, propostaExterna: proposta, semPropostaAte: somarDias(data, p.carencia_dias) };
    rh = { ...rh, funcionarios: rh.funcionarios.map((x) => (x.id === f.id ? atualizado : x)) };
    eventos.push({ tipo: 'proposta_externa', data, funcionario: atualizado, proposta });
  }
  return { rh, eventos, rng };
}
