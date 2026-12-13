/**
 * Decisões do jogador sobre quem já está na equipe e o que acontece com o
 * contrato ao longo do tempo: férias, medidas disciplinares, horas extras,
 * aumento, propostas de outras empresas, pedido de demissão, acordo, fim da
 * experiência e os desligamentos com a rescisão.
 */

import { compararDatas, diferencaEmDias, formatarCurta, somarDias, type DataISO } from '../datas/data';
import { formatarReais, type Centavos } from '../dinheiro/dinheiro';
import { proximoAleatorio, type EstadoRng } from '../rng/rng';
import {
  aplicarMedida,
  definirHorasExtras,
  faltasPorPeriodo,
  feriasNoDia,
  feriasUsadas,
  justaCausaPermitida,
} from '../rh/equipe';
import type { Desligamento, FeriasProgramadas, Funcionario, MedidaDisciplinar, TipoAviso } from '../rh/tipos';
import {
  calcularFerias,
  diasAposLimite,
  fimDasFerias,
  periodoAquisitivo,
  validarProgramacaoDeFerias,
  type ReciboFerias,
} from '../tributos/ferias';
import { calcularRescisao, diasDeAvisoPrevio, type CalculoRescisao, type ModalidadeDesligamento } from '../tributos/rescisao';
import { tabelasDaFolha, competenciaDe } from './base';
import { atualizarDecimos, decimoPagoDe, fgtsAteOFim, fgtsDoContrato } from './folhaEmpresa';
import type { ContaAPagar, ContextoEmpresa, EstadoEmpresa, EventoEmpresa } from './tipos';

// ---- utilidades ------------------------------------------------------------------

export function exigirFuncionario(empresa: EstadoEmpresa, funcionarioId: number): Funcionario {
  const f = empresa.rh.funcionarios.find((x) => x.id === funcionarioId);
  if (!f) throw new RangeError('Esse funcionário não está mais na empresa.');
  return f;
}

function trocarFuncionario(empresa: EstadoEmpresa, f: Funcionario): EstadoEmpresa {
  return { ...empresa, rh: { ...empresa.rh, funcionarios: empresa.rh.funcionarios.map((x) => (x.id === f.id ? f : x)) } };
}

function idContaFerias(funcionarioId: number, feriasId: number): string {
  return `ferias:${funcionarioId}:${feriasId}`;
}

/** Férias já pagas que ainda não terminaram: o funcionário não pode ser desligado agora. */
function feriasEmAndamento(f: Funcionario, data: DataISO): FeriasProgramadas | undefined {
  return f.ferias.find((x) => compararDatas(x.pagamento, data) <= 0 && compararDatas(data, fimDasFerias(x.inicio, x.dias)) <= 0);
}

// ---- férias --------------------------------------------------------------------------

export interface PedidoDeFerias {
  periodo: number;
  inicio: DataISO;
  dias: number;
  abono: number;
}

export interface SimulacaoFerias {
  erro: string | null;
  recibo: ReciboFerias | null;
  pagamento: DataISO | null;
  diasEmDobro: number;
}

function calendarioDeFerias(ctx: ContextoEmpresa) {
  return {
    ehDiaDeExpediente: (d: DataISO) => ctx.calendario.ehDiaDeExpediente(d),
    ehDescanso: (d: DataISO) => !ctx.calendario.ehDiaUtilTrabalhista(d),
  };
}

