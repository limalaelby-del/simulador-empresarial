/**
 * Datas civis puras, sem fuso horário.
 *
 * O jogo representa datas como strings ISO "AAAA-MM-DD" e faz toda a aritmética
 * convertendo para "dias desde 1970-01-01". Não usamos `Date` no núcleo para
 * evitar erros de fuso horário e horário de verão.
 */

export type DataISO = string;

export interface DataCivil {
  ano: number;
  mes: number; // 1..12
  dia: number; // 1..31
}

export const DIAS_DA_SEMANA = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

export const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

const PADRAO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function ehAnoBissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

export function diasNoMes(ano: number, mes: number): number {
  const dias = [31, ehAnoBissexto(ano) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const valor = dias[mes - 1];
  if (valor === undefined) throw new RangeError(`Mês inválido: ${mes}`);
  return valor;
}

export function ehDataValida(texto: string): boolean {
  const m = PADRAO_ISO.exec(texto);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12) return false;
  return dia >= 1 && dia <= diasNoMes(ano, mes);
}

export function lerData(texto: DataISO): DataCivil {
  if (!ehDataValida(texto)) throw new RangeError(`Data inválida: "${texto}"`);
  const [ano, mes, dia] = texto.split('-').map(Number) as [number, number, number];
  return { ano, mes, dia };
}

function doisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatarISO({ ano, mes, dia }: DataCivil): DataISO {
  return `${String(ano).padStart(4, '0')}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
}

/** Dias desde 1970-01-01 (algoritmo "days from civil", calendário gregoriano). */
export function paraDias(data: DataISO): number {
  const { ano, mes, dia } = lerData(data);
  const a = mes <= 2 ? ano - 1 : ano;
  const era = Math.floor(a / 400);
  const anoDaEra = a - era * 400;
  const mesAjustado = mes > 2 ? mes - 3 : mes + 9;
  const diaDoAno = Math.floor((153 * mesAjustado + 2) / 5) + dia - 1;
  const diaDaEra = anoDaEra * 365 + Math.floor(anoDaEra / 4) - Math.floor(anoDaEra / 100) + diaDoAno;
  return era * 146097 + diaDaEra - 719468;
}

/** Inverso de `paraDias`. */
export function deDias(dias: number): DataISO {
  const z = dias + 719468;
  const era = Math.floor(z / 146097);
  const diaDaEra = z - era * 146097;
  const anoDaEra = Math.floor(
    (diaDaEra - Math.floor(diaDaEra / 1460) + Math.floor(diaDaEra / 36524) - Math.floor(diaDaEra / 146096)) / 365,
  );
  const diaDoAno = diaDaEra - (365 * anoDaEra + Math.floor(anoDaEra / 4) - Math.floor(anoDaEra / 100));
  const mp = Math.floor((5 * diaDoAno + 2) / 153);
  const dia = diaDoAno - Math.floor((153 * mp + 2) / 5) + 1;
  const mes = mp < 10 ? mp + 3 : mp - 9;
  const ano = anoDaEra + era * 400 + (mes <= 2 ? 1 : 0);
  return formatarISO({ ano, mes, dia });
}

export function somarDias(data: DataISO, quantidade: number): DataISO {
  return deDias(paraDias(data) + quantidade);
}

/** Soma meses mantendo o dia; se o mês não tem esse dia, usa o último (31/01 + 1 mês = 28/02). */
export function somarMeses(data: DataISO, meses: number): DataISO {
  const { ano, mes, dia } = lerData(data);
  const total = ano * 12 + (mes - 1) + meses;
  const a = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return formatarISO({ ano: a, mes: m, dia: Math.min(dia, diasNoMes(a, m)) });
}

export function diferencaEmDias(de: DataISO, ate: DataISO): number {
  return paraDias(ate) - paraDias(de);
}

/** 0 = domingo … 6 = sábado. */
export function diaDaSemana(data: DataISO): number {
  return (((paraDias(data) + 4) % 7) + 7) % 7;
}

export function ehFimDeSemana(data: DataISO): boolean {
  const d = diaDaSemana(data);
  return d === 0 || d === 6;
}

/** Ex.: "segunda-feira, 5 de janeiro de 2026". */
export function formatarPorExtenso(data: DataISO): string {
  const { ano, mes, dia } = lerData(data);
  return `${DIAS_DA_SEMANA[diaDaSemana(data)]}, ${dia} de ${MESES[mes - 1]} de ${ano}`;
}

/** Ex.: "05/01/2026". */
export function formatarCurta(data: DataISO): string {
  const { ano, mes, dia } = lerData(data);
  return `${doisDigitos(dia)}/${doisDigitos(mes)}/${ano}`;
}

export function compararDatas(a: DataISO, b: DataISO): number {
  return paraDias(a) - paraDias(b);
}
