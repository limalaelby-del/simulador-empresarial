/**
 * Tipos da empresa do jogador e dos dados de economia que o núcleo recebe
 * já carregados (data/economia/, data/segmentos/ e data/legislacao/).
 */

import type { Centavos } from '../dinheiro/dinheiro';
import type { DataISO } from '../datas/data';
import type { TabelaLegal, VigenciaBase } from '../legislacao/tabelas';
import type { RegraDiaNaoUtil } from '../tempo/calendario';
import type { VigenciaJornada } from '../trabalho/escala';
import type { VigenciaInss, VigenciaIrrf, VigenciaSalarioMinimo } from '../tributos/proLabore';
import type { ApuracaoSimples, VigenciaSimples } from '../tributos/simples';
import type { ConfigComercial, EstadoComercial, EventoComercial } from '../clientes/tipos';
import type { ConfigRecrutamento, EstadoRh, EventoRh } from '../rh/tipos';
import type { VigenciaClt, VigenciaFgts } from '../tributos/folha';

// ---- dados de economia (equilíbrio do jogo) ------------------------------

export interface Cidade {
  id: string;
  nome: string;
  uf: string;
  aluguel_m2: string;
  condominio_iptu_m2: string;
  /** Passagem de ônibus ou metrô (base do vale-transporte: 2 por dia de expediente). */
  tarifa_transporte: string;
}

export interface DespesaFixa {
  id: string;
  descricao: string;
  categoria: CategoriaLancamento;
  calculo: 'fixo' | 'por_m2_da_cidade';
  valor?: string;
  campo_cidade?: 'aluguel_m2' | 'condominio_iptu_m2';
  dia_vencimento: number;
}

export interface OpcaoCapital {
  id: string;
  rotulo: string;
  valor: string;
  descricao: string;
}

export type TipoObjetivo = 'meses_no_azul' | 'funcionarios' | 'faturamento_acumulado';

export interface Objetivo {
  id: string;
  titulo: string;
  descricao: string;
  tipo: TipoObjetivo;
  /** Número (meses, pessoas) ou valor em reais como texto decimal. */
  meta: number | string;
}

export interface Segmento {
  segmento: string;
  nome: string;
  descricao: string;
  disponivel: boolean;
  cnae: { codigo: string; descricao: string };
  mei: { permitido: boolean; motivo: string };
  outros_segmentos_planejados: string[];
}

export interface Economia {
  cidades: Cidade[];
  despesas: DespesaFixa[];
  inicial: {
    sala: { descricao: string; area_m2: number; estacoes_de_trabalho: number };
    custos_de_abertura: { descricao: string; valor: string };
    capitais: OpcaoCapital[];
    objetivos: Objetivo[];
    logotipos: { simbolos: string[]; cores: { id: string; hex: string }[] };
  };
  segmentos: Segmento[];
  comercial: ConfigComercial;
  recrutamento: ConfigRecrutamento;
}

// ---- tabelas legais usadas pela empresa ---------------------------------

export interface TipoDeEmpresa {
  codigo: string;
  sigla: string;
  nome: string;
  responsabilidade: 'limitada' | 'ilimitada';
  resumo: string;
  fonte: string;
}

export interface VigenciaNaturezas extends VigenciaBase {
  tipos: TipoDeEmpresa[];
}

export interface LegislacaoEmpresa {
  inss: TabelaLegal<VigenciaInss>;
  irrf: TabelaLegal<VigenciaIrrf>;
  salarioMinimo: TabelaLegal<VigenciaSalarioMinimo>;
  naturezas: TabelaLegal<VigenciaNaturezas>;
  simples: TabelaLegal<VigenciaSimples>;
  fgts: TabelaLegal<VigenciaFgts>;
  clt: TabelaLegal<VigenciaClt>;
  jornada: TabelaLegal<VigenciaJornada>;
}

/** Consultas de calendário que o financeiro usa (implementadas por `Calendario`). */
export interface CalendarioFinanceiro {
  ajustarVencimento(data: DataISO, regra: RegraDiaNaoUtil): DataISO;
  temExpedienteBancario(data: DataISO): boolean;
  ehDiaDeExpediente(data: DataISO): boolean;
  enesimoDiaUtil(ano: number, mes: number, n: number): DataISO;
  /** Segunda a sábado, fora dos feriados (o domingo e os feriados são o repouso remunerado). */
  ehDiaUtilTrabalhista(data: DataISO): boolean;
}

export interface ContextoEmpresa {
  calendario: CalendarioFinanceiro;
  legislacao: LegislacaoEmpresa;
  economia: Economia;
}

// ---- estado salvo --------------------------------------------------------

export type CategoriaLancamento =
  | 'capital'
  | 'abertura'
  | 'ocupacao'
  | 'servicos'
  | 'pro_labore'
  | 'salarios'
  | 'encargos'
  | 'recrutamento'
  | 'beneficios'
  | 'tributos'
  | 'receita';

export interface Logotipo {
  simbolo: string;
  cor: string;
}

/** O que o jogador escolhe na tela de criação. */
export interface DadosEmpresa {
  razaoSocial: string;
  nomeFantasia: string;
  segmento: string;
  naturezaJuridica: string;
  cidade: string;
  logotipo: Logotipo;
  capitalInicial: Centavos;
  objetivo: string;
  proLabore: Centavos;
}

export interface Lancamento {
  id: number;
  data: DataISO;
  descricao: string;
  /** Positivo = entrada; negativo = saída. */
  valor: Centavos;
  categoria: CategoriaLancamento;
  saldoApos: Centavos;
}

export interface ContaAPagar {
  /** Determinístico: "AAAA-MM:tipo". */
  id: string;
  descricao: string;
  categoria: CategoriaLancamento;
  /** Mês a que a conta se refere ("AAAA-MM"). */
  competencia: string;
  vencimento: DataISO;
  valor: Centavos;
  pagaEm: DataISO | null;
  /** Detalhes para a interface (ex.: INSS e IRRF que compõem o DARF). */
  detalhe?: string;
  /** Pró-labore: valor bruto (entra na folha do Fator R). */
  base?: Centavos;
}

export interface FechamentoMensal {
  competencia: string;
  saldoInicial: Centavos;
  entradas: Centavos;
  saidas: Centavos;
  saldoFinal: Centavos;
}

export interface EstadoEmpresa {
  dados: DadosEmpresa;
  dataAbertura: DataISO;
  saldo: Centavos;
  extrato: Lancamento[];
  contas: ContaAPagar[];
  fechamentos: FechamentoMensal[];
  /** Última competência cujas contas já foram geradas ("AAAA-MM"). */
  ultimaCompetenciaGerada: string;
  proximoLancamento: number;
  /** Clientes, propostas, projetos e notas fiscais. */
  comercial: EstadoComercial;
  /** Vagas, candidatos, funcionários e folhas mensais. */
  rh: EstadoRh;
  /** Apuração do Simples Nacional de cada mês fechado, em ordem. */
  fiscal: ApuracaoMensal[];
}

/** Apuração do Simples de um mês, com a folha usada no Fator R. */
export interface ApuracaoMensal extends ApuracaoSimples {
  folha: Centavos;
}

/** Algo que aconteceu na empresa e que a interface mostra como notificação. */
export type EventoEmpresa =
  | { tipo: 'pagamento'; data: DataISO; descricao: string; valor: Centavos }
  | { tipo: 'saldo_negativo'; data: DataISO; saldo: Centavos }
  | { tipo: 'mes_fechado'; data: DataISO; fechamento: FechamentoMensal }
  | EventoComercial
  | EventoRh;
