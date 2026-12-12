/**
 * Onde o save fica guardado no navegador (D-010).
 * Usa IndexedDB; se indisponível, localStorage; em último caso, memória
 * (o jogo funciona, mas avisa que o progresso não será mantido).
 */

export type TipoArmazenamento = 'indexeddb' | 'localstorage' | 'memoria';

export interface Armazenamento {
  readonly tipo: TipoArmazenamento;
  ler(chave: string): Promise<string | null>;
  gravar(chave: string, valor: string): Promise<void>;
  apagar(chave: string): Promise<void>;
}

const NOME_BANCO = 'simulador-empresarial';
const NOME_STORE = 'saves';

function requisicao<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function abrirIndexedDB(): Promise<IDBDatabase> {
  const req = indexedDB.open(NOME_BANCO, 1);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(NOME_STORE)) req.result.createObjectStore(NOME_STORE);
  };
  return requisicao(req);
}

class ArmazenamentoIndexedDB implements Armazenamento {
  readonly tipo = 'indexeddb' as const;
  constructor(private readonly banco: IDBDatabase) {}

  private store(modo: IDBTransactionMode): IDBObjectStore {
    return this.banco.transaction(NOME_STORE, modo).objectStore(NOME_STORE);
  }

  async ler(chave: string): Promise<string | null> {
    const valor = await requisicao(this.store('readonly').get(chave));
    return typeof valor === 'string' ? valor : null;
  }

  async gravar(chave: string, valor: string): Promise<void> {
    await requisicao(this.store('readwrite').put(valor, chave));
  }

  async apagar(chave: string): Promise<void> {
    await requisicao(this.store('readwrite').delete(chave));
  }
}

class ArmazenamentoLocal implements Armazenamento {
  readonly tipo = 'localstorage' as const;
  private prefixo(chave: string): string {
    return `${NOME_BANCO}:${chave}`;
  }
  async ler(chave: string): Promise<string | null> {
    return localStorage.getItem(this.prefixo(chave));
  }
  async gravar(chave: string, valor: string): Promise<void> {
    localStorage.setItem(this.prefixo(chave), valor);
  }
  async apagar(chave: string): Promise<void> {
    localStorage.removeItem(this.prefixo(chave));
  }
}

export class ArmazenamentoMemoria implements Armazenamento {
  readonly tipo = 'memoria' as const;
  private readonly dados = new Map<string, string>();
  async ler(chave: string): Promise<string | null> {
    return this.dados.get(chave) ?? null;
  }
  async gravar(chave: string, valor: string): Promise<void> {
    this.dados.set(chave, valor);
  }
  async apagar(chave: string): Promise<void> {
    this.dados.delete(chave);
  }
}

export async function criarArmazenamento(): Promise<Armazenamento> {
  try {
    if (typeof indexedDB !== 'undefined') {
      const banco = await abrirIndexedDB();
      const armazenamento = new ArmazenamentoIndexedDB(banco);
      await armazenamento.ler('teste'); // confirma que leitura funciona (alguns navegadores bloqueiam)
      return armazenamento;
    }
  } catch {
    // segue para o próximo
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const chaveTeste = `${NOME_BANCO}:teste`;
      localStorage.setItem(chaveTeste, '1');
      localStorage.removeItem(chaveTeste);
      return new ArmazenamentoLocal();
    }
  } catch {
    // segue para memória
  }
  return new ArmazenamentoMemoria();
}
