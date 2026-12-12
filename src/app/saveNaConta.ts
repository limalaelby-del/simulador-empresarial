/**
 * Liga o save deste navegador ao save da conta Claude (D-038).
 *
 * Ao abrir o jogo: compara os dois e decide (continuar daqui, trazer o da
 * conta ou perguntar). Depois, cada save local com jogo em andamento é
 * enviado para a conta, no máximo a cada INTERVALO_ENVIO_MS, e na hora em
 * que a página é escondida ou fechada.
 */

import { CHAVE_HORA_SAVE, CHAVE_SAVE, ControladorJogo, type EstadoNuvem } from './controlador';
import type { Armazenamento } from '../persistencia/armazenamento';
import { SemPermissaoNaNuvem, conectarNuvem, type Conexao, type Nuvem, type SaveRemoto } from '../persistencia/nuvem';

/** Hora (ISO) do último save local que ficou igual ao da conta. */
export const CHAVE_SINCRONIZADO = 'autosave-sincronizado';
const INTERVALO_ENVIO_MS = 20_000;

export interface SituacaoLocal {
  texto: string | null;
  /** Hora do último save local com jogo em andamento (null: nunca jogou aqui, ou save antigo). */
  salvoEm: string | null;
  sincronizadoEm: string | null;
  temEmpresa: boolean;
}

export type Decisao = 'nada' | 'enviar_local' | 'carregar_remoto' | 'perguntar';

/**
 * Regras (as horas são ISO, então comparar texto é comparar tempo):
 * - nada na conta: envia o daqui;
 * - iguais: nada a fazer;
 * - aqui nunca se jogou: traz o da conta;
 * - o daqui é mais recente: envia o daqui;
 * - o da conta é mais recente e o daqui não mudou desde a última sincronização: traz o da conta;
 * - os dois mudaram: pergunta.
 */
export function decidirSincronizacao(local: SituacaoLocal, remoto: SaveRemoto | null): Decisao {
  if (remoto === null) return local.texto !== null ? 'enviar_local' : 'nada';
  if (local.texto === remoto.texto) return 'nada';
  if (local.salvoEm === null) return local.temEmpresa ? 'perguntar' : 'carregar_remoto';
  if (remoto.salvoEm <= local.salvoEm) return 'enviar_local';
  if (local.sincronizadoEm !== null && local.sincronizadoEm >= local.salvoEm) return 'carregar_remoto';
  return 'perguntar';
}

/** Envia os saves para a conta, um de cada vez e sem repetir texto igual. */
export class EnvioParaConta {
  private pendente: { texto: string; salvoEm: string } | null = null;
  private ultimoTexto: string | null = null;
  private enviando = false;
  private parado = false;
  private ultimoEnvio = 0;
  private espera: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly nuvem: Nuvem,
    private readonly armazenamento: Armazenamento,
    private readonly aoMudar: (estado: EstadoNuvem) => void,
    private readonly intervaloMs = INTERVALO_ENVIO_MS,
    private readonly agora: () => number = () => Date.now(),
  ) {}

  receber(texto: string, salvoEm: string): void {
    if (this.parado || texto === this.ultimoTexto) return;
    this.pendente = { texto, salvoEm };
    this.agendar();
  }

  /** Envia já o que estiver pendente (página escondida ou fechando). */
  enviarJa(): Promise<void> {
    if (this.espera !== null) clearTimeout(this.espera);
    this.espera = null;
    return this.enviar();
  }

  private agendar(): void {
    if (this.espera !== null || this.enviando) return;
    const atraso = Math.max(0, this.ultimoEnvio + this.intervaloMs - this.agora());
    this.espera = setTimeout(() => {
      this.espera = null;
      void this.enviar();
    }, atraso);
  }

  private async enviar(): Promise<void> {
    if (this.enviando || this.parado || this.pendente === null) return;
    const item = this.pendente;
    this.pendente = null;
    this.enviando = true;
    try {
      await this.nuvem.gravar(item.texto, item.salvoEm);
      this.ultimoTexto = item.texto;
      await this.armazenamento.gravar(CHAVE_SINCRONIZADO, item.salvoEm);
      this.aoMudar({ situacao: 'ativa', salvaEm: new Date(this.agora()) });
    } catch (erro) {
      if (erro instanceof SemPermissaoNaNuvem) {
        this.parado = true;
        this.aoMudar({ situacao: 'sem_permissao', salvaEm: null });
      } else {
        this.pendente ??= item;
        this.aoMudar({ situacao: 'erro', salvaEm: null, mensagem: erro instanceof Error ? erro.message : String(erro) });
      }
    } finally {
      this.enviando = false;
      this.ultimoEnvio = this.agora();
      if (this.pendente !== null && !this.parado) this.agendar();
    }
  }
}

