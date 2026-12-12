import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = join(__dirname, '..');

function arquivosTs(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    return statSync(caminho).isDirectory() ? arquivosTs(caminho) : /\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

describe('arquitetura (D-003)', () => {
  it('o núcleo (src/core) não depende de Phaser, React, navegador nem dos arquivos de dados', () => {
    const proibidos = [
      /from ['"]phaser['"]/,
      /from ['"]react/,
      /from ['"][^'"]*\/(app|ui|mundo|persistencia)\//,
      /from ['"][^'"]*data\/(legislacao|economia|segmentos)/,
      /\b(window|document|localStorage|indexedDB|requestAnimationFrame)\b/,
      /\bnew Date\(|Date\.now\(|Math\.random\(/,
    ];
    const violacoes: string[] = [];
    for (const arquivo of arquivosTs(join(RAIZ, 'src/core'))) {
      const codigo = readFileSync(arquivo, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const padrao of proibidos) {
        if (padrao.test(codigo)) violacoes.push(`${relative(RAIZ, arquivo)}: ${padrao}`);
      }
    }
    expect(violacoes).toEqual([]);
  });

  it('nenhum valor legal fica no código: os JSON legais só são importados em src/app/legislacao.ts', () => {
    const importadores = arquivosTs(join(RAIZ, 'src'))
      .filter((arquivo) => /from ['"][^'"]*data\/legislacao/.test(readFileSync(arquivo, 'utf8')))
      .map((arquivo) => relative(RAIZ, arquivo));
    expect(importadores).toEqual(['src/app/legislacao.ts']);
  });
});
