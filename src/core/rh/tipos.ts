/**
 * Tipos de recursos humanos: vagas, candidatos, entrevistas, funcionários e
 * folha mensal. A configuração vem de data/economia/recrutamento.json.
 */

import type { Centavos } from '../dinheiro/dinheiro';
import type { DataISO } from '../datas/data';
import type { ReciboFerias } from '../tributos/ferias';
import type { CalculoRescisao, ModalidadeDesligamento } from '../tributos/rescisao';

// ---- configuração --------------------------------------------------------

export interface NivelCargo {
  id: string;
  nome: string;
  experiencia_anos: [number, number];
  empregos_anteriores: [number, number];
  salario_mercado: string;
  producao_minutos_por_dia: number;
  tecnica_base: number;
  competencias: [number, number];
}

export type AtributoAvaliado = 'tecnica' | 'comportamento' | 'interesse' | 'flexibilidade';
export type Faixa = 'fraco' | 'medio' | 'bom';

export interface PerguntaEntrevista {
  id: string;
  texto: string;
  atributo: AtributoAvaliado;
  respostas: Record<Faixa, string[]>;
}

export interface ConfigRecrutamento {
  cargo: string;
  custo_publicacao: string;
  vaga: {
    validade_dias: number;
    maximo_candidatos: number;
    quantidade_maxima: number;
    chance_por_dia: string;
    tolerancia_pretensao: string;
  };
  candidato: {
    disponivel_dias: [number, number];
    idade_inicio_carreira: [number, number];
    nivel_vizinho: { abaixo: number; acima: number };
    ruido_tecnica: number;
    pretensao_por_tecnica: [string, string];
    pretensao_minima: [string, string];
    interesse_baixo: number;
    contraproposta_faixa: string;
    arredondar_salario_para: string;
  };
  trabalho: {
    fator_tecnica: [string, string];
    fator_comportamento: [string, string];
    adaptacao_dias: number;
    adaptacao_fator: string;
    /** Produção durante o aviso-prévio trabalhado (jornada reduzida em 2 h por dia). */
    aviso_trabalhado_fator: string;
  };
  niveis: NivelCargo[];
  pessoal: ConfigPessoal;
  nomes: { primeiros: string[]; sobrenomes: string[] };
  formacoes: { nome: string; anos: number }[];
  empresas_anteriores: string[];
  competencias_tecnicas: string[];
  competencias_comportamentais: string[];
  perguntas: PerguntaEntrevista[];
  entrevista: { perguntas_por_entrevista: number; faixas: { fraco_ate: number; medio_ate: number }; ruido_avaliacao: number };
}

/** Equilíbrio do dia a dia da equipe (faltas, horas extras, propostas de fora, acordos). */
export interface ConfigPessoal {
  experiencia: { dias: number; prorrogacao_dias: number };
  ocorrencias: {
    /** Chance por dia de expediente, do comportamento 0 ao 100. */
    chance_falta: [string, string];
    chance_atraso: [string, string];
    atraso_minutos: [number, number];
    chance_atestado: string;
    atestado_dias: [number, number];
  };
  /** Fator sobre as chances de falta e atraso depois de cada medida disciplinar. */
  efeito_medida: { advertencia: string; suspensao: string };
  horas_extras: { opcoes_minutos: number[]; rendimento: string };
  suspensao_opcoes_dias: number[];
  proposta_externa: {
    chance_por_dia: string;
    valor_de_mercado: [string, string];
    aumento_oferecido: [string, string];
    prazo_resposta_dias: number;
    carencia_dias: number;
  };
  acordo: { chance_aceite: string; chance_aceite_com_proposta: string; carencia_dias: number };
}

// ---- estado salvo --------------------------------------------------------

export interface Vaga {
  id: number;
  nivel: string;
  salario: Centavos;
  quantidade: number;
  contratados: number;
  publicadaEm: DataISO;
  encerraEm: DataISO;
  /** aberta → preenchida (todas as vagas ocupadas), expirada (prazo acabou) ou cancelada pelo jogador. */
  situacao: 'aberta' | 'preenchida' | 'expirada' | 'cancelada';
}

export interface EmpregoAnterior {
  empresa: string;
  cargo: string;
  /** Duração em meses. */
  meses: number;
}