/** Confere a programação e calcula o recibo (férias + 1/3, abono, dobra, INSS, IRRF e FGTS). */
export function simularFerias(empresa: EstadoEmpresa, funcionarioId: number, pedido: PedidoDeFerias, data: DataISO, ctx: ContextoEmpresa): SimulacaoFerias {
  const f = exigirFuncionario(empresa, funcionarioId);
  const tabelas = tabelasDaFolha(pedido.inicio, ctx);
  const regras = tabelas.clt.ferias;
  const vazio = (erro: string): SimulacaoFerias => ({ erro, recibo: null, pagamento: null, diasEmDobro: 0 });
  if (f.aviso) return vazio(`${f.nome} está cumprindo aviso-prévio: as férias são pagas na rescisão.`);
  if (!Number.isInteger(pedido.periodo) || pedido.periodo < 0) return vazio('Período inválido.');
  const anteriores = f.ferias.filter((x) => x.periodo === pedido.periodo).map((x) => ({ inicio: x.inicio, dias: x.dias, abono: x.abono }));
  const faltas = faltasPorPeriodo(f, data, regras)[pedido.periodo] ?? 0;
  const erro = validarProgramacaoDeFerias(
    { hoje: data, admissao: f.admissao, periodo: pedido.periodo, inicio: pedido.inicio, dias: pedido.dias, abono: pedido.abono, faltas, anteriores },
    regras,
    calendarioDeFerias(ctx),
  );
  if (erro) return vazio(erro);
  const fim = fimDasFerias(pedido.inicio, pedido.dias);
  if (f.ferias.some((x) => compararDatas(pedido.inicio, fimDasFerias(x.inicio, x.dias)) <= 0 && compararDatas(x.inicio, fim) <= 0)) {
    return vazio('Essas datas se sobrepõem a outras férias já programadas.');
  }
  const limite = periodoAquisitivo(f.admissao, pedido.periodo, regras).limiteConcessao;
  const diasEmDobro = diasAposLimite(pedido.inicio, pedido.dias, limite);
  const recibo = calcularFerias(
    { salario: f.salario, diasGozo: pedido.dias, diasAbono: pedido.abono, diasEmDobro },
    { ...tabelas, ferias: regras, mesComercialDias: tabelas.clt.mes_comercial_dias },
  );
  const pagamento = ctx.calendario.ajustarVencimento(somarDias(pedido.inicio, -regras.pagamento_antecedencia_dias), 'antecipa');
  return { erro: null, recibo, pagamento, diasEmDobro };
}

/** Programa as férias e cria a conta do pagamento (até 2 dias antes do início). */
export function programarFerias(empresa: EstadoEmpresa, funcionarioId: number, pedido: PedidoDeFerias, data: DataISO, ctx: ContextoEmpresa): EstadoEmpresa {
  const sim = simularFerias(empresa, funcionarioId, pedido, data, ctx);
  if (sim.erro || !sim.recibo || !sim.pagamento) throw new RangeError(sim.erro ?? 'Férias inválidas.');
  const f = exigirFuncionario(empresa, funcionarioId);
  const ferias: FeriasProgramadas = { id: empresa.rh.proximoId, ...pedido, diasEmDobro: sim.diasEmDobro, pagamento: sim.pagamento, recibo: sim.recibo };
  const r = sim.recibo;
  const partes = [`férias ${formatarReais(r.ferias)} + 1/3 ${formatarReais(r.terco)}`];
  if (r.dobra > 0) partes.push(`dobra ${formatarReais(r.dobra)}`);
  if (r.abono > 0) partes.push(`abono ${formatarReais(r.abono + r.tercoAbono)}`);
  const conta: ContaAPagar = {
    id: idContaFerias(f.id, ferias.id),
    descricao: `Férias de ${f.nome} (${pedido.dias} dias a partir de ${formatarCurta(pedido.inicio)}, líquido)`,
    categoria: 'salarios',
    competencia: competenciaDe(sim.pagamento),
    vencimento: sim.pagamento,
    valor: r.liquido,
    pagaEm: null,
    detalhe: `${partes.join(' + ')} − INSS ${formatarReais(r.inss)} − IRRF ${formatarReais(r.irrf)}`,
    base: r.bruto,
  };
  const atualizado = { ...f, ferias: [...f.ferias, ferias] };
  const nova = trocarFuncionario(empresa, atualizado);
  return { ...nova, rh: { ...nova.rh, proximoId: nova.rh.proximoId + 1 }, contas: [...nova.contas, conta] };
}