async function lerSituacaoLocal(controlador: ControladorJogo, armazenamento: Armazenamento): Promise<SituacaoLocal> {
  const [texto, salvoEm, sincronizadoEm] = await Promise.all([
    armazenamento.ler(CHAVE_SAVE),
    armazenamento.ler(CHAVE_HORA_SAVE),
    armazenamento.ler(CHAVE_SINCRONIZADO),
  ]);
  return { texto, salvoEm, sincronizadoEm, temEmpresa: controlador.obterEstado().empresa !== null };
}

export async function ligarSaveNaConta(
  controlador: ControladorJogo,
  armazenamento: Armazenamento,
  recarregar: () => void = () => window.location.reload(),
  conectar: () => Promise<Conexao> = () => conectarNuvem(),
): Promise<void> {
  const conexao = await conectar();
  if (conexao.tipo !== 'conectada') {
    controlador.definirEstadoNuvem({ situacao: conexao.tipo, salvaEm: null });
    return;
  }
  const { nuvem } = conexao;
  let remoto: SaveRemoto | null;
  try {
    const leitura = await nuvem.ler();
    if (leitura === 'desconhecido') {
      controlador.definirEstadoNuvem({ situacao: 'erro', salvaEm: null, mensagem: 'Não foi possível ler o save da conta agora.' });
      return;
    }
    remoto = leitura;
  } catch (erro) {
    controlador.definirEstadoNuvem({ situacao: 'erro', salvaEm: null, mensagem: erro instanceof Error ? erro.message : String(erro) });
    return;
  }

  const envio = new EnvioParaConta(nuvem, armazenamento, (estado) => controlador.definirEstadoNuvem(estado));
  const ativar = async (enviarAgora: boolean) => {
    controlador.definirEspelho((texto, salvoEm) => {
      envio.receber(texto, salvoEm);
      if (document.visibilityState === 'hidden') void envio.enviarJa();
    });
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') void envio.enviarJa();
    };
    document.addEventListener('visibilitychange', aoEsconder);
    window.addEventListener('pagehide', () => void envio.enviarJa());
    controlador.definirEstadoNuvem({ situacao: 'ativa', salvaEm: null });
    if (enviarAgora) {
      const local = await lerSituacaoLocal(controlador, armazenamento);
      if (local.texto !== null) {
        envio.receber(local.texto, local.salvoEm ?? new Date().toISOString());
        await envio.enviarJa();
      }
    }
  };
  const trazerDaConta = async (r: SaveRemoto) => {
    await controlador.substituirSave(r.texto, r.salvoEm);
    await armazenamento.gravar(CHAVE_SINCRONIZADO, r.salvoEm);
    recarregar();
  };

  // Lê de novo agora: o jogador pode ter jogado enquanto a conta respondia.
  const local = await lerSituacaoLocal(controlador, armazenamento);
  const decisao = decidirSincronizacao(local, remoto);
  if (decisao === 'nada') return ativar(false);
  if (decisao === 'enviar_local') return ativar(true);

  const r = remoto!;
  const resumoRemoto = ControladorJogo.resumirSave(r.texto, r.salvoEm);
  if (!resumoRemoto) {
    // Save da conta ilegível (ex.: de uma versão mais nova do jogo): não sobrescreve.
    controlador.definirEstadoNuvem({ situacao: 'erro', salvaEm: null, mensagem: 'O save da conta não pôde ser aberto por esta versão do jogo.' });
    return;
  }
  if (decisao === 'carregar_remoto') return trazerDaConta(r);

  const resumoLocal = ControladorJogo.resumirSave(local.texto ?? '', local.salvoEm) ?? {
    empresa: null,
    dataDoJogo: controlador.obterEstado().tempo.data,
    saldo: null,
    salvoEm: local.salvoEm,
  };
  controlador.pedirEscolhaDeSave({
    daConta: resumoRemoto,
    desteNavegador: resumoLocal,
    continuarDaConta: () => void trazerDaConta(r),
    continuarDesteNavegador: () => {
      controlador.encerrarEscolhaDeSave();
      void ativar(true);
    },
  });
}
