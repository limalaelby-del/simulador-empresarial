/**
 * Controlador do jogo (camada de aplicação).
 *
 * Mantém o estado, faz o relógio andar, aplica a pausa automática, salva
 * automaticamente e avisa a interface (React) e o mundo (Phaser) quando algo
 * muda. É a única porta de entrada para alterar o estado.
 */

import { CONFIG_TEMPO, type Velocidade } from '../core/config/jogo';
import type { Centavos } from '../core/dinheiro/dinheiro';
import { formatarReais } from '../core/dinheiro/dinheiro';
import {
  abrirEmpresa,
  alterarProLabore,
  nomeDaCompetencia,
  processarDia,
  recusarProposta,
  responderProposta,
  publicarVaga,
  cancelarVaga,
  entrevistarCandidato,
  proporSalario,
  aceitarContraproposta,
  dispensarCandidato,
  desligarFuncionario,
  simularDesligamento,
  aceitarPedidoDeDemissao,
  cancelarFerias,
  cobrirProposta,
  darAumento,
  definirHorasExtrasDaEquipe,
  manterExperiencia,
  programarFerias,
  proporAcordo,
  simularFerias,
  tratarOcorrencia,
  type PedidoDeFerias,
  type ResultadoDesligamento,
  type SimulacaoDesligamento,
  type SimulacaoFerias,
} from '../core/empresa/empresa';
import { presencaNoDia } from '../core/rh/equipe';
import type { ModalidadeDesligamento } from '../core/tributos/rescisao';
import { formatarCurta } from '../core/datas/data';
import type { NovaVaga, ResultadoProposta as ResultadoContratacao } from '../core/rh/recrutamento';
import type { Desligamento, Funcionario, MedidaDisciplinar, TipoAviso } from '../core/rh/tipos';
import type { ResultadoProposta } from '../core/clientes/comercial';
import type { ContextoEmpresa, DadosEmpresa, EstadoEmpresa, EventoEmpresa, FechamentoMensal } from '../core/empresa/tipos';
import { criarEstadoInicial, type EstadoJogador, type EstadoJogo } from '../core/estado/estado';
import { carregarSave, serializarSave } from '../core/estado/save';
import { avancarTempo, ehHorarioDeAlmoco, formatarHora, type CalendarioExpediente, type EstadoTempo } from '../core/tempo/relogio';
import type { Armazenamento, TipoArmazenamento } from '../persistencia/armazenamento';

export const CHAVE_SAVE = 'autosave';
export const CHAVE_SAVE_CORROMPIDO = 'autosave-corrompido';
/** Hora real (ISO) do último save local com jogo em andamento (D-038). */
export const CHAVE_HORA_SAVE = 'autosave-hora';

/** O que acontece ao interagir com um objeto: só um texto, ou abrir o painel da empresa numa aba. */
export type AcaoObjeto = 'painel' | 'documentos' | 'clientes' | 'equipe' | 'save';

export interface ObjetoInterativo {
  id: string;
  titulo: string;
  texto: string;
  acao?: AcaoObjeto;
}

/** Situação do save na conta Claude (D-038). */
export interface EstadoNuvem {
  situacao: 'conectando' | 'ativa' | 'indisponivel' | 'sem_permissao' | 'erro';
  /** Hora real do último envio confirmado. */
  salvaEm: Date | null;
  mensagem?: string;
}

export interface ResumoDeSave {
  empresa: string | null;
  dataDoJogo: string;
  saldo: number | null;
  /** Hora real do save (ISO), quando conhecida. */
  salvoEm: string | null;
}

/** Save da conta diferente do deste navegador: o jogador escolhe qual continuar. */
export interface EscolhaDeSave {
  daConta: ResumoDeSave;
  desteNavegador: ResumoDeSave;
  continuarDaConta: () => void;
  continuarDesteNavegador: () => void;
}

export interface Notificacao {
  id: number;
  texto: string;
  tipo: 'info' | 'alerta';
}

const MAXIMO_NOTIFICACOES = 4;

export interface Instantaneo {
  tempo: EstadoTempo;
  /** Objeto ao alcance do jogador (mostra a dica "E"). */
  dica: ObjetoInterativo | null;
  /** Objeto com a janela de interação aberta. */
  interacao: ObjetoInterativo | null;
  /** Hora real do último salvamento bem-sucedido. */
  salvoEm: Date | null;
  erroAoSalvar: string | null;
  tipoArmazenamento: TipoArmazenamento;
  empresa: EstadoEmpresa | null;
  /** Resumo do mês que acabou de fechar (janela aberta, jogo pausado). */
  fechamento: FechamentoMensal | null;
  notificacoes: Notificacao[];
  nuvem: EstadoNuvem;
  escolhaDeSave: EscolhaDeSave | null;
}

