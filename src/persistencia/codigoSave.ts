/**
 * Save compactado em texto (D-038): usado na conta Claude (o banco aceita
 * documentos de até 256 KiB) e no "código do save" que o jogador copia
 * para levar o jogo a outro aparelho.
 *
 * Formato do código: prefixo + base64. "SE1:" = JSON compactado com gzip;
 * "SE0:" = JSON sem compactação (navegadores sem CompressionStream).
 */

const PREFIXO_GZIP = 'SE1:';
const PREFIXO_TEXTO = 'SE0:';

function paraBase64(bytes: Uint8Array): string {
  let binario = '';
  const bloco = 0x8000;
  for (let i = 0; i < bytes.length; i += bloco) {
    binario += String.fromCharCode(...bytes.subarray(i, i + bloco));
  }
  return btoa(binario);
}

function deBase64(texto: string): Uint8Array {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

async function transformar(bytes: Uint8Array, fluxo: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const saida = new Blob([bytes as BlobPart]).stream().pipeThrough(fluxo);
  return new Uint8Array(await new Response(saida).arrayBuffer());
}

export function compactacaoDisponivel(): boolean {
  return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
}

/** Texto do save → código ("SE1:..." ou "SE0:..."). */
export async function codificarSave(texto: string): Promise<string> {
  const bytes = new TextEncoder().encode(texto);
  if (!compactacaoDisponivel()) return PREFIXO_TEXTO + paraBase64(bytes);
  return PREFIXO_GZIP + paraBase64(await transformar(bytes, new CompressionStream('gzip')));
}

/** Código → texto do save. Aceita espaços e quebras de linha no meio (vindos de cópia). */
export async function decodificarSave(codigo: string): Promise<string> {
  const limpo = codigo.replace(/\s+/g, '');
  const prefixo = limpo.slice(0, 4);
  if (prefixo !== PREFIXO_GZIP && prefixo !== PREFIXO_TEXTO) {
    throw new Error('Isso não parece um código de save deste jogo (ele começa com "SE1:").');
  }
  let bytes: Uint8Array;
  try {
    bytes = deBase64(limpo.slice(4));
  } catch {
    throw new Error('O código está incompleto ou foi alterado. Copie de novo, do começo ao fim.');
  }
  if (prefixo === PREFIXO_GZIP) {
    if (!compactacaoDisponivel()) throw new Error('Este navegador não consegue abrir códigos compactados.');
    try {
      bytes = await transformar(bytes, new DecompressionStream('gzip'));
    } catch {
      throw new Error('O código está incompleto ou foi alterado. Copie de novo, do começo ao fim.');
    }
  }
  return new TextDecoder().decode(bytes);
}
