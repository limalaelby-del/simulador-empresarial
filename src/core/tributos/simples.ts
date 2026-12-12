/**
 * Simples Nacional: apuração mensal do DAS para a atividade de software
 * (Anexo III ou V conforme o Fator R). Tabelas em data/legislacao/simples_nacional.json.
 */

import { decimalParaFracao, dividirArredondando, reaisParaCentavos, type Centavos } from '../dinheiro/dinheiro';
import type { VigenciaBase } from '../legislacao/tabelas';
import type { RegraRecolhimento } from './proLabore';

export interface FaixaSimples {
  rbt12_ate: string;
  aliquota_nominal: string;
  parcela_a_deduzir: string;
}

export type AnexoSimples = 'III' | 'V';

export interface VigenciaSimples extends VigenciaBase {
  fator_r: { limite: string };
  anexos: Record<AnexoSimples, FaixaSimples[]>;
  vencimento_das: RegraRecolhimento;
}

/** Receita bruta (notas emitidas) e folha (salários, pró-labore e encargos) de um mês. */
export interface MesTributario {
  competencia: string;
  receita: Centavos;
  folha: Centavos;
}

export interface ApuracaoSimples {
  competencia: string;
  receita: Centavos;
  /** Receita bruta dos 12 meses anteriores (proporcionalizada no início de atividade). */
  rbt12: Centavos;
  /** Fator R em fração (folha / receita) usado no enquadramento. */
  fatorR: number;
  anexo: AnexoSimples;
  faixa: number;
  aliquotaNominal: string;
  /** Alíquota efetiva em fração (ex.: 0.0808 = 8,08%), para exibição. */
  aliquotaEfetiva: number;
  das: Centavos;
  /** Como o RBT12 foi obtido, para a interface. */
  metodo: 'proprio_mes' | 'media_dos_meses_anteriores' | 'ultimos_12_meses';
}

/**
 * Apura o DAS da competência `atual`.
 * `anteriores`: meses de atividade anteriores, em ordem, desde a abertura.
 *
 * RBT12 (LC 123/2006, art. 18, §§ 1º e 2º):
 * - 12 meses ou mais de atividade: soma das receitas dos 12 meses anteriores;
 * - menos de 12 meses: média dos meses anteriores × 12;
 * - no 1º mês (ou sem receita anterior, A VALIDAR): receita do próprio mês × 12.
 * O Fator R usa os mesmos meses: folha / receita (A VALIDAR no início de atividade).
 */
export function apurarSimples(atual: MesTributario, anteriores: MesTributario[], simples: VigenciaSimples): ApuracaoSimples {
  const meses = anteriores.slice(-12);
  const receitaAnterior = meses.reduce((s, m) => s + m.receita, 0);
  const folhaAnterior = meses.reduce((s, m) => s + m.folha, 0);

  let rbt12: Centavos;
  let receitaBase: Centavos;
  let folhaBase: Centavos;
  let metodo: ApuracaoSimples['metodo'];
  if (meses.length === 0 || receitaAnterior === 0) {
    rbt12 = atual.receita * 12;
    receitaBase = atual.receita;
    folhaBase = atual.folha;
    metodo = 'proprio_mes';
  } else if (meses.length < 12) {
    rbt12 = Number(dividirArredondando(BigInt(receitaAnterior) * 12n, BigInt(meses.length)));
    receitaBase = receitaAnterior;
    folhaBase = folhaAnterior;
    metodo = 'media_dos_meses_anteriores';
  } else {
    rbt12 = receitaAnterior;
    receitaBase = receitaAnterior;
    folhaBase = folhaAnterior;
    metodo = 'ultimos_12_meses';
  }

  // Fator R ≥ limite? Comparação exata: folha × 100 ≥ limite × receita.
  const limite = decimalParaFracao(simples.fator_r.limite);
  const atingeFatorR =
    receitaBase > 0 && BigInt(folhaBase) * 100n * limite.den >= limite.num * BigInt(receitaBase);
  const anexo: AnexoSimples = atingeFatorR ? 'III' : 'V';
  const fatorR = receitaBase > 0 ? folhaBase / receitaBase : 0;

  const faixas = simples.anexos[anexo];
  const indice = faixas.findIndex((f) => rbt12 <= reaisParaCentavos(f.rbt12_ate));
  if (indice < 0) throw new RangeError('Receita acima do limite do Simples Nacional (não tratado na V1)');
  const faixa = faixas[indice]!;

  let das = 0;
  let aliquotaEfetiva = 0;
  if (atual.receita > 0 && rbt12 > 0) {
    // DAS = receita × (RBT12 × nominal − parcela a deduzir) / RBT12, arredondado ao centavo.
    const nominal = decimalParaFracao(faixa.aliquota_nominal);
    const deduzir = BigInt(reaisParaCentavos(faixa.parcela_a_deduzir));
    const numeradorAliquota = BigInt(rbt12) * nominal.num - deduzir * 100n * nominal.den; // ÷ (rbt12 × 100 × den)
    const denominadorAliquota = BigInt(rbt12) * 100n * nominal.den;
    das = Number(dividirArredondando(BigInt(atual.receita) * numeradorAliquota, denominadorAliquota));
    aliquotaEfetiva = Number(numeradorAliquota) / Number(denominadorAliquota);
  }

  return {
    competencia: atual.competencia,
    receita: atual.receita,
    rbt12,
    fatorR,
    anexo,
    faixa: indice + 1,
    aliquotaNominal: faixa.aliquota_nominal,
    aliquotaEfetiva,
    das,
    metodo,
  };
}