type Ouvinte = () => void;

const INTERVALO_SALVAR_POSICAO_MS = 5_000;

export class ControladorJogo {
  private estado: EstadoJogo;
  private instantaneo: Instantaneo;
  private readonly ouvintes = new Set<Ouvinte>();
  private dica: ObjetoInterativo | null = null;
  private interacao: ObjetoInterativo | null = null;
  /** Velocidade a restaurar ao sair da pausa automática (null = não há pausa automática). */
  private velocidadeAntesDaPausaAutomatica: Velocidade | null = null;
  /** Última velocidade diferente de zero, usada ao despausar. */
  private ultimaVelocidade: Velocidade = 1;
  private salvoEm: Date | null = null;
  private erroAoSalvar: string | null = null;
  private posicaoAlterada = false;
  private filaDeSalvamento: Promise<void> = Promise.resolve();
  private chaveExibida = '';
  /** Depois de "novo jogo", ignora a cena antiga até a página recarregar. */
  private reiniciando = false;
  private fechamento: FechamentoMensal | null = null;
  private notificacoes: Notificacao[] = [];
  private proximaNotificacao = 1;
  private nuvem: EstadoNuvem = { situacao: 'conectando', salvaEm: null };
  private escolhaDeSave: EscolhaDeSave | null = null;
  /** Recebe cada save local com jogo em andamento (o espelho na conta Claude). */
  private espelho: ((texto: string, salvoEm: string) => void) | null = null;

  constructor(
    estadoInicial: EstadoJogo,
    private readonly calendario: CalendarioExpediente,
    private readonly armazenamento: Armazenamento,
    private readonly contexto: ContextoEmpresa,
  ) {
    this.estado = estadoInicial;
    if (estadoInicial.tempo.velocidade !== 0) this.ultimaVelocidade = estadoInicial.tempo.velocidade;
    this.instantaneo = this.montarInstantaneo();
    this.chaveExibida = this.chaveDoRelogio();
  }

  // ---- assinatura (useSyncExternalStore) -------------------------------

  assinar = (ouvinte: Ouvinte): (() => void) => {
    this.ouvintes.add(ouvinte);
    return () => this.ouvintes.delete(ouvinte);
  };

  obterInstantaneo = (): Instantaneo => this.instantaneo;

  private montarInstantaneo(): Instantaneo {
    return {
      tempo: this.estado.tempo,
      dica: this.dica,
      interacao: this.interacao,
      salvoEm: this.salvoEm,
      erroAoSalvar: this.erroAoSalvar,
      tipoArmazenamento: this.armazenamento.tipo,
      empresa: this.estado.empresa,
      fechamento: this.fechamento,
      notificacoes: this.notificacoes,
      nuvem: this.nuvem,
      escolhaDeSave: this.escolhaDeSave,
    };
  }

  private notificar(): void {
    this.instantaneo = this.montarInstantaneo();
    this.chaveExibida = this.chaveDoRelogio();
    for (const ouvinte of this.ouvintes) ouvinte();
  }

  private chaveDoRelogio(): string {
    return `${this.estado.tempo.data} ${formatarHora(this.estado.tempo.fracaoDia)} ${this.estado.tempo.velocidade}`;
  }

  // ---- leitura ----------------------------------------------------------

  obterEstado(): Readonly<EstadoJogo> {
    return this.estado;
  }

  entradaDoJogadorAtiva(): boolean {
    return this.interacao === null && this.fechamento === null && this.escolhaDeSave === null && this.estado.empresa !== null;
  }

  private janelaAberta(): boolean {
    return this.interacao !== null || this.fechamento !== null || this.escolhaDeSave !== null;
  }

  // ---- tempo ------------------------------------------------------------

  /** Avança o jogo por `msReais` de tempo real. Chamado a cada quadro. */
  passo(msReais: number): void {
    if (this.estado.empresa === null) return; // o tempo só corre depois que a empresa existe
    const ms = Math.min(Math.max(msReais, 0), CONFIG_TEMPO.msMaximoPorPasso);
    const { tempo, diasIniciados } = avancarTempo(this.estado.tempo, ms, this.calendario);
    if (tempo === this.estado.tempo) return;
    this.estado = { ...this.estado, tempo };
    let mudouEmpresa = false;
    for (const dia of diasIniciados) {
      mudouEmpresa = this.processarDiaDaEmpresa(dia) || mudouEmpresa;
    }
    if (diasIniciados.length > 0) void this.salvar();
    if (mudouEmpresa || this.chaveDoRelogio() !== this.chaveExibida) this.notificar();
  }