/** Desmarca férias que ainda não foram pagas. */
export function cancelarFerias(empresa: EstadoEmpresa, funcionarioId: number, feriasId: number): EstadoEmpresa {
  const f = exigirFuncionario(empresa, funcionarioId);
  const ferias = f.ferias.find((x) => x.id === feriasId);
  if (!ferias) throw new RangeError('Férias não encontradas.');
  const conta = empresa.contas.find((c) => c.id === idContaFerias(f.id, feriasId));
  if (conta?.pagaEm) throw new RangeError('Essas férias já foram pagas e não podem mais ser desmarcadas.');
  const nova = trocarFuncionario(empresa, { ...f, ferias: f.ferias.filter((x) => x.id !== feriasId) });
  return { ...nova, contas: nova.contas.filter((c) => c.id !== idContaFerias(f.id, feriasId)) };
}

/** Tira férias futuras ainda não pagas (no desligamento ou no início de um aviso). */
function desmarcarFeriasFuturas(empresa: EstadoEmpresa, f: Funcionario, depoisDe: DataISO): { empresa: EstadoEmpresa; funcionario: Funcionario } {
  const futuras = f.ferias.filter((x) => compararDatas(x.inicio, depoisDe) > 0);
  if (futuras.length === 0) return { empresa, funcionario: f };
  const ids = new Set(futuras.map((x) => idContaFerias(f.id, x.id)));
  const funcionario = { ...f, ferias: f.ferias.filter((x) => !futuras.includes(x)) };
  return { empresa: { ...trocarFuncionario(empresa, funcionario), contas: empresa.contas.filter((c) => !(ids.has(c.id) && c.pagaEm === null)) }, funcionario };
}

// ---- disciplina, horas extras e salário ---------------------------------------------------

export function tratarOcorrencia(
  empresa: EstadoEmpresa,
  funcionarioId: number,
  ocorrenciaId: number,
  medida: MedidaDisciplinar,
  diasSuspensao: number,
  data: DataISO,
  ctx: ContextoEmpresa,
): EstadoEmpresa {
  const regras = tabelasDaFolha(data, ctx).clt.disciplina;
  return { ...empresa, rh: aplicarMedida(empresa.rh, funcionarioId, ocorrenciaId, medida, diasSuspensao, data, regras) };
}

export function definirHorasExtrasDaEquipe(empresa: EstadoEmpresa, minutos: number, data: DataISO, ctx: ContextoEmpresa): EstadoEmpresa {
  const limite = tabelasDaFolha(data, ctx).clt.horas_extras.limite_diario_horas;
  return { ...empresa, rh: definirHorasExtras(empresa.rh, minutos, ctx.economia.recrutamento, limite) };
}

/** Aumento de salário (a CLT não deixa reduzir). Vale para a folha do mês em curso. */
export function darAumento(empresa: EstadoEmpresa, funcionarioId: number, novo: Centavos, data: DataISO, ctx: ContextoEmpresa): EstadoEmpresa {
  const f = exigirFuncionario(empresa, funcionarioId);
  if (!Number.isSafeInteger(novo) || novo <= f.salario) throw new RangeError(`O novo salário precisa ser maior que ${formatarReais(f.salario)} (a lei não permite reduzir).`);
  const cobre = f.propostaExterna && novo >= f.propostaExterna.salario;
  const atualizado: Funcionario = { ...f, salario: novo, propostaExterna: cobre ? null : f.propostaExterna };
  return atualizarDecimos(trocarFuncionario(empresa, atualizado), data, ctx).empresa;
}

/** Cobre a proposta da outra empresa: o salário passa a ser o oferecido e o funcionário fica. */
export function cobrirProposta(empresa: EstadoEmpresa, funcionarioId: number, data: DataISO, ctx: ContextoEmpresa): EstadoEmpresa {
  const f = exigirFuncionario(empresa, funcionarioId);
  if (!f.propostaExterna) throw new RangeError(`${f.nome} não tem proposta de outra empresa.`);
  return darAumento(empresa, funcionarioId, f.propostaExterna.salario, data, ctx);
}

// ---- rescisão -------------------------------------------------------------------------------

