/**
 * Mapa do escritório inicial. Sem dependência do Phaser, para poder ser
 * validado em testes.
 *
 * Cada caractere é um tile de TAMANHO_TILE pixels do mundo. As regras de cada
 * caractere (sólido, interativo) ficam em TIPOS_DE_TILE; a aparência em pixel
 * art fica em src/mundo/pixelart/escritorio.ts.
 */

export const TAMANHO_TILE = 32;

export interface TipoTile {
  nome: string;
  solido: boolean;
  interativo?: { titulo: string; texto: string };
}

export const TIPOS_DE_TILE: Record<string, TipoTile> = {
  '#': { nome: 'parede', solido: true },
  '.': { nome: 'piso', solido: false },
  ',': { nome: 'piso da sala', solido: false },
  ';': { nome: 'piso da copa', solido: false },
  x: { nome: 'piso do banheiro', solido: false },
  '=': { nome: 'porta', solido: false },
  j: { nome: 'ponto inicial', solido: false },
  m: { nome: 'mesa', solido: true },
  n: { nome: 'mesa', solido: true },
  c: {
    nome: 'estação de trabalho',
    solido: true,
    interativo: {
      titulo: 'Estação de trabalho vazia',
      texto: 'Esta mesa ainda não tem ninguém. Ela será ocupada quando você contratar funcionários (Fase 4).',
    },
  },
  C: {
    nome: 'computador do dono',
    solido: true,
    interativo: {
      titulo: 'Seu computador',
      texto:
        'Daqui você vai administrar a empresa: cadastro, recrutamento, folha de pagamento e finanças. Os painéis de gestão chegam a partir da Fase 3.',
    },
  },
  r: {
    nome: 'recepção',
    solido: true,
    interativo: {
      titulo: 'Recepção',
      texto: 'Candidatos, clientes e fornecedores serão atendidos aqui (Fases 4 e 7).',
    },
  },
  k: {
    nome: 'cafeteira',
    solido: true,
    interativo: {
      titulo: 'Cafeteira',
      texto: 'Café passado na hora. Mais adiante, a copa será o lugar onde a equipe descansa.',
    },
  },
  g: { nome: 'geladeira', solido: true },
  M: { nome: 'mesa de reunião', solido: true },
  t: {
    nome: 'quadro branco',
    solido: true,
    interativo: {
      titulo: 'Quadro branco',
      texto: 'Aqui serão planejados os projetos dos clientes (Fase 7).',
    },
  },
  a: {
    nome: 'arquivo',
    solido: true,
    interativo: {
      titulo: 'Arquivo',
      texto: 'Pastas com os documentos da empresa: contrato social, CNPJ, alvarás. Disponível a partir da Fase 3.',
    },
  },
  p: { nome: 'planta', solido: true },
  P: { nome: 'planta', solido: true },
  s: { nome: 'sofá', solido: true },
  T: { nome: 'mesa da copa', solido: true },
  v: { nome: 'vaso sanitário', solido: true },
  E: {
    nome: 'porta de entrada',
    solido: true,
    interativo: {
      titulo: 'Porta de entrada',
      texto: 'Lá fora fica a rua. Por esta porta vão chegar candidatos, clientes e fornecedores.',
    },
  },
};

/**
 * 30 × 20 tiles. Ambientes: sala do dono (sup. esquerda), sala de reunião
 * (sup. direita), área aberta com estações (centro), copa (inf. esquerda),
 * banheiro (inf. direita) e recepção junto à entrada (inferior).
 */
export const MAPA_ESCRITORIO: readonly string[] = [
  '##############################',
  '#a,,,,P#............#,t,,,,,P#',
  '#,,,,,,#............#,,,,,,,,#',
  '#,nnC,,#..mcm..mcm..#,,MMMM,,#',
  '#,,,j,,#............#,,MMMM,,#',
  '#,,,,,,#..mcm..mcm..#,,,,,,,,#',
  '#,s,,,,#............#P,,,,,,,#',
  '####=###............####=#####',
  '#............................#',
  '#..mcm..mcm..mcm..mcm....p...#',
  '#............................#',
  '####=###.....................#',
  '#k;;;;g#.....................#',
  '#;;;;;;#..............##=#####',
  '#;;TT;;#...mcm...mcm..#xxxxxx#',
  '#;;TT;;#..............#xxxxxx#',
  '#;;;;;;#..............#xxxxxx#',
  '#p;;;;;#.....rrr......#xxxxvx#',
  '#;;;;;;#..............#xxxxxx#',
  '##############EE##############',
];

export function tipoEm(mapa: readonly string[], coluna: number, linha: number): TipoTile | undefined {
  const caractere = mapa[linha]?.[coluna];
  return caractere === undefined ? undefined : TIPOS_DE_TILE[caractere];
}

export function pontoInicial(mapa: readonly string[]): { coluna: number; linha: number } {
  for (let linha = 0; linha < mapa.length; linha++) {
    const coluna = mapa[linha]!.indexOf('j');
    if (coluna >= 0) return { coluna, linha };
  }
  throw new Error('Mapa sem ponto inicial "j"');
}