  /** Roda o dia na empresa e transforma os eventos em notificações e pausas. Devolve se algo mudou. */
  private processarDiaDaEmpresa(dia: string): boolean {
    const empresa = this.estado.empresa;
    if (!empresa) return false;
    const { empresa: nova, eventos, rng } = processarDia(empresa, dia, this.contexto, this.estado.rng);
    if (nova === empresa && rng === this.estado.rng) return false;
    this.estado = { ...this.estado, empresa: nova, rng };
    this.tratarEventos(eventos);
    return true;
  }

  private tratarEventos(eventos: EventoEmpresa[]): void {
    const pagamentos = eventos.filter((e) => e.tipo === 'pagamento');
    if (pagamentos.length === 1) {
      const p = pagamentos[0]!;
      this.adicionarNotificacao(`Pago: ${p.descricao} (${formatarReais(p.valor)})`, 'info');
    } else if (pagamentos.length > 1) {
      const total = pagamentos.reduce((s, p) => s + p.valor, 0);
      this.adicionarNotificacao(`${pagamentos.length} contas pagas hoje: ${formatarReais(total)}`, 'info');
    }
    const recebimentos = eventos.filter((e) => e.tipo === 'recebimento');
    if (recebimentos.length === 1) {
      const n = recebimentos[0]!.nota;
      this.adicionarNotificacao(`Recebido: ${formatarReais(n.valor)} de ${n.cliente}.`, 'info');
    } else if (recebimentos.length > 1) {
      const total = recebimentos.reduce((s, r) => s + r.nota.valor, 0);
      this.adicionarNotificacao(`${recebimentos.length} pagamentos de clientes recebidos hoje: ${formatarReais(total)}`, 'info');
    }
    const candidaturas = eventos.filter((e) => e.tipo === 'candidatura');
    if (candidaturas.length === 1) {
      const c = candidaturas[0]!.candidato;
      this.adicionarNotificacao(`Novo currículo: ${c.nome}, ${c.anosExperiencia} ${c.anosExperiencia === 1 ? 'ano' : 'anos'} de experiência.`, 'info');
    } else if (candidaturas.length > 1) {
      this.adicionarNotificacao(`${candidaturas.length} novos currículos chegaram para as suas vagas.`, 'info');
    }
    for (const evento of eventos) {
      if (evento.tipo === 'vaga_expirada') {
        const v = evento.vaga;
        this.adicionarNotificacao(
          `O anúncio da vaga ${v.nivel} saiu do ar. Quem já se candidatou continua no processo por alguns dias.`,
          'info',
        );
      } else if (evento.tipo === 'candidato_desistiu') {
        this.adicionarNotificacao(`${evento.candidato.nome} aceitou proposta de outra empresa.`, 'info');
      } else if (evento.tipo === 'desligamento') {
        this.avisarDesligamento(evento.desligamento);
      } else if (evento.tipo === 'ocorrencia') {
        const { funcionario: f, ocorrencia: o } = evento;
        if (o.tipo === 'falta') this.adicionarNotificacao(`${f.nome} faltou hoje sem justificativa. Decida na aba Equipe: advertir, suspender ou relevar.`, 'alerta');
        else if (o.tipo === 'atraso') this.adicionarNotificacao(`${f.nome} chegou ${o.minutos} minutos atrasado(a) hoje.`, 'info');
        else if (o.tipo === 'atestado') {
          this.adicionarNotificacao(`${f.nome} apresentou atestado médico de ${o.dias} ${o.dias === 1 ? 'dia' : 'dias'} (falta justificada, sem desconto).`, 'info');
        }
      } else if (evento.tipo === 'experiencia') {
        const f = evento.funcionario;
        this.adicionarNotificacao(
          evento.resultado === 'prorrogada'
            ? `A experiência de ${f.nome} foi prorrogada até ${formatarCurta(f.experiencia!.termino)}.`
            : `${f.nome} passou da experiência: agora o contrato é por prazo indeterminado.`,
          'info',
        );
      } else if (evento.tipo === 'proposta_externa') {
        const { funcionario: f, proposta: p } = evento;
        this.adicionarNotificacao(
          `${f.nome} recebeu proposta de ${formatarReais(p.salario)} da ${p.empresa}. Responda até ${formatarCurta(p.respostaAte)} na aba Equipe, ou ele(a) pede demissão. O jogo foi pausado.`,
          'alerta',
        );
        this.pausarPorAlerta();
      } else if (evento.tipo === 'pedido_de_demissao') {
        this.adicionarNotificacao(`${evento.funcionario.nome} pediu demissão e cumpre aviso até ${formatarCurta(evento.ultimoDia)}.`, 'alerta');
      } else if (evento.tipo === 'ferias') {
        const { funcionario: f, ferias: x } = evento;
        this.adicionarNotificacao(
          evento.momento === 'inicio' ? `${f.nome} saiu de férias por ${x.dias} dias.` : `${f.nome} voltou das férias.`,
          'info',
        );
      } else if (evento.tipo === 'decimo_terceiro') {
        const p = evento.parcela;
        const total = p.itens.reduce((s, i) => s + i.liquido, 0);
        this.adicionarNotificacao(`${p.parcela}ª parcela do 13º de ${p.ano}: ${formatarReais(total)} a pagar. Veja em Documentos.`, 'info');
      } else if (evento.tipo === 'oportunidade') {
        const o = evento.oportunidade;
        this.adicionarNotificacao(`Novo cliente: ${o.cliente} quer um ${o.nome.toLowerCase()}. Atenda na recepção.`, 'info');
      } else if (evento.tipo === 'oportunidade_expirada') {
        this.adicionarNotificacao(`${evento.cliente} desistiu de esperar e fechou com outra empresa.`, 'info');
      } else if (evento.tipo === 'entrega') {
        const p = evento.projeto;
        this.adicionarNotificacao(
          evento.noPrazo
            ? `Projeto entregue no prazo: ${p.nome} para ${p.cliente}.`
            : `Projeto entregue com atraso: ${p.nome} para ${p.cliente}. O cliente descontou a última parcela.`,
          'info',
        );
      } else if (evento.tipo === 'atraso') {
        const p = evento.projeto;
        this.adicionarNotificacao(`O prazo de ${p.nome} (${p.cliente}) venceu sem entrega. Sua reputação caiu.`, 'alerta');
      } else if (evento.tipo === 'saldo_negativo') {
        this.adicionarNotificacao(
          `A conta da empresa ficou no vermelho: ${formatarReais(evento.saldo)}. O jogo foi pausado.`,
          'alerta',
        );
        this.pausarPorAlerta();
      } else if (evento.tipo === 'mes_fechado') {
        this.adicionarNotificacao(`Mês ${nomeDaCompetencia(evento.fechamento.competencia)} fechado.`, 'info');
        this.abrirFechamento(evento.fechamento);
      }
    }
  }

