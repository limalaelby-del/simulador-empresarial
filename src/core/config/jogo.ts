/**
 * Parâmetros de jogabilidade (não legais). Valores legais ficam em
 * data/legislacao/. Estes podem ser ajustados no balanceamento.
 */

import type { RegrasExpediente } from '../tempo/calendario';
import type { EscalaDeTrabalho } from '../trabalho/escala';

export const CONFIG_TEMPO = {
  /** Duração real, em ms, de um dia de expediente na velocidade 1x (D-007). */
  msPorDiaDeExpediente: 15_000,
  /** Duração real, em ms, de fim de semana ou feriado na velocidade 1x (D-007). */
  msPorDiaSemExpediente: 3_000,
  velocidadesPermitidas: [0, 1, 2, 4] as const,
  /** Maior intervalo real processado de uma vez (evita saltos ao voltar de uma aba inativa). */
  msMaximoPorPasso: 250,
} as const;

export type Velocidade = (typeof CONFIG_TEMPO.velocidadesPermitidas)[number];

/**
 * D-021: escala da empresa. Escolha do jogador (não é valor legal): segunda a
 * sexta, das 08:00 às 17:36, com 1h12 de almoço. Soma 8h24 por dia e 42h por
 * semana, o limite da nova jornada. O relógio do jogo mostra este horário.
 */
export const ESCALA_DA_EMPRESA: EscalaDeTrabalho = {
  diasDaSemana: [1, 2, 3, 4, 5],
  inicio: '08:00',
  fim: '17:36',
  inicioIntervalo: '12:00',
  intervaloMinutos: 72,
};

/** D-016: Sexta-feira da Paixão sem expediente; Carnaval e Corpus Christi com expediente. */
export const REGRAS_EXPEDIENTE: RegrasExpediente = {
  tiposMoveisSemExpediente: ['feriado_religioso_municipal_usual'],
};

/** D-006: data de início do jogo. */
export const DATA_INICIAL_JOGO = '2026-01-01';
