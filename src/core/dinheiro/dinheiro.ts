/**
 * Dinheiro em centavos inteiros (D-004). Nenhum cálculo usa ponto flutuante:
 * valores e alíquotas chegam como strings decimais exatas ("1621.00", "7.5")
 * e as contas são feitas com BigInt, com arredondamento explícito.
 */

/** Valor monetário em centavos (inteiro, pode ser negativo). */
export type Centavos = number;

const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

/** Fração exata: numerador / denominador (denominador > 0). */
export interface Fracao {
  num: bigint;
  den: bigint;
}

/** Converte uma string decimal ("7.5", "0.133145", "-3") em fração exata. */
export function decimalParaFracao(texto: string): Fracao {
  const m = DECIMAL.exec(texto.trim());
  if (!m) throw new RangeError(`Número decimal inválido: "${texto}"`);
  const casas = m[3] ?? '';
  const num = BigInt(`${m[2]}${casas}`) * (m[1] ? -1n : 1n);
  const den = 10n ** BigInt(casas.length);
  return { num, den };
}

/** Converte reais em texto decimal ("1621.00") para centavos. Recusa frações de centavo. */
export function reaisParaCentavos(texto: string): Centavos {
  const { num, den } = decimalParaFracao(texto);
  const centavos = num * 100n;
  if (centavos % den !== 0n) throw new RangeError(`Valor com fração de centavo: "${texto}"`);
  return Number(centavos / den);
}

/**
 * Divide com arredondamento "meio para cima" (0,5 centavo vira 1 centavo),
 * simétrico para negativos. É a regra usual em folha e tributos.
 */
export function dividirArredondando(num: bigint, den: bigint): bigint {
  if (den <= 0n) throw new RangeError('Divisor deve ser positivo');
  const negativo = num < 0n;
  const absoluto = negativo ? -num : num;
  const quociente = (absoluto * 2n + den) / (den * 2n);
  return negativo ? -quociente : quociente;
}

/** Aplica um percentual em texto ("11", "7.5") a um valor em centavos, arredondando ao centavo. */
export function aplicarPercentual(valor: Centavos, percentual: string): Centavos {
  const { num, den } = decimalParaFracao(percentual);
  return Number(dividirArredondando(BigInt(valor) * num, den * 100n));
}

/** Multiplica centavos por um coeficiente decimal em texto ("0.133145"), arredondando ao centavo. */
export function multiplicarPorDecimal(valor: Centavos, coeficiente: string): Centavos {
  const { num, den } = decimalParaFracao(coeficiente);
  return Number(dividirArredondando(BigInt(valor) * num, den));
}

/** Formata centavos em reais no padrão brasileiro: 162100 → "R$ 1.621,00". */
export function formatarReais(valor: Centavos): string {
  if (!Number.isInteger(valor)) throw new RangeError(`Centavos devem ser inteiros: ${valor}`);
  const negativo = valor < 0;
  const absoluto = Math.abs(valor);
  const reais = Math.floor(absoluto / 100).toString();
  const centavos = (absoluto % 100).toString().padStart(2, '0');
  const comMilhar = reais.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}R$ ${comMilhar},${centavos}`;
}

/**
 * Lê um valor digitado pelo jogador ("1.621,50", "1621,5", "R$ 2.000") e
 * devolve centavos, ou null se o texto não for um valor válido.
 */
export function lerReaisDigitados(texto: string): Centavos | null {
  const limpo = texto.replace(/R\$\s?/i, '').trim();
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, fracao = ''] = limpo.replace(/\./g, '').split(',') as [string, string?];
  return Number(inteiro) * 100 + Number(fracao.padEnd(2, '0'));
}