  private adicionarNotificacao(texto: string, tipo: Notificacao['tipo']): void {
    const nova = { id: this.proximaNotificacao++, texto, tipo };
    this.notificacoes = [...this.notificacoes, nova].slice(-MAXIMO_NOTIFICACOES);
  }

  dispensarNotificacao(id: number): void {
    const restantes = this.notificacoes.filter((n) => n.id !== id);
    if (restantes.length === this.notificacoes.length) return;
    this.notificacoes = restantes;
    this.notificar();
  }

  /** Pausa de verdade (não é restaurada sozinha): o jogador decide quando continuar. */
  private pausarPorAlerta(): void {
    if (this.janelaAberta()) {
      // Já pausado pela janela: ao fechá-la, o jogo continua pausado.
      if (this.velocidadeAntesDaPausaAutomatica !== null) {
        this.ultimaVelocidade = this.velocidadeAntesDaPausaAutomatica;
        this.velocidadeAntesDaPausaAutomatica = null;
      }
      return;
    }
    if (this.estado.tempo.velocidade !== 0) {
      this.ultimaVelocidade = this.estado.tempo.velocidade;
      this.estado = { ...this.estado, tempo: { ...this.estado.tempo, velocidade: 0 } };
    }
  }

  private abrirFechamento(fechamento: FechamentoMensal): void {
    if (this.fechamento) {
      this.fechamento = fechamento; // vários meses de uma vez: mostra o último
      return;
    }
    if (!this.interacao) this.pausarParaJanela();
    this.fechamento = fechamento;
  }

  fecharFechamento(): void {
    if (!this.fechamento) return;
    this.fechamento = null;
    if (!this.interacao && !this.escolhaDeSave) this.retomarDepoisDaJanela();
    this.notificar();
  }

