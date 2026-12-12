/**
 * Save na conta Claude (D-038), pela capacidade `db` da página publicada.
 *
 * Cada pessoa tem uma área privada (`data/users/<id>/`), que nem o dono do
 * artifact lê. Só gravam nela quem a plataforma deixa: o dono e editores
 * convidados. Quem abre pelo link público, ou sem estar logado, fica com o
 * save só no navegador. Fora da plataforma (npm run dev, testes) não existe
 * `window.claude` e a nuvem simplesmente fica indisponível.
 */

import { codificarSave, decodificarSave } from './codigoSave';

// Tipos mínimos da API da plataforma (só o que o jogo usa).
interface Instantaneo {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
  metadata: { fromCache: boolean };
}
interface ReferenciaDoc {
  get(): Promise<Instantaneo>;
  set(dados: Record<string, unknown>): Promise<void>;
}
interface ApiDb {
  doc(caminho: string): ReferenciaDoc;
}
interface ApiUsuario {
  id(): Promise<string | null>;
  can?(nome: string): Promise<boolean | null>;
}
interface RuntimeClaude {
  use(nome: string): Promise<unknown>;
}

export interface SaveRemoto {
  texto: string;
  /** Hora real (ISO) do save local que foi enviado. */
  salvoEm: string;
}

/** `desconhecido`: a plataforma não confirmou se existe save (sem conexão). */
export type LeituraRemota = SaveRemoto | null | 'desconhecido';

export interface Nuvem {
  ler(): Promise<LeituraRemota>;
  gravar(texto: string, salvoEm: string): Promise<void>;
}

export type Conexao =
  | { tipo: 'conectada'; nuvem: Nuvem }
  | { tipo: 'indisponivel' }
  | { tipo: 'sem_permissao' };

/** Erro de gravação recusada pela plataforma por falta de permissão. */
export class SemPermissaoNaNuvem extends Error {}

/** O banco aceita documentos de até 256 KiB; deixa folga para os outros campos. */
const LIMITE_CODIGO = 240_000;

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function comLimite<T>(promessa: Promise<T>, ms: number, valorNoLimite: T): Promise<T> {
  return Promise.race([promessa, esperar(ms).then(() => valorNoLimite)]);
}

/** O objeto da plataforma pode aparecer um pouco depois do script começar. */
async function runtime(limiteMs: number): Promise<RuntimeClaude | null> {
  const inicio = Date.now();
  for (;;) {
    const claude = typeof window === 'undefined' ? undefined : (window as unknown as { claude?: RuntimeClaude }).claude;
    if (claude && typeof claude.use === 'function') return claude;
    if (Date.now() - inicio > limiteMs) return null;
    await esperar(200);
  }
}

function codigoDoErro(erro: unknown): string | null {
  if (typeof erro === 'object' && erro !== null && 'code' in erro) return String((erro as { code: unknown }).code);
  return null;
}

export async function conectarNuvem(limiteMs = 20_000, esperaRuntimeMs = 3_000): Promise<Conexao> {
  const claude = await runtime(esperaRuntimeMs);
  if (!claude) return { tipo: 'indisponivel' };
  const [db, usuario] = (await comLimite(
    Promise.all([claude.use('db'), claude.use('user')]).catch(() => [null, null]),
    limiteMs,
    [null, null],
  )) as [ApiDb | null, ApiUsuario | null];
  if (!db || !usuario) return { tipo: 'indisponivel' };
  const id = await usuario.id().catch(() => null);
  if (!id) return { tipo: 'indisponivel' };
  const pode = (await usuario.can?.('data.write').catch(() => null)) ?? null;
  if (pode === false) return { tipo: 'sem_permissao' };

  const doc = db.doc(`data/users/${id}/autosave`);
  const nuvem: Nuvem = {
    async ler() {
      for (let tentativa = 0; tentativa < 3; tentativa++) {
        const instantaneo = await doc.get();
        if (instantaneo.exists) {
          const dados = instantaneo.data() ?? {};
          if (typeof dados.codigo !== 'string' || typeof dados.salvoEm !== 'string') return null;
          return { texto: await decodificarSave(dados.codigo), salvoEm: dados.salvoEm };
        }
        if (!instantaneo.metadata.fromCache) return null;
        await esperar(1_500);
      }
      return 'desconhecido';
    },
    async gravar(texto, salvoEm) {
      const codigo = await codificarSave(texto);
      if (codigo.length > LIMITE_CODIGO) throw new Error('O save ficou grande demais para a conta.');
      try {
        await doc.set({ codigo, salvoEm, formato: 1 });
      } catch (erro) {
        if (codigoDoErro(erro) === 'invalid_argument') throw new SemPermissaoNaNuvem('Sem permissão para salvar na conta.');
        throw erro;
      }
    },
  };
  return { tipo: 'conectada', nuvem };
}
