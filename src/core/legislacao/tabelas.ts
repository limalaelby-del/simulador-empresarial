/**
 * Estrutura comum das tabelas legais em data/legislacao/.
 *
 * O núcleo não importa os arquivos JSON: recebe as tabelas já carregadas e
 * validadas. Assim os cálculos continuam puros e testáveis.
 */

import { compararDatas, ehDataValida, type DataISO } from '../datas/data';

export type StatusTabela = 'A VALIDAR' | 'VALIDADO';

export interface VigenciaBase {
  inicio: DataISO;
  fim: DataISO | null;
  fonte: string | string[];
}

export interface TabelaLegal<V extends VigenciaBase = VigenciaBase> {
  tabela: string;
  status: StatusTabela;
  descricao?: string;
  vigencias: V[];
}

export class ErroTabelaLegal extends Error {
  constructor(
    public readonly tabela: string,
    public readonly problemas: string[],
  ) {
    super(`Tabela legal "${tabela}" inválida:\n- ${problemas.join('\n- ')}`);
    this.name = 'ErroTabelaLegal';
  }
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/**
 * Confere a estrutura comum de uma tabela legal e devolve a tabela tipada.
 * Lança `ErroTabelaLegal` listando todos os problemas encontrados.
 */
export function validarTabelaLegal<V extends VigenciaBase>(dados: unknown, nomeEsperado?: string): TabelaLegal<V> {
  const problemas: string[] = [];
  const nome = ehObjeto(dados) && typeof dados.tabela === 'string' ? dados.tabela : (nomeEsperado ?? '(sem nome)');

  if (!ehObjeto(dados)) {
    throw new ErroTabelaLegal(nome, ['o conteúdo não é um objeto JSON']);
  }
  if (typeof dados.tabela !== 'string' || dados.tabela.length === 0) {
    problemas.push('campo "tabela" ausente');
  } else if (nomeEsperado && dados.tabela !== nomeEsperado) {
    problemas.push(`campo "tabela" deveria ser "${nomeEsperado}", mas é "${dados.tabela}"`);
  }
  if (dados.status !== 'A VALIDAR' && dados.status !== 'VALIDADO') {
    problemas.push('campo "status" deve ser "A VALIDAR" ou "VALIDADO"');
  }
  if (!Array.isArray(dados.vigencias) || dados.vigencias.length === 0) {
    problemas.push('campo "vigencias" deve ser uma lista com ao menos uma vigência');
    throw new ErroTabelaLegal(nome, problemas);
  }

  const vigencias = dados.vigencias as unknown[];
  vigencias.forEach((v, i) => {
    const rotulo = `vigência #${i + 1}`;
    if (!ehObjeto(v)) {
      problemas.push(`${rotulo}: não é um objeto`);
      return;
    }
    if (typeof v.inicio !== 'string' || !ehDataValida(v.inicio)) {
      problemas.push(`${rotulo}: "inicio" deve ser uma data AAAA-MM-DD`);
    }
    if (v.fim !== null && (typeof v.fim !== 'string' || !ehDataValida(v.fim))) {
      problemas.push(`${rotulo}: "fim" deve ser uma data AAAA-MM-DD ou null`);
    }
    const fonteOk =
      (typeof v.fonte === 'string' && v.fonte.length > 0) ||
      (Array.isArray(v.fonte) && v.fonte.length > 0 && v.fonte.every((f) => typeof f === 'string' && f.length > 0));
    if (!fonteOk) problemas.push(`${rotulo}: "fonte" é obrigatória`);
    if (
      typeof v.inicio === 'string' &&
      typeof v.fim === 'string' &&
      ehDataValida(v.inicio) &&
      ehDataValida(v.fim) &&
      compararDatas(v.fim, v.inicio) < 0
    ) {
      problemas.push(`${rotulo}: "fim" é anterior a "inicio"`);
    }
  });

  if (problemas.length === 0) {
    const ordenadas = [...(vigencias as VigenciaBase[])].sort((a, b) => compararDatas(a.inicio, b.inicio));
    for (let i = 1; i < ordenadas.length; i++) {
      const anterior = ordenadas[i - 1]!;
      const atual = ordenadas[i]!;
      if (anterior.fim === null || compararDatas(atual.inicio, anterior.fim) <= 0) {
        problemas.push(`vigências sobrepostas: a iniciada em ${anterior.inicio} e a iniciada em ${atual.inicio}`);
      }
    }
  }

  if (problemas.length > 0) throw new ErroTabelaLegal(nome, problemas);
  return dados as unknown as TabelaLegal<V>;
}

export interface ResultadoVigencia<V> {
  vigencia: V;
  /** Verdadeiro quando a data passou do fim da última vigência cadastrada. */
  desatualizada: boolean;
}

/**
 * Escolhe a vigência que cobre a data. Se a data for posterior à última
 * vigência, devolve a última e marca `desatualizada` (o jogo avisa o jogador
 * em vez de inventar valores). Datas anteriores à primeira vigência são erro.
 */
export function vigenciaEm<V extends VigenciaBase>(tabela: TabelaLegal<V>, data: DataISO): ResultadoVigencia<V> {
  const ordenadas = [...tabela.vigencias].sort((a, b) => compararDatas(a.inicio, b.inicio));
  for (const v of ordenadas) {
    const comecou = compararDatas(data, v.inicio) >= 0;
    const naoTerminou = v.fim === null || compararDatas(data, v.fim) <= 0;
    if (comecou && naoTerminou) return { vigencia: v, desatualizada: false };
  }
  const ultima = ordenadas[ordenadas.length - 1]!;
  if (ultima.fim !== null && compararDatas(data, ultima.fim) > 0) {
    return { vigencia: ultima, desatualizada: true };
  }
  throw new RangeError(`Tabela "${tabela.tabela}" não tem vigência para ${data}`);
}