  private pausarParaJanela(): void {
    if (this.estado.tempo.velocidade !== 0) {
      this.velocidadeAntesDaPausaAutomatica = this.estado.tempo.velocidade;
      this.estado = { ...this.estado, tempo: { ...this.estado.tempo, velocidade: 0 } };
    }
  }

  private retomarDepoisDaJanela(): void {
    if (this.velocidadeAntesDaPausaAutomatica !== null) {
      const velocidade = this.velocidadeAntesDaPausaAutomatica;
      this.velocidadeAntesDaPausaAutomatica = null;
      this.estado = { ...this.estado, tempo: { ...this.estado.tempo, velocidade } };
    }
  }

  definirVelocidade(velocidade: Velocidade): void {
    if (this.janelaAberta() || this.estado.empresa === null) return; // com uma janela aberta, o jogo fica pausado
    this.velocidadeAntesDaPausaAutomatica = null;
    if (velocidade !== 0) this.ultimaVelocidade = velocidade;
    this.estado = { ...this.estado, tempo: { ...this.estado.tempo, velocidade } };
    this.notificar();
    void this.salvar();
  }

  alternarPausa(): void {
    this.definirVelocidade(this.estado.tempo.velocidade === 0 ? this.ultimaVelocidade : 0);
  }

  // ---- mundo ------------------------------------------------------------

  /** A cena informa a posição do jogador; salva periodicamente, sem notificar a interface. */
  atualizarJogador(jogador: EstadoJogador): void {
    if (this.reiniciando) return;
    const atual = this.estado.mundo.jogador;
    if (atual && atual.x === jogador.x && atual.y === jogador.y && atual.direcao === jogador.direcao) return;
    this.estado = { ...this.estado, mundo: { ...this.estado.mundo, jogador } };
    this.posicaoAlterada = true;
  }

  definirDica(objeto: ObjetoInterativo | null): void {
    if (this.dica?.id === objeto?.id) return;
    this.dica = objeto;
    this.notificar();
  }

  abrirInteracao(objeto: ObjetoInterativo): void {
    // A janela do save abre também antes de a empresa existir (para carregar um código).
    if (this.janelaAberta() || (this.estado.empresa === null && objeto.acao !== 'save')) return;
    this.interacao = objeto;
    this.pausarParaJanela();
    this.notificar();
  }

  fecharInteracao(): void {
    if (!this.interacao) return;
    this.interacao = null;
    if (!this.fechamento && !this.escolhaDeSave) this.retomarDepoisDaJanela();
    this.notificar();
  }

  // ---- empresa ----------------------------------------------------------

  /** Cria a empresa na data atual do jogo e liga o relógio. Lança erro se os dados forem inválidos. */
  criarEmpresa(dados: DadosEmpresa): void {
    if (this.estado.empresa !== null) throw new Error('A empresa já existe');
    const empresa = abrirEmpresa(dados, this.estado.tempo.data, this.contexto);
    this.estado = { ...this.estado, empresa, tempo: { ...this.estado.tempo, velocidade: 1 } };
    this.ultimaVelocidade = 1;
    this.adicionarNotificacao(`${empresa.dados.nomeFantasia} está aberta! Boa sorte.`, 'info');
    this.notificar();
    void this.salvar();
  }

  alterarProLabore(valor: Centavos): void {
    const empresa = this.estado.empresa;
    if (!empresa) throw new Error('A empresa ainda não existe');
    this.estado = { ...this.estado, empresa: alterarProLabore(empresa, valor, this.estado.tempo.data, this.contexto) };
    this.adicionarNotificacao(`Pró-labore alterado para ${formatarReais(valor)}.`, 'info');
    this.notificar();
    void this.salvar();
  }

  /**
   * Fecha a proposta pelo valor dado. Se passar do que o cliente aceita pagar,
   * ele desiste. Devolve o resultado para a interface mostrar.
   */
  responderProposta(id: number, valor: Centavos): ResultadoProposta {
    const empresa = this.estado.empresa;
    if (!empresa) throw new Error('A empresa ainda não existe');
    const cliente = empresa.comercial.oportunidades.find((o) => o.id === id)?.cliente ?? 'O cliente';
    const r = responderProposta(empresa, id, valor, this.estado.tempo.data, this.contexto, this.estado.rng);
    this.estado = { ...this.estado, empresa: r.empresa, rng: r.rng };
    this.adicionarNotificacao(
      r.resultado.aceita
        ? `Contrato fechado com ${cliente}: ${formatarReais(valor)}.`
        : `${cliente} achou caro e foi procurar outra empresa.`,
      r.resultado.aceita ? 'info' : 'alerta',
    );
    this.notificar();
    void this.salvar();
    return r.resultado;
  }