function calcularRescisaoDe(
  empresa: EstadoEmpresa,
  f: Funcionario,
  modalidade: ModalidadeDesligamento,
  ultimoDia: DataISO,
  diasAvisoIndenizado: number,
  ctx: ContextoEmpresa,
  extra: { fgts?: Centavos; diasRestantes?: number } = {},
): CalculoRescisao {
  const tabelas = tabelasDaFolha(ultimoDia, ctx);
  const gozadas = { ...f, ferias: f.ferias.filter((x) => compararDatas(x.inicio, ultimoDia) <= 0) };
  return calcularRescisao(
    {
      salario: f.salario,
      admissao: f.admissao,
      ultimoDia,
      modalidade,
      diasAvisoIndenizado,
      fgtsDoContrato: extra.fgts ?? fgtsDoContrato(empresa, f.id, ultimoDia),
      decimoTerceiroPago: decimoPagoDe(empresa, f.id),
      feriasUsadas: feriasUsadas(gozadas),
      faltasPorPeriodo: faltasPorPeriodo(f, ultimoDia, tabelas.clt.ferias),
      diasRestantesContrato: extra.diasRestantes,
    },
    tabelas,
  );
}

/** Tira o funcionário da equipe, guarda o termo de rescisão e cria as contas (pagas em até 10 dias). */
function concluirDesligamento(
  empresaInicial: EstadoEmpresa,
  fInicial: Funcionario,
  modalidade: ModalidadeDesligamento,
  aviso: TipoAviso | null,
  comunicadoEm: DataISO,
  calculo: CalculoRescisao,
  hoje: DataISO,
  ctx: ContextoEmpresa,
): { empresa: EstadoEmpresa; desligamento: Desligamento } {
  const { empresa: semFerias, funcionario: f } = desmarcarFeriasFuturas(empresaInicial, fInicial, calculo.ultimoDia);
  const { aviso: _aviso, ...semAviso } = f;
  void _aviso;
  const desligamento: Desligamento = { funcionario: { ...semAviso, propostaExterna: null }, modalidade, aviso, comunicadoEm, calculo };
  const clt = tabelasDaFolha(calculo.ultimoDia, ctx).clt;
  const vencimento = ctx.calendario.ajustarVencimento(calculo.prazoPagamento, clt.rescisao.regra_dia_nao_util);
  const competencia = competenciaDe(calculo.ultimoDia);
  const contas: ContaAPagar[] = [];
  if (calculo.liquido > 0) {
    contas.push({
      id: `rescisao:${f.id}:verbas`,
      descricao: `Rescisão de ${f.nome} (líquido)`,
      categoria: 'salarios',
      competencia,
      vencimento,
      valor: calculo.liquido,
      pagaEm: null,
      detalhe: `Verbas ${formatarReais(calculo.bruto)} − INSS ${formatarReais(calculo.inss)} − IRRF ${formatarReais(calculo.irrf)}`,
      base: calculo.bruto,
    });
  }
  const fgts = calculo.fgtsRescisorio + calculo.multaFgts;
  if (fgts > 0) {
    contas.push({
      id: `rescisao:${f.id}:fgts`,
      descricao: calculo.multaFgts > 0 ? `FGTS rescisório de ${f.nome} (com multa de ${calculo.percentualMulta}%)` : `FGTS rescisório de ${f.nome}`,
      categoria: 'encargos',
      competencia,
      vencimento,
      valor: fgts,
      pagaEm: null,
      detalhe:
        calculo.multaFgts > 0
          ? `FGTS do mês ${formatarReais(calculo.fgtsRescisorio)} + multa de ${calculo.percentualMulta}% sobre ${formatarReais(calculo.baseMulta)}`
          : `FGTS do mês ${formatarReais(calculo.fgtsRescisorio)}`,
    });
  }
  const empresa: EstadoEmpresa = {
    ...semFerias,
    rh: {
      ...semFerias.rh,
      funcionarios: semFerias.rh.funcionarios.filter((x) => x.id !== f.id),
      desligamentos: [...semFerias.rh.desligamentos, desligamento],
    },
    contas: [...semFerias.contas, ...contas],
  };
  return { empresa: atualizarDecimos(empresa, hoje, ctx).empresa, desligamento };
}

