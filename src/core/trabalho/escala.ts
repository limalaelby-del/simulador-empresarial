/**
 * Escala de trabalho da empresa (dias e horários) e conferência com os
 * limites legais de jornada. Os limites vêm de data/legislacao/jornada.json,
 * recebidos já carregados; aqui não há nenhum valor legal fixo.
 */

import type { VigenciaBase } from '../legislacao/tabelas';

/** Horário no formato "HH:MM". */
export type Horario = string;

export interface EscalaDeTrabalho {
  /** Dias trabalhados, de 1 (segunda) a 7 (domingo). */
  diasDaSemana: readonly number[];
  inicio: Horario;
  fim: Horario;
  /** Duração do intervalo de almoço, em minutos. */
  intervaloMinutos: number;
  /** Horário em que o intervalo começa. */
  inicioIntervalo: Horario;
}

export interface VigenciaJornada extends VigenciaBase {
  horas_semanais: number;
  horas_diarias: number;
  divisor_mensal_horas: number;
  dias_de_repouso_semanal: number;
  intervalo_almoco_minutos: { minimo: number; maximo: number };
  adicional_hora_extra: string;
}

export function minutosDoHorario(horario: Horario): number {
  const partes = /^(\d{2}):(\d{2})$/.exec(horario);
  if (!partes) throw new RangeError(`Horário inválido: "${horario}"`);
  const horas = Number(partes[1]);
  const minutos = Number(partes[2]);
  if (horas > 23 || minutos > 59) throw new RangeError(`Horário inválido: "${horario}"`);
  return horas * 60 + minutos;
}

export function formatarMinutos(totalMinutos: number): Horario {
  const horas = Math.floor(totalMinutos / 60);
  const minutos = totalMinutos % 60;
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
}

/** Duração em texto curto, por exemplo 504 → "8h24". */
export function formatarDuracao(totalMinutos: number): string {
  const horas = Math.floor(totalMinutos / 60);
  const minutos = totalMinutos % 60;
  return minutos === 0 ? `${horas}h` : `${horas}h${String(minutos).padStart(2, '0')}`;
}

/** Minutos entre a entrada e a saída (inclui o almoço). */
export function minutosDePermanencia(escala: EscalaDeTrabalho): number {
  return minutosDoHorario(escala.fim) - minutosDoHorario(escala.inicio);
}

/** Minutos efetivamente trabalhados em um dia (sem o almoço). */
export function minutosTrabalhadosPorDia(escala: EscalaDeTrabalho): number {
  return minutosDePermanencia(escala) - escala.intervaloMinutos;
}

export function minutosTrabalhadosPorSemana(escala: EscalaDeTrabalho): number {
  return minutosTrabalhadosPorDia(escala) * escala.diasDaSemana.length;
}

export interface ConferenciaEscala {
  minutosPorDia: number;
  minutosPorSemana: number;
  limiteSemanalMinutos: number;
  /** Minutos por semana acima do limite legal (0 se dentro). Viram hora extra. */
  excedenteSemanalMinutos: number;
  diasDeRepouso: number;
  /** Passa de 8h por dia: só vale com acordo de compensação. */
  exigeAcordoDeCompensacao: boolean;
  /** Problemas que tornam a escala irregular. Lista vazia: escala dentro da lei. */
  problemas: string[];
}

/** Confere a escala contra os limites legais da vigência informada. */
export function conferirEscala(escala: EscalaDeTrabalho, lei: VigenciaJornada): ConferenciaEscala {
  const problemas: string[] = [];
  const dias = new Set(escala.diasDaSemana);
  if (dias.size !== escala.diasDaSemana.length || [...dias].some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    throw new RangeError('Dias da semana devem ser números distintos de 1 a 7');
  }
  const inicio = minutosDoHorario(escala.inicio);
  const fim = minutosDoHorario(escala.fim);
  const inicioIntervalo = minutosDoHorario(escala.inicioIntervalo);
  if (fim <= inicio) throw new RangeError('A saída deve ser depois da entrada');
  if (inicioIntervalo < inicio || inicioIntervalo + escala.intervaloMinutos > fim) {
    throw new RangeError('O almoço deve ficar dentro do expediente');
  }

  const minutosPorDia = minutosTrabalhadosPorDia(escala);
  const minutosPorSemana = minutosPorDia * dias.size;
  const limiteSemanalMinutos = lei.horas_semanais * 60;
  const excedenteSemanalMinutos = Math.max(0, minutosPorSemana - limiteSemanalMinutos);
  const diasDeRepouso = 7 - dias.size;

  if (excedenteSemanalMinutos > 0) {
    problemas.push(
      `A escala soma ${formatarDuracao(minutosPorSemana)} por semana, acima do limite de ${lei.horas_semanais}h: ` +
        `${formatarDuracao(excedenteSemanalMinutos)} viram hora extra.`,
    );
  }
  if (diasDeRepouso < lei.dias_de_repouso_semanal) {
    problemas.push(`A escala dá ${diasDeRepouso} dia(s) de descanso; a lei exige ${lei.dias_de_repouso_semanal}.`);
  }
  // O intervalo mínimo de 1h vale para quem trabalha mais de 6h por dia (CLT, art. 71).
  if (minutosPorDia > 6 * 60) {
    const { minimo, maximo } = lei.intervalo_almoco_minutos;
    if (escala.intervaloMinutos < minimo || escala.intervaloMinutos > maximo) {
      problemas.push(`O almoço deve durar entre ${formatarDuracao(minimo)} e ${formatarDuracao(maximo)}.`);
    }
  }

  return {
    minutosPorDia,
    minutosPorSemana,
    limiteSemanalMinutos,
    excedenteSemanalMinutos,
    diasDeRepouso,
    exigeAcordoDeCompensacao: minutosPorDia > lei.horas_diarias * 60,
    problemas,
  };
}
