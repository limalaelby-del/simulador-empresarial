/**
 * Calendário do jogo: feriados nacionais (lidos da tabela legal) e dias de
 * expediente do escritório.
 *
 * Atenção: "dia de expediente" (segunda a sexta, sem feriado) é o que o jogo usa
 * para o ritmo do escritório. NÃO é o mesmo que "dia útil" para prazos
 * trabalhistas (ex.: o 5º dia útil do pagamento de salário conta o sábado).
 * Os prazos legais terão funções próprias na Fase 5.
 */

import { formatarISO, diaDaSemana, ehFimDeSemana, somarDias, type DataISO } from '../datas/data';
import { vigenciaEm, type TabelaLegal, type VigenciaBase } from '../legislacao/tabelas';

export interface FeriadoFixo {
  dia: number;
  mes: number;
  nome: string;
}

export interface DataMovel {
  deslocamento_dias: number;
  nome: string;
  tipo: string;
  /** Falso quando os bancos não abrem nessa data (ex.: Carnaval). */
  expediente_bancario: boolean;
}

export interface VigenciaFeriados extends VigenciaBase {
  feriados_fixos: FeriadoFixo[];
  datas_moveis_relativas_a_pascoa: DataMovel[];
}

export type TabelaFeriados = TabelaLegal<VigenciaFeriados>;

export interface RegrasExpediente {
  /** Tipos de data móvel em que o escritório do jogo NÃO abre. */
  tiposMoveisSemExpediente: readonly string[];
}

export interface DataEspecial {
  data: DataISO;
  nome: string;
  /** "feriado" para os fixos; para os móveis, o tipo da tabela. */
  tipo: string;
  semExpediente: boolean;
  /** Feriado para fins legais (contagem de dia útil trabalhista). */
  feriadoLegal: boolean;
  semExpedienteBancario: boolean;
}

/** O que fazer quando um vencimento cai em dia sem expediente bancário. */
export type RegraDiaNaoUtil = 'antecipa' | 'prorroga';

/** Domingo de Páscoa (algoritmo gregoriano anônimo de Meeus/Jones/Butcher). */
export function domingoDePascoa(ano: number): DataISO {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return formatarISO({ ano, mes, dia });
}

/** Feriados fixos e datas móveis do ano, em ordem cronológica. */
export function datasEspeciaisDoAno(ano: number, tabela: TabelaFeriados, regras: RegrasExpediente): DataEspecial[] {
  const referencia = formatarISO({ ano, mes: 1, dia: 1 });
  const { vigencia } = vigenciaEm(tabela, referencia);
  const pascoa = domingoDePascoa(ano);

  const fixos: DataEspecial[] = vigencia.feriados_fixos.map((f) => ({
    data: formatarISO({ ano, mes: f.mes, dia: f.dia }),
    nome: f.nome,
    tipo: 'feriado',
    semExpediente: true,
    feriadoLegal: true,
    semExpedienteBancario: true,
  }));
  const moveis: DataEspecial[] = vigencia.datas_moveis_relativas_a_pascoa.map((m) => ({
    data: somarDias(pascoa, m.deslocamento_dias),
    nome: m.nome,
    tipo: m.tipo,
    semExpediente: regras.tiposMoveisSemExpediente.includes(m.tipo),
    // Ponto facultativo não é feriado; feriado religioso municipal é tratado como feriado (D-016).
    feriadoLegal: m.tipo !== 'ponto_facultativo',
    semExpedienteBancario: !m.expediente_bancario,
  }));
  return [...fixos, ...moveis].sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : 0));
}

/**
 * Calendário com cache por ano. Recebe a tabela e as regras uma vez e
 * responde rapidamente às consultas diárias do relógio.
 */
export class Calendario {
  private readonly cache = new Map<number, Map<DataISO, DataEspecial>>();

  constructor(
    private readonly tabela: TabelaFeriados,
    private readonly regras: RegrasExpediente,
  ) {}

  private doAno(ano: number): Map<DataISO, DataEspecial> {
    let mapa = this.cache.get(ano);
    if (!mapa) {
      mapa = new Map(datasEspeciaisDoAno(ano, this.tabela, this.regras).map((d) => [d.data, d]));
      this.cache.set(ano, mapa);
    }
    return mapa;
  }

  dataEspecial(data: DataISO): DataEspecial | undefined {
    return this.doAno(Number(data.slice(0, 4))).get(data);
  }

  ehDiaDeExpediente(data: DataISO): boolean {
    if (ehFimDeSemana(data)) return false;
    const especial = this.dataEspecial(data);
    return !(especial?.semExpediente ?? false);
  }

  /** Dia com expediente bancário: segunda a sexta, fora de feriados e de datas sem banco (ex.: Carnaval). */
  temExpedienteBancario(data: DataISO): boolean {
    if (ehFimDeSemana(data)) return false;
    return !(this.dataEspecial(data)?.semExpedienteBancario ?? false);
  }

  /**
   * Dia útil para prazos trabalhistas (ex.: salário até o 5º dia útil): de
   * segunda a sábado, fora dos feriados. O sábado conta (IN SIT/MTb nº 1/1989).
   */
  ehDiaUtilTrabalhista(data: DataISO): boolean {
    if (diaDaSemana(data) === 0) return false;
    return !(this.dataEspecial(data)?.feriadoLegal ?? false);
  }

  /** Move um vencimento que cai em dia sem banco para o dia bancário anterior ou seguinte. */
  ajustarVencimento(data: DataISO, regra: RegraDiaNaoUtil): DataISO {
    const passo = regra === 'antecipa' ? -1 : 1;
    let atual = data;
    for (let i = 0; i < 31 && !this.temExpedienteBancario(atual); i++) atual = somarDias(atual, passo);
    return atual;
  }

  /** O n-ésimo dia útil trabalhista do mês (1 = primeiro). */
  enesimoDiaUtil(ano: number, mes: number, n: number): DataISO {
    if (!Number.isInteger(n) || n < 1) throw new RangeError('n deve ser um inteiro positivo');
    let atual = formatarISO({ ano, mes, dia: 1 });
    let contados = 0;
    for (;;) {
      if (this.ehDiaUtilTrabalhista(atual)) contados += 1;
      if (contados === n) return atual;
      atual = somarDias(atual, 1);
      if (Number(atual.slice(5, 7)) !== mes) throw new RangeError(`O mês ${mes}/${ano} não tem ${n} dias úteis`);
    }
  }

  /** Descrição curta do tipo de dia, para a interface. */
  descreverDia(data: DataISO): { rotulo: string; expediente: boolean } {
    const especial = this.dataEspecial(data);
    if (especial?.semExpediente) return { rotulo: especial.nome, expediente: false };
    if (ehFimDeSemana(data)) return { rotulo: diaDaSemana(data) === 6 ? 'Sábado' : 'Domingo', expediente: false };
    if (especial) return { rotulo: `${especial.nome} (ponto facultativo)`, expediente: true };
    return { rotulo: 'Dia de expediente', expediente: true };
  }
}