// ---- simulação e desligamento -----------------------------------------------------------------

export interface SimulacaoDesligamento {
  funcionario: Funcionario;
  diasDeAviso: number;
  /** Algo impede o desligamento agora (ex.: férias em andamento). */
  bloqueio: string | null;
  /** Sai hoje; o aviso é pago sem trabalho. */
  indenizado: CalculoRescisao;
  /** Trabalha mais 30 dias com jornada reduzida; a rescisão é estimada. */
  trabalhado: { ultimoDia: DataISO; diasTrabalhados: number; diasIndenizados: number; calculo: CalculoRescisao; salariosNoAviso: Centavos };
  /** Acordo (art. 484-A): metade do aviso e da multa; o funcionário precisa aceitar. */
  acordo: CalculoRescisao;
  acordoDisponivel: boolean;
  motivoAcordo: string;
  /** O que a justa causa custaria (só é permitida com falta grave registrada). */
  justaCausa: CalculoRescisao;
  justaCausaPermitida: boolean;
  motivoSemJustaCausa: string;
  /** Contrato de experiência em curso: encerrar antes (art. 479) ou no término. */
  experiencia: { termino: DataISO; diasRestantes: number; antecipada: CalculoRescisao; noTermino: CalculoRescisao; encerrarNoTermino: boolean } | null;
}

/** Chance de o funcionário aceitar um acordo agora (e por que não, quando não dá). */
export function chanceDeAcordo(f: Funcionario, data: DataISO, ctx: ContextoEmpresa): { chance: number; motivo: string } {
  const a = ctx.economia.recrutamento.pessoal.acordo;
  if (f.experiencia) return { chance: 0, motivo: 'Durante a experiência não há aviso-prévio: o acordo não se aplica.' };
  if (f.semAcordoAte && compararDatas(data, f.semAcordoAte) <= 0) {
    return { chance: 0, motivo: `${f.nome} recusou um acordo há pouco. Tente de novo depois de ${formatarCurta(f.semAcordoAte)}.` };
  }
  if (f.propostaExterna) return { chance: Number(a.chance_aceite_com_proposta), motivo: `${f.nome} tem uma proposta de fora: deve aceitar.` };
  return { chance: Number(a.chance_aceite), motivo: `${f.nome} perde metade do aviso e da multa e não recebe seguro-desemprego: pode recusar.` };
}

