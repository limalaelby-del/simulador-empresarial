/**
 * Carrega os dados de economia (data/economia/) e de segmentos (data/segmentos/).
 * São valores de equilíbrio do jogo, não valores legais. O núcleo os recebe prontos.
 */

import { reaisParaCentavos } from '../core/dinheiro/dinheiro';
import type { Economia } from '../core/empresa/tipos';

import cidades from '../../data/economia/cidades.json';
import despesas from '../../data/economia/despesas_fixas.json';
import inicial from '../../data/economia/empresa_inicial.json';
import desenvolvimentoSoftware from '../../data/segmentos/desenvolvimento_software.json';

/** Confere o que o núcleo assume sobre os dados; lança erro com a lista de problemas. */
export function validarEconomia(economia: Economia): Economia {
  const problemas: string[] = [];
  const valor = (texto: unknown, onde: string) => {
    try {
      if (typeof texto !== 'string' || reaisParaCentavos(texto) < 0) problemas.push(`${onde}: valor inválido`);
    } catch {
      problemas.push(`${onde}: valor inválido`);
    }
  };
  if (economia.cidades.length === 0) problemas.push('nenhuma cidade cadastrada');
  for (const c of economia.cidades) {
    valor(c.aluguel_m2, `cidade ${c.id}`);
    valor(c.condominio_iptu_m2, `cidade ${c.id}`);
  }
  for (const d of economia.despesas) {
    if (d.calculo === 'fixo') valor(d.valor, `despesa ${d.id}`);
    else if (d.calculo !== 'por_m2_da_cidade' || !d.campo_cidade) problemas.push(`despesa ${d.id}: cálculo inválido`);
    if (!Number.isInteger(d.dia_vencimento) || d.dia_vencimento < 1 || d.dia_vencimento > 31) problemas.push(`despesa ${d.id}: dia inválido`);
  }
  valor(economia.inicial.custos_de_abertura.valor, 'custos de abertura');
  for (const c of economia.inicial.capitais) valor(c.valor, `capital ${c.id}`);
  if (!(economia.inicial.sala.area_m2 > 0)) problemas.push('área da sala inválida');
  if (!economia.segmentos.some((s) => s.disponivel)) problemas.push('nenhum segmento disponível');
  if (problemas.length > 0) throw new Error(`Dados de economia inválidos:\n- ${problemas.join('\n- ')}`);
  return economia;
}

export function carregarEconomia(): Economia {
  return validarEconomia({
    cidades: cidades.cidades,
    despesas: despesas.despesas as Economia['despesas'],
    inicial: inicial as Economia['inicial'],
    segmentos: [desenvolvimentoSoftware],
  });
}