  recusarProposta(id: number): void {
    const empresa = this.estado.empresa;
    if (!empresa) throw new Error('A empresa ainda não existe');
    this.estado = { ...this.estado, empresa: recusarProposta(empresa, id) };
    this.notificar();
    void this.salvar();
  }

  // ---- equipe -----------------------------------------------------------

  private exigirEmpresa(): EstadoEmpresa {
    const empresa = this.estado.empresa;
    if (!empresa) throw new Error('A empresa ainda não existe');
    return empresa;
  }

  private aplicar(empresa: EstadoEmpresa, rng = this.estado.rng): void {
    this.estado = { ...this.estado, empresa, rng };
    this.notificar();
    void this.salvar();
  }

  publicarVaga(nova: NovaVaga): void {
    const { empresa } = publicarVaga(this.exigirEmpresa(), nova, this.estado.tempo.data, this.contexto);
    this.adicionarNotificacao('Vaga publicada. Os currículos chegam nos próximos dias.', 'info');
    this.aplicar(empresa);
  }

  cancelarVaga(vagaId: number): void {
    this.aplicar(cancelarVaga(this.exigirEmpresa(), vagaId));
  }

  entrevistar(candidatoId: number, perguntas: string[]): void {
    const r = entrevistarCandidato(this.exigirEmpresa(), candidatoId, perguntas, this.estado.tempo.data, this.contexto, this.estado.rng);
    this.aplicar(r.empresa, r.rng);
  }

  proporSalario(candidatoId: number, salario: Centavos): ResultadoContratacao {
    const r = proporSalario(this.exigirEmpresa(), candidatoId, salario, this.estado.tempo.data, this.contexto);
    if (r.resultado.tipo === 'aceitou') this.avisarContratacao(r.resultado.funcionario);
    this.aplicar(r.empresa);
    return r.resultado;
  }

  aceitarContraproposta(candidatoId: number): void {
    const r = aceitarContraproposta(this.exigirEmpresa(), candidatoId, this.estado.tempo.data, this.contexto);
    this.avisarContratacao(r.funcionario);
    this.aplicar(r.empresa);
  }

  dispensarCandidato(candidatoId: number): void {
    this.aplicar(dispensarCandidato(this.exigirEmpresa(), candidatoId));
  }

  simularDesligamento(funcionarioId: number): SimulacaoDesligamento {
    return simularDesligamento(this.exigirEmpresa(), funcionarioId, this.estado.tempo.data, this.contexto);
  }

  desligar(funcionarioId: number, modalidade: ModalidadeDesligamento, aviso: TipoAviso): ResultadoDesligamento {
    const empresa = this.exigirEmpresa();
    const nome = this.nomeDe(funcionarioId);
    const r = desligarFuncionario(empresa, funcionarioId, modalidade, aviso, this.estado.tempo.data, this.contexto);
    this.avisarResultado(nome, r.resultado);
    this.aplicar(r.empresa);
    return r.resultado;
  }

  private avisarResultado(nome: string, r: ResultadoDesligamento): void {
    if (r.tipo === 'desligado') this.avisarDesligamento(r.desligamento);
    else if (r.tipo === 'cumprindo_aviso') this.adicionarNotificacao(`${nome} cumpre aviso-prévio até ${formatarCurta(r.ultimoDia)}.`, 'info');
    else if (r.tipo === 'encerra_no_termino') this.adicionarNotificacao(`O contrato de ${nome} acaba no fim da experiência, em ${formatarCurta(r.ultimoDia)}.`, 'info');
    else this.adicionarNotificacao(`${nome} recusou o acordo. Dá para tentar de novo depois de ${formatarCurta(r.ate)}.`, 'info');
  }

  private nomeDe(funcionarioId: number): string {
    return this.exigirEmpresa().rh.funcionarios.find((f) => f.id === funcionarioId)?.nome ?? 'O funcionário';
  }

  proporAcordo(funcionarioId: number): ResultadoDesligamento {
    const nome = this.nomeDe(funcionarioId);
    const r = proporAcordo(this.exigirEmpresa(), funcionarioId, this.estado.tempo.data, this.contexto, this.estado.rng);
    this.avisarResultado(nome, r.resultado);
    this.aplicar(r.empresa, r.rng);
    return r.resultado;
  }

  manterExperiencia(funcionarioId: number): void {
    this.aplicar(manterExperiencia(this.exigirEmpresa(), funcionarioId));
  }

