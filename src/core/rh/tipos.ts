/**
 * Tipos de recursos humanos: vagas, candidatos, entrevistas, funcionários e
 * folha mensal. A configuração vem de data/economia/recrutamento.json.
 */

import type { Centavos } from '../dinheiro/dinheiro';
import type { DataISO } from '../datas/data';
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
  nomes: { primeiros: string[]; sobrenomes: string[] };
  formacoes: { nome: string; anos: number }[];
  empresas_anteriores: string[];
  competencias_tecnicas: string[];
  competencias_comportamentais: string[];
  perguntas: PerguntaEntrevista[];
  entrevista: { perguntas_por_entrevista: number; faixas: { fraco_ate: number; medio_ate: number }; ruido_avaliacao: number };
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
}

export interface AvisoTrabalhado {
  comunicadoEm: DataISO;
  /** Último dia de trabalho: no dia seguinte, a rescisão é feita. */
  ultimoDia: DataISO;
  /** Dias proporcionais (Lei 12.506) além dos trabalhados, pagos na rescisão. */
  diasIndenizados: number;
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
}

export type EventoRh =
  | { tipo: 'candidatura'; data: DataISO; candidato: Candidato; vaga: Vaga }
  | { tipo: 'vaga_expirada'; data: DataISO; vaga: Vaga }
  | { tipo: 'candidato_desistiu'; data: DataISO; candidato: Candidato }
  | { tipo: 'desligamento'; data: DataISO; desligamento: Desligamento };