export function simularDesligamento(empresa: EstadoEmpresa, funcionarioId: number, data: DataISO, ctx: ContextoEmpresa): SimulacaoDesligamento {
  const f = exigirFuncionario(empresa, funcionarioId);
  if (f.aviso) throw new RangeError(`${f.nome} já está cumprindo aviso-prévio.`);
  const clt = tabelasDaFolha(data, ctx).clt;
  const diasDeAviso = diasDeAvisoPrevio(f.admissao, data, clt);
  const diasTrabalhados = Math.min(diasDeAviso, clt.aviso_previo.dias_trabalhados_no_aviso);
  const ultimoDia = somarDias(data, diasTrabalhados);
  const diasIndenizados = diasDeAviso - diasTrabalhados;
  const trabalhado = calcularRescisaoDe(empresa, f, 'sem_justa_causa', ultimoDia, diasIndenizados, ctx, { fgts: fgtsAteOFim(empresa, f, ultimoDia, ctx) });
  const justa = justaCausaPermitida(f, data, clt.disciplina);
  const acordo = chanceDeAcordo(f, data, ctx);
  const ferias = feriasEmAndamento(f, data);
  let experiencia: SimulacaoDesligamento['experiencia'] = null;
  if (f.experiencia) {
    const termino = f.experiencia.termino;
    const diasRestantes = Math.max(0, diferencaEmDias(data, termino));
    experiencia = {
      termino,
      diasRestantes,
      antecipada: calcularRescisaoDe(empresa, f, 'rescisao_antecipada_experiencia', data, 0, ctx, { diasRestantes }),
      noTermino: calcularRescisaoDe(empresa, f, 'termino_contrato_prazo_determinado', termino, 0, ctx, { fgts: fgtsAteOFim(empresa, f, termino, ctx) }),
      encerrarNoTermino: f.experiencia.encerrarNoTermino,
    };
  }
  return {
    funcionario: f,
    diasDeAviso,
    bloqueio: ferias ? `${f.nome} está de férias (ou com as férias já pagas) até ${formatarCurta(fimDasFerias(ferias.inicio, ferias.dias))}. Espere a volta.` : null,
    indenizado: calcularRescisaoDe(empresa, f, 'sem_justa_causa', data, diasDeAviso, ctx),
    trabalhado: {
      ultimoDia,
      diasTrabalhados,
      diasIndenizados,
      calculo: trabalhado,
      salariosNoAviso: Number((BigInt(f.salario) * BigInt(diasTrabalhados)) / BigInt(clt.mes_comercial_dias)),
    },
    acordo: calcularRescisaoDe(empresa, f, 'acordo_entre_as_partes', data, diasDeAviso, ctx),
    acordoDisponivel: acordo.chance > 0,
    motivoAcordo: acordo.motivo,
    justaCausa: calcularRescisaoDe(empresa, f, 'justa_causa', data, 0, ctx),
    justaCausaPermitida: justa.permitida,
    motivoSemJustaCausa: justa.motivo,
    experiencia,
  };
}

export type ResultadoDesligamento =
  | { tipo: 'desligado'; desligamento: Desligamento }
  | { tipo: 'cumprindo_aviso'; ultimoDia: DataISO }
  | { tipo: 'encerra_no_termino'; ultimoDia: DataISO }
  | { tipo: 'acordo_recusado'; ate: DataISO };

/**
 * Desliga o funcionário por iniciativa da empresa. Sem justa causa: com aviso
 * indenizado sai hoje; com aviso trabalhado, trabalha mais 30 dias (2 h a
 * menos por dia). Na experiência: encerra hoje (indenização do art. 479) ou
 * marca para não continuar no término. A justa causa só com falta grave.
 */
export function desligarFuncionario(
  empresa: EstadoEmpresa,
  funcionarioId: number,
  modalidade: ModalidadeDesligamento,
  aviso: TipoAviso,
  data: DataISO,
  ctx: ContextoEmpresa,
): { empresa: EstadoEmpresa; resultado: ResultadoDesligamento } {
  const sim = simularDesligamento(empresa, funcionarioId, data, ctx);
  const f = sim.funcionario;
  if (sim.bloqueio) throw new RangeError(sim.bloqueio);
  const concluir = (calculo: CalculoRescisao, tipoAviso: TipoAviso | null) => {
    const r = concluirDesligamento(empresa, f, modalidade, tipoAviso, data, calculo, data, ctx);
    return { empresa: r.empresa, resultado: { tipo: 'desligado', desligamento: r.desligamento } as ResultadoDesligamento };
  };
  switch (modalidade) {
    case 'justa_causa':
      if (!sim.justaCausaPermitida) throw new RangeError(sim.motivoSemJustaCausa);
      return concluir(sim.justaCausa, null);
    case 'rescisao_antecipada_experiencia':
      if (!sim.experiencia) throw new RangeError(`${f.nome} não está em contrato de experiência.`);
      return concluir(sim.experiencia.antecipada, null);
    case 'termino_contrato_prazo_determinado': {
      if (!f.experiencia) throw new RangeError(`${f.nome} não está em contrato de experiência.`);
      const atualizado = { ...f, experiencia: { ...f.experiencia, encerrarNoTermino: true } };
      return { empresa: trocarFuncionario(empresa, atualizado), resultado: { tipo: 'encerra_no_termino', ultimoDia: f.experiencia.termino } };
    }
    case 'sem_justa_causa': {
      if (f.experiencia) throw new RangeError(`${f.nome} está na experiência: encerre a experiência em vez de dispensar com aviso.`);
      if (aviso === 'indenizado') return concluir(sim.indenizado, 'indenizado');
      const t = sim.trabalhado;
      const { empresa: semFerias, funcionario } = desmarcarFeriasFuturas(empresa, f, data);
      const comAviso: Funcionario = { ...funcionario, aviso: { comunicadoEm: data, ultimoDia: t.ultimoDia, diasIndenizados: t.diasIndenizados, modalidade: 'sem_justa_causa' } };
      return { empresa: trocarFuncionario(semFerias, comAviso), resultado: { tipo: 'cumprindo_aviso', ultimoDia: t.ultimoDia } };
    }
    default:
      throw new RangeError('Essa modalidade não depende só da empresa.');
  }
}