export interface RespostaEntrevista {
  pergunta: string;
  resposta: string;
  /** Como a resposta soou (o que o jogador percebeu). */
  impressao: Faixa;
}

export type SituacaoCandidato =
  | 'inscrito'
  | 'entrevistado'
  | 'contraproposta'
  | 'contratado'
  | 'recusou'
  | 'dispensado'
  | 'desistiu';

export interface Candidato {
  id: number;
  vagaId: number;
  nome: string;
  idade: number;
  nivel: string;
  anosExperiencia: number;
  formacao: string;
  historico: EmpregoAnterior[];
  competencias: string[];
  comportamentais: string[];
  pretensao: Centavos;
  chegouEm: DataISO;
  disponivelAte: DataISO;
  situacao: SituacaoCandidato;
  entrevistas: number;
  respostas: RespostaEntrevista[];
  /** Valor pedido de volta numa contraproposta. */
  contraproposta: Centavos | null;
  /** Semente da aparência em pixel art (o mundo decide o visual). */
  visual: number;
  // Atributos escondidos (0 a 100): o currículo e a entrevista só dão pistas.
  tecnica: number;
  comportamento: number;
  interesse: number;
  /** Menor salário que aceita (escondido). */
  pretensaoMinima: Centavos;
}

export interface Funcionario {
  id: number;
  nome: string;
  nivel: string;
  cargo: string;
  salario: Centavos;
  admissao: DataISO;
  /** Índice da estação de trabalho no escritório. */
  estacao: number;
  visual: number;
  tecnica: number;
  comportamento: number;
  /** Dias de expediente já trabalhados (para a adaptação). */
  diasTrabalhados: number;
  /** Presente enquanto cumpre aviso-prévio trabalhado. */
  aviso?: AvisoTrabalhado;
  /** Contrato de experiência em curso; null = prazo indeterminado. */
  experiencia: ContratoExperiencia | null;
  /** Férias programadas (pagas ou não) e já gozadas. */
  ferias: FeriasProgramadas[];
  /** Faltas, atrasos, atestados e medidas disciplinares. */
  ocorrencias: Ocorrencia[];
  /** Minutos de hora extra feitos no mês em curso (pagos na folha do mês). */
  minutosExtras: number;
  /** Proposta de outra empresa esperando a resposta do jogador. */
  propostaExterna: PropostaExterna | null;
  /** Até quando não recebe outra proposta de fora (depois de uma). */
  semPropostaAte: DataISO | null;
  /** Até quando não aceita conversar sobre acordo (recusou um). */
  semAcordoAte: DataISO | null;
}

export interface AvisoTrabalhado {
  comunicadoEm: DataISO;
  /** Último dia de trabalho: no dia seguinte, a rescisão é feita. */
  ultimoDia: DataISO;
  /** Dias proporcionais (Lei 12.506) além dos trabalhados, pagos na rescisão. */
  diasIndenizados: number;
  /** Quem pediu: a empresa (jornada reduzida) ou o funcionário (aviso cumprido sem redução). */
  modalidade: 'sem_justa_causa' | 'pedido_de_demissao';
}

export interface ContratoExperiencia {
  /** Último dia do prazo atual. */
  termino: DataISO;
  /** Último dia se for prorrogado (null: já prorrogado uma vez). */
  prorrogacao: DataISO | null;
  /** O jogador decidiu não continuar: o contrato acaba no término. */
  encerrarNoTermino: boolean;
}

export interface FeriasProgramadas {
  id: number;
  /** Período aquisitivo (0 = primeiro ano do contrato). */
  periodo: number;
  inicio: DataISO;
  /** Dias de descanso. */
  dias: number;
  /** Dias vendidos (abono pecuniário). */
  abono: number;
  diasEmDobro: number;
  /** Data do pagamento (2 dias antes do início, antecipada se não houver banco). */
  pagamento: DataISO;
  recibo: ReciboFerias;
}

export type TipoOcorrencia = 'falta' | 'atraso' | 'atestado' | 'advertencia' | 'suspensao';
export type MedidaDisciplinar = 'advertencia' | 'suspensao' | 'relevada';