  /** Responde à proposta de fora: cobrir (aumento) ou aceitar o pedido de demissão (com ou sem cumprir aviso). */
  responderPropostaExterna(funcionarioId: number, resposta: 'cobrir' | 'cumprir_aviso' | 'dispensar_aviso'): void {
    const nome = this.nomeDe(funcionarioId);
    const data = this.estado.tempo.data;
    if (resposta === 'cobrir') {
      const empresa = cobrirProposta(this.exigirEmpresa(), funcionarioId, data, this.contexto);
      const f = empresa.rh.funcionarios.find((x) => x.id === funcionarioId)!;
      this.adicionarNotificacao(`${nome} ficou: o salário passou para ${formatarReais(f.salario)}.`, 'info');
      this.aplicar(empresa);
      return;
    }
    const r = aceitarPedidoDeDemissao(this.exigirEmpresa(), funcionarioId, resposta === 'dispensar_aviso', data, this.contexto);
    this.avisarResultado(nome, r.resultado);
    this.aplicar(r.empresa);
  }

  darAumento(funcionarioId: number, novo: Centavos): void {
    const empresa = darAumento(this.exigirEmpresa(), funcionarioId, novo, this.estado.tempo.data, this.contexto);
    this.adicionarNotificacao(`${this.nomeDe(funcionarioId)} agora ganha ${formatarReais(novo)}.`, 'info');
    this.aplicar(empresa);
  }

  simularFerias(funcionarioId: number, pedido: PedidoDeFerias): SimulacaoFerias {
    return simularFerias(this.exigirEmpresa(), funcionarioId, pedido, this.estado.tempo.data, this.contexto);
  }

  programarFerias(funcionarioId: number, pedido: PedidoDeFerias): void {
    const empresa = programarFerias(this.exigirEmpresa(), funcionarioId, pedido, this.estado.tempo.data, this.contexto);
    this.adicionarNotificacao(`Férias de ${this.nomeDe(funcionarioId)} marcadas a partir de ${formatarCurta(pedido.inicio)}. O pagamento já está nas contas.`, 'info');
    this.aplicar(empresa);
  }

  cancelarFerias(funcionarioId: number, feriasId: number): void {
    this.aplicar(cancelarFerias(this.exigirEmpresa(), funcionarioId, feriasId));
  }

  tratarOcorrencia(funcionarioId: number, ocorrenciaId: number, medida: MedidaDisciplinar, diasSuspensao = 0): void {
    this.aplicar(tratarOcorrencia(this.exigirEmpresa(), funcionarioId, ocorrenciaId, medida, diasSuspensao, this.estado.tempo.data, this.contexto));
  }

  definirHorasExtras(minutos: number): void {
    this.aplicar(definirHorasExtrasDaEquipe(this.exigirEmpresa(), minutos, this.estado.tempo.data, this.contexto));
  }

  private avisarDesligamento(d: Desligamento): void {
    const c = d.calculo;
    this.adicionarNotificacao(
      `${d.funcionario.nome} foi desligado(a). Rescisão de ${formatarReais(c.custoTotal)} (verbas, FGTS e multa), paga em até 10 dias. Veja na aba Equipe.`,
      'info',
    );
  }

  private avisarContratacao(f: Funcionario): void {
    this.adicionarNotificacao(`${f.nome} foi contratado(a) por ${formatarReais(f.salario)} e começa no próximo dia útil.`, 'info');
  }

  /** Quem está no escritório agora: a equipe trabalha nos dias de expediente, fora do almoço. */
  equipePresente(): Funcionario[] {
    const empresa = this.estado.empresa;
    const { data, fracaoDia } = this.estado.tempo;
    if (!empresa || !this.calendario.ehDiaDeExpediente(data) || ehHorarioDeAlmoco(fracaoDia)) return [];
    return empresa.rh.funcionarios.filter((f) => f.admissao < data && presencaNoDia(f, data) === 'trabalhando');
  }

  // ---- salvamento -------------------------------------------------------

  /** Estado que vai para o disco: a pausa automática não é gravada como pausa. */
  private estadoParaSalvar(): EstadoJogo {
    if (this.velocidadeAntesDaPausaAutomatica === null) return this.estado;
    return { ...this.estado, tempo: { ...this.estado.tempo, velocidade: this.velocidadeAntesDaPausaAutomatica } };
  }

  salvar(): Promise<void> {
    if (this.reiniciando) return this.filaDeSalvamento;
    return this.gravarAgora();
  }

