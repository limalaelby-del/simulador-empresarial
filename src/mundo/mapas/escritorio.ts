/**
 * Mapa do escritório inicial (placeholder). Sem dependência do Phaser, para
 * poder ser validado em testes.
 *
 * Cada caractere é um tile de TAMANHO_TILE pixels. Legenda em TIPOS_DE_TILE.
 */

export const TAMANHO_TILE = 32;

export interface TipoTile {
  nome: string;
  solido: boolean;
  /** Cor do placeholder (formato 0xRRGGBB). */
  cor: number;
  /** Cor do piso desenhado por baixo de objetos. */
  piso?: number;
  interativo?: { titulo: string; texto: string };
}

const PISO = 0xd9cdb6;
const PISO_SALA = 0xc9d6df;
const PISO_COPA = 0xe6dccb;

export const TIPOS_DE_TILE: Record<string, TipoTile> = {
  '#': { nome: 'parede', solido: true, cor: 0x4a4e69 },
  '.': { nome: 'piso', solido: false, cor: PISO },
  ',': { nome: 'piso da sala', solido: false, cor: PISO_SALA },
  ';': { nome: 'piso da copa', solido: false, cor: PISO_COPA },
  '=': { nome: 'porta', solido: false, cor: 0x9a8c98 },
  j: { nome: 'ponto inicial', solido: false, cor: PISO_SALA },
  m: { nome: 'mesa', solido: true, cor: 0x8d6e63, piso: PISO },
  n: { nome: 'mesa', solido: true, cor: 0x8d6e63, piso: PISO_SALA },
  c: {
    nome: 'estação de trabalho',
    solido: true,
    cor: 0x37474f,
    piso: PISO,
    interativo: {
      titulo: 'Estação de trabalho vazia',
      texto: 'Esta mesa ainda não tem ninguém. Ela será ocupada quando você contratar funcionários (Fase 4).',
    },
  },
  C: {
    nome: 'computador do dono',
    solido: true,
    cor: 0x1e88e5,
    piso: PISO_SALA,
    interativo: {
      titulo: 'Seu computador',
      texto:
        'Daqui você vai administrar a empresa: cadastro, recrutamento, folha de pagamento e finanças. Os painéis de gestão chegam a partir da Fase 3.',
    },
  },
  r: {
    nome: 'recepção',
    solido: true,
    cor: 0x6d4c41,
    piso: PISO,
    interativo: {
      titulo: 'Recepção',
      texto: 'Candidatos, clientes e fornecedores serão atendidos aqui (Fases 4 e 7).',
    },
  },
  k: {
    nome: 'cafeteira',
    solido: true,
    cor: 0x5d4037,
    piso: PISO_COPA,
    interativo: {
      titulo: 'Cafeteira',
      texto: 'Café passado na hora. Mais adiante, a copa será o lugar onde a equipe descansa.',
    },
  },
  g: { nome: 'geladeira', solido: true, cor: 0xeceff1, piso: PISO_COPA },
  M: { nome: 'mesa de reunião', solido: true, cor: 0x795548, piso: PISO_SALA },
  t: {
    nome: 'quadro branco',
    solido: true,
    cor: 0xfafafa,
    piso: PISO_SALA,
    interativo: {
      titulo: 'Quadro branco',
      texto: 'Aqui serão planejados os projetos dos clientes (Fase 7).',
    },
  },
  a: {
    nome: 'arquivo',
    solido: true,
    cor: 0x78909c,
    piso: PISO_SALA,
    interativo: {
      titulo: 'Arquivo',
      texto: 'Pastas com os documentos da empresa: contrato social, CNPJ, alvarás. Disponível a partir da Fase 3.',
    },
  },
  p: { nome: 'planta', solido: true, cor: 0x43a047, piso: PISO },
  P: { nome: 'planta', solido: true, cor: 0x43a047, piso: PISO_SALA },
  s: { nome: 'sofá', solido: true, cor: 0xad1457, piso: PISO_SALA },
  T: { nome: 'mesa da copa', solido: true, cor: 0xa1887f, piso: PISO_COPA },
  v: { nome: 'vaso sanitário', solido: true, cor: 0xffffff, piso: PISO_SALA },
  E: {
    nome: 'porta de entrada',
    solido: true,
    cor: 0x9a8c98,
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
  '#;;TT;;#...mcm...mcm..#,,,,,,#',
  '#;;TT;;#..............#,,,,,,#',
  '#;;;;;;#..............#,,,,,,#',
  '#p;;;;;#.....rrr......#,,,,vP#',
  '#;;;;;;#..............#,,,,,,#',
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
