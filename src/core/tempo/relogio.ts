/**
 * Relógio do jogo: converte tempo real em tempo de jogo, de forma
 * determinística (mesma sequência de entradas, mesmo resultado).
 */

import { somarDias, type DataISO } from '../datas/data';
import { CONFIG_TEMPO, ESCALA_DA_EMPRESA, type Velocidade } from '../config/jogo';
import { minutosDoHorario, type EscalaDeTrabalho } from '../trabalho/escala';

export interface EstadoTempo {
  /** Dia atual do jogo. */
  data: DataISO;
  /** Quanto do dia atual já passou, de 0 (inclusive) a 1 (exclusive). */
  fracaoDia: number;
  velocidade: Velocidade;
}

export interface CalendarioExpediente {
  ehDiaDeExpediente(data: DataISO): boolean;
}

export interface ResultadoAvanco {
  tempo: EstadoTempo;
  /** Dias que começaram durante o avanço, em ordem. */
  diasIniciados: DataISO[];
}

export function duracaoDoDiaMs(data: DataISO, calendario: CalendarioExpediente): number {
  return calendario.ehDiaDeExpediente(data) ? CONFIG_TEMPO.msPorDiaDeExpediente : CONFIG_TEMPO.msPorDiaSemExpediente;
}

/** Avança o relógio por `msReais` de tempo real, respeitando a velocidade. */
export function avancarTempo(tempo: EstadoTempo, msReais: number, calendario: CalendarioExpediente): ResultadoAvanco {
  if (tempo.velocidade === 0 || msReais <= 0) return { tempo, diasIniciados: [] };

  let restanteMs = msReais * tempo.velocidade;
  let { data, fracaoDia } = tempo;
  const diasIniciados: DataISO[] = [];

  while (restanteMs > 0) {
    const duracao = duracaoDoDiaMs(data, calendario);
    const faltaNoDia = (1 - fracaoDia) * duracao;
    if (restanteMs < faltaNoDia) {
      fracaoDia += restanteMs / duracao;
      restanteMs = 0;
    } else {
      restanteMs -= faltaNoDia;
      data = somarDias(data, 1);
      fracaoDia = 0;
      diasIniciados.push(data);
    }
  }

  return { tempo: { ...tempo, data, fracaoDia }, diasIniciados };
}

/**
 * Hora do dia exibida: o dia do jogo vai da entrada à saída da escala
 * (08:00 às 17:36, D-017/D-021), arredondada para baixo no múltiplo de `passoMinutos`.
 */
export function horaExibida(
  fracaoDia: number,
  passoMinutos = 10,
  escala: EscalaDeTrabalho = ESCALA_DA_EMPRESA,
): { horas: number; minutos: number } {
  const inicio = minutosDoHorario(escala.inicio);
  const totalMinutos = minutosDoHorario(escala.fim) - inicio;
  const exato = inicio + Math.floor(fracaoDia * totalMinutos);
  const absoluto = Math.floor(exato / passoMinutos) * passoMinutos;
  return { horas: Math.floor(absoluto / 60), minutos: absoluto % 60 };
}

export function formatarHora(fracaoDia: number, passoMinutos = 10, escala: EscalaDeTrabalho = ESCALA_DA_EMPRESA): string {
  const { horas, minutos } = horaExibida(fracaoDia, passoMinutos, escala);
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
}

/** Verdadeiro durante o almoço da escala. */
export function ehHorarioDeAlmoco(fracaoDia: number, escala: EscalaDeTrabalho = ESCALA_DA_EMPRESA): boolean {
  const inicio = minutosDoHorario(escala.inicio);
  const agora = inicio + fracaoDia * (minutosDoHorario(escala.fim) - inicio);
  const almoco = minutosDoHorario(escala.inicioIntervalo);
  return agora >= almoco && agora < almoco + escala.intervaloMinutos;
}

export function ehVelocidadeValida(valor: unknown): valor is Velocidade {
  return (CONFIG_TEMPO.velocidadesPermitidas as readonly unknown[]).includes(valor);
}