  private gravarAgora(): Promise<void> {
    const texto = serializarSave(this.estadoParaSalvar());
    // A hora só é registrada com jogo em andamento (ou num "novo jogo" pedido):
    // o save em branco de um navegador novo não pode passar na frente do save da conta.
    const comHora = this.estado.empresa !== null || this.reiniciando;
    this.posicaoAlterada = false;
    this.filaDeSalvamento = this.filaDeSalvamento
      .then(() => this.armazenamento.gravar(CHAVE_SAVE, texto))
      .then(async () => {
        if (!comHora) return;
        const hora = new Date().toISOString();
        await this.armazenamento.gravar(CHAVE_HORA_SAVE, hora);
        this.espelho?.(texto, hora);
      })
      .then(
        () => {
          this.salvoEm = new Date();
          this.erroAoSalvar = null;
          this.notificar();
        },
        (erro: unknown) => {
          this.erroAoSalvar = erro instanceof Error ? erro.message : String(erro);
          this.notificar();
        },
      );
    return this.filaDeSalvamento;
  }

  /** Salva só se o jogador se moveu desde o último salvamento. */
  salvarSeNecessario(): Promise<void> {
    return this.posicaoAlterada ? this.salvar() : this.filaDeSalvamento;
  }

  /**
   * Apaga o progresso e grava o estado inicial. Depois disso o controlador
   * ignora a cena antiga e não salva mais nada: quem chama deve recarregar a página.
   */
  async novoJogo(seed: number): Promise<void> {
    this.reiniciando = true;
    this.estado = criarEstadoInicial(seed);
    this.interacao = null;
    this.fechamento = null;
    this.dica = null;
    this.velocidadeAntesDaPausaAutomatica = null;
    await this.gravarAgora();
  }

  /**
   * Troca o jogo deste navegador por outro save (da conta ou de um código).
   * Como em "novo jogo", quem chama deve recarregar a página em seguida.
   */
  async substituirSave(texto: string, salvoEm: string): Promise<void> {
    const resultado = carregarSave(texto);
    if (!resultado.ok) throw new Error(resultado.erro);
    this.reiniciando = true;
    this.escolhaDeSave = null;
    await this.filaDeSalvamento;
    await this.armazenamento.gravar(CHAVE_SAVE, texto);
    await this.armazenamento.gravar(CHAVE_HORA_SAVE, salvoEm);
  }

  /** O save atual em texto (para gerar o código do save). */
  textoDoSave(): string {
    return serializarSave(this.estadoParaSalvar());
  }

  definirEspelho(espelho: ((texto: string, salvoEm: string) => void) | null): void {
    this.espelho = espelho;
  }

  definirEstadoNuvem(nuvem: EstadoNuvem): void {
    this.nuvem = nuvem;
    this.notificar();
  }

  /** Mostra a escolha entre o save da conta e o deste navegador; o jogo fica pausado. */
  pedirEscolhaDeSave(escolha: EscolhaDeSave): void {
    this.escolhaDeSave = escolha;
    this.pausarParaJanela();
    this.notificar();
  }

  encerrarEscolhaDeSave(): void {
    if (!this.escolhaDeSave) return;
    this.escolhaDeSave = null;
    if (!this.interacao && !this.fechamento) this.retomarDepoisDaJanela();
    this.notificar();
  }

  /** Resumo de um save para o jogador reconhecer (nome, data do jogo, saldo). */
  static resumirSave(texto: string, salvoEm: string | null): ResumoDeSave | null {
    const resultado = carregarSave(texto);
    if (!resultado.ok) return null;
    const { empresa, tempo } = resultado.estado;
    return { empresa: empresa?.dados.nomeFantasia ?? null, dataDoJogo: tempo.data, saldo: empresa?.saldo ?? null, salvoEm };
  }

  // ---- laço principal ---------------------------------------------------

  /** Liga o relógio (requestAnimationFrame) e o salvamento periódico. Devolve a função que desliga. */
  iniciarLaco(): () => void {
    let ultimo = performance.now();
    let quadro = 0;
    const aoQuadro = (agora: number) => {
      this.passo(agora - ultimo);
      ultimo = agora;
      quadro = requestAnimationFrame(aoQuadro);
    };
    quadro = requestAnimationFrame(aoQuadro);
    const intervalo = setInterval(() => void this.salvarSeNecessario(), INTERVALO_SALVAR_POSICAO_MS);
    const aoSair = () => void this.salvar();
    window.addEventListener('pagehide', aoSair);
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'hidden') void this.salvar();
    };
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      cancelAnimationFrame(quadro);
      clearInterval(intervalo);
      window.removeEventListener('pagehide', aoSair);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
  }
}
