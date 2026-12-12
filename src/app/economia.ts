/**
 * Carrega os dados de economia (data/economia/) e de segmentos (data/segmentos/).
 * São valores de equilíbrio do jogo, não valores legais. O núcleo os recebe prontos.
 */

import { reaisParaCentavos } from '../core/dinheiro/dinheiro';
import type { Economia } from '../core/empresa/tipos';
import type { ConfigComercial } from '../core/clientes/tipos';

import cidades from '../../data/economia/cidades.json';
import despesas from '../../data/economia/despesas_fixas.json';
import inicial from '../../data/economia/empresa_inicial.json';
import comercial from '../../data/economia/comercial.json';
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
  problemas.push(...problemasDoComercial(economia.comercial, valor));
  if (problemas.length > 0) throw new Error(`Dados de economia inválidos:\n- ${problemas.join('\n- ')}`);
  return economia;
}

function ehFaixa(f: unknown, decimal: boolean): boolean {
  if (!Array.isArray(f) || f.length !== 2) return false;
  const [a, b] = f.map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a! < 0 || a! > b!) return false;
  return decimal ? f.every((x) => typeof x === 'string') : f.every((x) => Number.isInteger(x));
}

function problemasDoComercial(c: ConfigComercial, valor: (texto: unknown, onde: string) => void): string[] {
  const problemas: string[] = [];
  valor(c.preco_hora_referencia, 'preço por hora');
  valor(c.oportunidades.arredondar_valor_para, 'arredondamento das propostas');
  if (!Number.isInteger(c.producao_do_dono_minutos_por_dia) || c.producao_do_dono_minutos_por_dia <= 0) {
    problemas.push('produção diária do dono inválida');
  }
  const o = c.oportunidades;
  if (!ehFaixa(o.intervalo_dias, false) || o.intervalo_dias[0] < 1) problemas.push('intervalo entre clientes inválido');
  if (!ehFaixa(o.pontualidade_do_cliente, false) || o.pontualidade_do_cliente[1] > 100) problemas.push('pontualidade inválida');
  if (!ehFaixa(o.atraso_de_pagamento_dias, false)) problemas.push('atraso de pagamento inválido');
  if (!ehFaixa(o.desconto_sugerido, true) || !ehFaixa(o.teto_negociacao, true)) problemas.push('faixas de preço inválidas');
  if (!(o.maximo_abertas >= 1) || !(o.validade_dias >= 1) || !(o.primeira_apos_dias >= 0)) problemas.push('regras das propostas inválidas');
  if (c.tipos_de_projeto.length === 0) problemas.push('nenhum tipo de projeto');
  for (const t of c.tipos_de_projeto) {
    if (!ehFaixa(t.horas, false) || t.horas[0] < 10) problemas.push(`projeto ${t.id}: horas inválidas`);
    if (!ehFaixa(t.fator_prazo, true)) problemas.push(`projeto ${t.id}: fator de prazo inválido`);
    if (!(t.peso > 0)) problemas.push(`projeto ${t.id}: peso inválido`);
  }
  if (!c.tipos_de_projeto.some((t) => t.reputacao_minima <= c.reputacao.minima)) problemas.push('nenhum projeto para reputação mínima');
  for (const cond of c.condicoes_de_pagamento) {
    const soma = cond.parcelas.reduce((s, p) => s + Number(p.percentual), 0);
    if (cond.parcelas.length === 0 || Math.abs(soma - 100) > 1e-9) problemas.push(`condição ${cond.id}: parcelas não somam 100%`);
    if (!cond.parcelas.some((p) => p.momento === 'entrega')) problemas.push(`condição ${cond.id}: sem parcela na entrega`);
  }
  if (c.condicoes_de_pagamento.length === 0) problemas.push('nenhuma condição de pagamento');
  if (c.clientes.length === 0) problemas.push('nenhum cliente cadastrado');
  return problemas;
}

export function carregarEconomia(): Economia {
  return validarEconomia({
    cidades: cidades.cidades,
    despesas: despesas.despesas as Economia['despesas'],
    inicial: inicial as Economia['inicial'],
    segmentos: [desenvolvimentoSoftware],
    comercial: comercial as unknown as ConfigComercial,
  });
}