/** Desfaz a decisão de encerrar a experiência no término (o contrato segue normalmente). */
export function manterExperiencia(empresa: EstadoEmpresa, funcionarioId: number): EstadoEmpresa {
  const f = exigirFuncionario(empresa, funcionarioId);
  if (!f.experiencia) throw new RangeError(`${f.nome} não está em contrato de experiência.`);
  return trocarFuncionario(empresa, { ...f, experiencia: { ...f.experiencia, encerrarNoTermino: false } });
}

/** Propõe um acordo (art. 484-A). Se o funcionário aceitar, sai hoje com metade do aviso e multa de 20%. */
export function proporAcordo(
  empresa: EstadoEmpresa,
  funcionarioId: number,
  data: DataISO,
  ctx: ContextoEmpresa,
  rng: EstadoRng,
): { empresa: EstadoEmpresa; resultado: ResultadoDesligamento; rng: EstadoRng } {
  const sim = simularDesligamento(empresa, funcionarioId, data, ctx);
  const f = sim.funcionario;
  if (sim.bloqueio) throw new RangeError(sim.bloqueio);
  const { chance, motivo } = chanceDeAcordo(f, data, ctx);
  if (chance <= 0) throw new RangeError(motivo);
  const [u, novo] = proximoAleatorio(rng);
  if (u >= chance) {
    const ate = somarDias(data, ctx.economia.recrutamento.pessoal.acordo.carencia_dias);
    return { empresa: trocarFuncionario(empresa, { ...f, semAcordoAte: ate }), resultado: { tipo: 'acordo_recusado', ate }, rng: novo };
  }
  const r = concluirDesligamento(empresa, f, 'acordo_entre_as_partes', 'indenizado', data, sim.acordo, data, ctx);
  return { empresa: r.empresa, resultado: { tipo: 'desligado', desligamento: r.desligamento }, rng: novo };
}

// ---- pedido de demissão ----------------------------------------------------------------------

/**
 * Aceita o pedido de demissão. O funcionário cumpre 30 dias de aviso (sem
 * redução de jornada) ou a empresa dispensa o cumprimento: sai hoje e não
 * recebe os dias que não trabalhou.
 */
export function aceitarPedidoDeDemissao(
  empresa: EstadoEmpresa,
  funcionarioId: number,
  dispensarAviso: boolean,
  data: DataISO,
  ctx: ContextoEmpresa,
): { empresa: EstadoEmpresa; resultado: ResultadoDesligamento; eventos: EventoEmpresa[] } {
  const f = exigirFuncionario(empresa, funcionarioId);
  if (f.aviso) throw new RangeError(`${f.nome} já está cumprindo aviso-prévio.`);
  const clt = tabelasDaFolha(data, ctx).clt;
  if (dispensarAviso) {
    const calculo = calcularRescisaoDe(empresa, f, 'pedido_de_demissao', data, 0, ctx);
    const r = concluirDesligamento(empresa, f, 'pedido_de_demissao', null, data, calculo, data, ctx);
    return { empresa: r.empresa, resultado: { tipo: 'desligado', desligamento: r.desligamento }, eventos: [{ tipo: 'desligamento', data, desligamento: r.desligamento }] };
  }
  const ultimoDia = somarDias(data, clt.aviso_previo.dias_base);
  const { empresa: semFerias, funcionario } = desmarcarFeriasFuturas(empresa, f, data);
  const comAviso: Funcionario = { ...funcionario, propostaExterna: null, aviso: { comunicadoEm: data, ultimoDia, diasIndenizados: 0, modalidade: 'pedido_de_demissao' } };
  return {
    empresa: trocarFuncionario(semFerias, comAviso),
    resultado: { tipo: 'cumprindo_aviso', ultimoDia },
    eventos: [{ tipo: 'pedido_de_demissao', data, funcionario: comAviso, ultimoDia }],
  };
}

