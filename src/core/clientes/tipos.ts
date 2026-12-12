/**
 * Tipos do lado comercial: oportunidades (propostas de clientes), projetos,
 * notas fiscais e a configuração de equilíbrio (data/economia/comercial.json).
 */

import type { Centavos } from '../dinheiro/dinheiro';
import type { DataISO } from '../datas/data';

// ---- configuração (data/economia/comercial.json) -------------------------

export interface TipoDeProjeto {
  id: string;
  nome: string;
  /** Horas de trabalho, mínimo e máximo. */
  horas: [number, number];
  /** Prazo = horas ÷ produção diária do dono × fator (decimais em texto). */
  fator_prazo: [string, string];
  peso: number;
  reputacao_minima: number;
}

export interface ParcelaDePagamento {
  momento: 'assinatura' | 'entrega';
  percentual: string;
  /** Dias corridos entre a emissão da nota e o vencimento. */
  prazo_dias: number;
}

export interface CondicaoDePagamento {
  id: string;
  rotulo: string;
  peso: number;
  parcelas: ParcelaDePagamento[];
}

export interface ConfigComercial {
  preco_hora_referencia: string;
  producao_do_dono_minutos_por_dia: number;
  reputacao: {
    inicial: number;
    minima: number;
    maxima: number;
    entrega_no_prazo: number;
    atraso: number;
    desconto_por_atraso: string;
  };
  oportunidades: {
    maximo_abertas: number;
    validade_dias: number;
    primeira_apos_dias: number;
    intervalo_dias: [number, number];
    desconto_sugerido: [string, string];
    teto_negociacao: [string, string];
    bonus_teto_por_ponto_de_reputacao: string;
    arredondar_valor_para: string;
    pontualidade_do_cliente: [number, number];
    atraso_de_pagamento_dias: [number, number];
  };
  condicoes_de_pagamento: CondicaoDePagamento[];
  tipos_de_projeto: TipoDeProjeto[];
  clientes: string[];
}

// ---- estado salvo --------------------------------------------------------

/** Um cliente pedindo orçamento. O teto de negociação fica escondido do jogador. */
export interface Oportunidade {
  id: number;
  cliente: string;
  tipo: string;
  nome: string;
  horas: number;
  /** Prazo em dias de expediente contados a partir do dia seguinte ao aceite. */
  prazoDias: number;
  valorSugerido: Centavos;
  /** Maior valor que o cliente aceita pagar (não aparece na interface). */
  valorMaximo: Centavos;
  condicao: string;
  /** Chance (%) de o cliente pagar em dia (não aparece na interface). */
  pontualidade: number;
  chegouEm: DataISO;
  validaAte: DataISO;
}

export interface Projeto {
  id: number;
  cliente: string;
  nome: string;
  valor: Centavos;
  condicao: string;
  pontualidade: number;
  /** Trabalho em minutos. */
  minutosTotais: number;
  minutosFeitos: number;
  aceitoEm: DataISO;
  /** Último dia de expediente para entregar sem atraso. */
  prazo: DataISO;
  entregueEm: DataISO | null;
  atrasado: boolean;
}

/** Nota fiscal de serviço emitida. Cada nota é também uma conta a receber. */
export interface NotaFiscal {
  numero: number;
  projetoId: number;
  cliente: string;
  descricao: string;
  data: DataISO;
  /** Mês da receita para o Simples Nacional ("AAAA-MM"). */
  competencia: string;
  valor: Centavos;
  vencimento: DataISO;
  /** Quando o dinheiro de fato entra (pode passar do vencimento; não aparece na interface). */
  recebimentoPrevisto: DataISO;
  recebidaEm: DataISO | null;
}

export interface EstadoComercial {
  /** 0 a 100. Afeta a frequência de clientes, o porte dos projetos e quanto aceitam pagar. */
  reputacao: number;
  oportunidades: Oportunidade[];
  projetos: Projeto[];
  notas: NotaFiscal[];
  proximaOportunidadeEm: DataISO;
  proximoId: number;
  proximaNota: number;
}

export type EventoComercial =
  | { tipo: 'oportunidade'; data: DataISO; oportunidade: Oportunidade }
  | { tipo: 'oportunidade_expirada'; data: DataISO; cliente: string }
  | { tipo: 'entrega'; data: DataISO; projeto: Projeto; noPrazo: boolean }
  | { tipo: 'atraso'; data: DataISO; projeto: Projeto }
  | { tipo: 'recebimento'; data: DataISO; nota: NotaFiscal };
