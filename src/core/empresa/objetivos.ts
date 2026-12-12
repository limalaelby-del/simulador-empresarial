/**
 * Progresso do objetivo escolhido na criação da empresa.
 */

import { reaisParaCentavos, formatarReais } from '../dinheiro/dinheiro';
import { faturamentoAcumulado } from '../clientes/comercial';
import type { EstadoEmpresa, Objetivo } from './tipos';

export interface ProgressoObjetivo {
  atual: number;
  meta: number;
  /** 0 a 1, para a barra de progresso. */
  fracao: number;
  concluido: boolean;
  texto: string;
}

/** Maior sequência de meses fechados com saldo final não negativo, e a sequência atual. */
export function sequenciasNoAzul(empresa: EstadoEmpresa): { atual: number; maior: number } {
  let atual = 0;
  let maior = 0;
  for (const f of empresa.fechamentos) {
    atual = f.saldoFinal >= 0 ? atual + 1 : 0;
    maior = Math.max(maior, atual);
  }
  return { atual, maior };
}

export function progressoDoObjetivo(objetivo: Objetivo, empresa: EstadoEmpresa): ProgressoObjetivo {
  const funcionarios = empresa.rh.funcionarios.length;
  switch (objetivo.tipo) {
    case 'meses_no_azul': {
      const meta = Number(objetivo.meta);
      const { atual, maior } = sequenciasNoAzul(empresa);
      const concluido = maior >= meta;
      const mostrado = concluido ? meta : atual;
      return { atual: mostrado, meta, fracao: mostrado / meta, concluido, texto: `${mostrado} de ${meta} meses no azul` };
    }
    case 'funcionarios': {
      const meta = Number(objetivo.meta);
      const atual = Math.min(funcionarios, meta);
      return { atual, meta, fracao: atual / meta, concluido: funcionarios >= meta, texto: `${funcionarios} de ${meta} funcionários` };
    }
    case 'faturamento_acumulado': {
      const meta = reaisParaCentavos(String(objetivo.meta));
      // Faturamento = notas fiscais emitidas (o que o cliente ainda vai pagar também conta).
      const atual = faturamentoAcumulado(empresa.comercial);
      return {
        atual,
        meta,
        fracao: Math.min(1, atual / meta),
        concluido: atual >= meta,
        texto: `${formatarReais(atual)} de ${formatarReais(meta)} faturados`,
      };
    }
  }
}