export interface Ocorrencia {
  id: number;
  tipo: TipoOcorrencia;
  /** Dia da falta ou atraso; primeiro dia do atestado ou da suspensão. */
  data: DataISO;
  /** Atestado e suspensão: dias corridos. */
  dias?: number;
  /** Atraso: minutos. */
  minutos?: number;
  /** Falta e atraso: o que o jogador decidiu (ausente = ainda não decidiu). */
  medida?: MedidaDisciplinar;
  /** Advertência e suspensão: a falta ou o atraso que motivou. */
  motivo?: number;
}

export interface PropostaExterna {
  recebidaEm: DataISO;
  empresa: string;
  salario: Centavos;
  /** Sem resposta até esse dia, o funcionário pede demissão. */
  respostaAte: DataISO;
}

export type TipoAviso = 'indenizado' | 'trabalhado';

/** Registro de um desligamento já concluído (o termo de rescisão). */
export interface Desligamento {
  funcionario: Funcionario;
  modalidade: ModalidadeDesligamento;
  aviso: TipoAviso | null;
  comunicadoEm: DataISO;
  calculo: CalculoRescisao;
}

/** Uma linha da folha do mês. */
export interface ItemFolha {
  funcionarioId: number;
  nome: string;
  dias: number;
  bruto: Centavos;
  inss: Centavos;
  irrf: Centavos;
  liquido: Centavos;
  fgts: Centavos;
  // Detalhes da etapa 5 (ausentes nas folhas antigas).
  /** Salário pelos dias do mês fora das férias. */
  salarioBase?: Centavos;
  minutosExtras?: number;
  horasExtras?: Centavos;
  /** Reflexo das horas extras no repouso semanal remunerado. */
  dsr?: Centavos;
  /** Faltas, repousos perdidos, atrasos e suspensão. */
  descontos?: Centavos;
  /** Desconto do vale-transporte (até 6% do salário-base). */
  valeTransporte?: Centavos;
  /** Base de INSS das férias pagas no mês: o INSS da folha soma as duas e desconta o já retido no recibo. */
  baseInssFerias?: Centavos;
}

export interface FolhaMensal {
  competencia: string;
  itens: ItemFolha[];
}

export interface EstadoRh {
  vagas: Vaga[];
  candidatos: Candidato[];
  funcionarios: Funcionario[];
  folhas: FolhaMensal[];
  desligamentos: Desligamento[];
  proximoId: number;
  /** Minutos de hora extra por dia de expediente pedidos à equipe (0 = nenhuma). */
  horasExtrasPorDia: number;
  /** Parcelas do 13º do ano (a conta mostra se foi paga). */
  decimos: ParcelaDecimo[];
  /** Vale-transporte comprado para cada mês. */
  valesTransporte: CompraValeTransporte[];
}

export interface ItemDecimo {
  funcionarioId: number;
  nome: string;
  avos: number;
  /** Valor da parcela (na 2ª: o 13º inteiro menos a 1ª). */
  bruto: Centavos;
  inss: Centavos;
  irrf: Centavos;
  liquido: Centavos;
  fgts: Centavos;
}

export interface ParcelaDecimo {
  ano: number;
  parcela: 1 | 2;
  itens: ItemDecimo[];
}

export interface CompraValeTransporte {
  competencia: string;
  itens: { funcionarioId: number; valor: Centavos }[];
}

export type EventoRh =
  | { tipo: 'candidatura'; data: DataISO; candidato: Candidato; vaga: Vaga }
  | { tipo: 'vaga_expirada'; data: DataISO; vaga: Vaga }
  | { tipo: 'candidato_desistiu'; data: DataISO; candidato: Candidato }
  | { tipo: 'desligamento'; data: DataISO; desligamento: Desligamento }
  | { tipo: 'ocorrencia'; data: DataISO; funcionario: Funcionario; ocorrencia: Ocorrencia }
  | { tipo: 'experiencia'; data: DataISO; funcionario: Funcionario; resultado: 'prorrogada' | 'efetivado' }
  | { tipo: 'proposta_externa'; data: DataISO; funcionario: Funcionario; proposta: PropostaExterna }
  | { tipo: 'pedido_de_demissao'; data: DataISO; funcionario: Funcionario; ultimoDia: DataISO }
  | { tipo: 'ferias'; data: DataISO; funcionario: Funcionario; ferias: FeriasProgramadas; momento: 'inicio' | 'fim' }
  | { tipo: 'decimo_terceiro'; data: DataISO; parcela: ParcelaDecimo };