// ---- o que acontece com o tempo -------------------------------------------------------------

/**
 * Virada do dia para os contratos: termina o aviso de quem cumpriu (rescisão
 * no dia seguinte ao último), resolve o fim da experiência (prorroga, efetiva
 * ou encerra) e transforma em pedido de demissão a proposta de fora que ficou
 * sem resposta.
 */
export function processarContratos(empresaInicial: EstadoEmpresa, data: DataISO, ctx: ContextoEmpresa): { empresa: EstadoEmpresa; eventos: EventoEmpresa[] } {
  let empresa = empresaInicial;
  const eventos: EventoEmpresa[] = [];
  for (const f of empresaInicial.rh.funcionarios) {
    const atual = empresa.rh.funcionarios.find((x) => x.id === f.id);
    if (!atual) continue;
    if (atual.aviso && compararDatas(atual.aviso.ultimoDia, data) < 0) {
      const a = atual.aviso;
      const calculo = calcularRescisaoDe(empresa, atual, a.modalidade, a.ultimoDia, a.diasIndenizados, ctx);
      const r = concluirDesligamento(empresa, atual, a.modalidade, 'trabalhado', a.comunicadoEm, calculo, data, ctx);
      empresa = r.empresa;
      eventos.push({ tipo: 'desligamento', data, desligamento: r.desligamento });
      continue;
    }
    if (atual.experiencia && compararDatas(atual.experiencia.termino, data) < 0) {
      const e = atual.experiencia;
      if (e.encerrarNoTermino) {
        const calculo = calcularRescisaoDe(empresa, atual, 'termino_contrato_prazo_determinado', e.termino, 0, ctx);
        const r = concluirDesligamento(empresa, atual, 'termino_contrato_prazo_determinado', null, e.termino, calculo, data, ctx);
        empresa = r.empresa;
        eventos.push({ tipo: 'desligamento', data, desligamento: r.desligamento });
        continue;
      }
      const prorrogada = e.prorrogacao !== null;
      const novo: Funcionario = { ...atual, experiencia: prorrogada ? { termino: e.prorrogacao!, prorrogacao: null, encerrarNoTermino: false } : null };
      empresa = trocarFuncionario(empresa, novo);
      eventos.push({ tipo: 'experiencia', data, funcionario: novo, resultado: prorrogada ? 'prorrogada' : 'efetivado' });
      continue;
    }
    if (atual.propostaExterna && compararDatas(atual.propostaExterna.respostaAte, data) < 0) {
      const r = aceitarPedidoDeDemissao(empresa, atual.id, false, data, ctx);
      empresa = r.empresa;
      eventos.push(...r.eventos);
    }
  }
  return { empresa, eventos };
}

/** Avisos de férias que começam hoje ou terminaram ontem. */
export function eventosDeFerias(empresa: EstadoEmpresa, data: DataISO): EventoEmpresa[] {
  const eventos: EventoEmpresa[] = [];
  const ontem = somarDias(data, -1);
  for (const f of empresa.rh.funcionarios) {
    for (const x of f.ferias) {
      if (x.inicio === data) eventos.push({ tipo: 'ferias', data, funcionario: f, ferias: x, momento: 'inicio' });
      if (fimDasFerias(x.inicio, x.dias) === ontem) eventos.push({ tipo: 'ferias', data, funcionario: f, ferias: x, momento: 'fim' });
    }
  }
  return eventos;
}

export { feriasNoDia };
