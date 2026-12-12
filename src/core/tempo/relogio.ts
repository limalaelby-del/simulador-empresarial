/**
 * Relógio do jogo: converte tempo real em tempo de jogo, de forma
 * determinística (mesma sequência de entradas, mesmo resultado).
 */

import { somarDias, type DataISO } from '../datas/data';
import { CONFIG_TEMPO, type Velocidade } from '../config/jogo';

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

/** Hora do dia exibida (expediente das 08:00 às 18:00), arredondada para baixo no múltiplo de `passoMinutos`. */
export function horaExibida(fracaoDia: number, passoMinutos = 10): { horas: number; minutos: number } {
  const totalMinutos = (CONFIG_TEMPO.horaFinal - CONFIG_TEMPO.horaInicial) * 60;
  const decorridos = Math.floor((fracaoDia * totalMinutos) / passoMinutos) * passoMinutos;
  const absoluto = CONFIG_TEMPO.horaInicial * 60 + decorridos;
  return { horas: Math.floor(absoluto / 60), minutos: absoluto % 60 };
}

export function formatarHora(fracaoDia: number, passoMinutos = 10): string {
  const { horas, minutos } = horaExibida(fracaoDia, passoMinutos);
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
}

export function ehVelocidadeValida(valor: unknown): valor is Velocidade {
  return (CONFIG_TEMPO.velocidadesPermitidas as readonly unknown[]).includes(valor);
}
