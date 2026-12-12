/** Monta o contexto real do jogo (tabelas, economia, calendário) para os testes. */
import { carregarEconomia } from '../../src/app/economia';
import { carregarLegislacao } from '../../src/app/legislacao';
import { REGRAS_EXPEDIENTE } from '../../src/core/config/jogo';
import { reaisParaCentavos } from '../../src/core/dinheiro/dinheiro';
import { abrirEmpresa } from '../../src/core/empresa/empresa';
import type { ContextoEmpresa, DadosEmpresa } from '../../src/core/empresa/tipos';
import { criarEstadoInicial, type EstadoJogo } from '../../src/core/estado/estado';
import { Calendario } from '../../src/core/tempo/calendario';

const legislacao = carregarLegislacao();
export const calendario = new Calendario(legislacao.feriados, REGRAS_EXPEDIENTE);
export const contexto: ContextoEmpresa = { calendario, legislacao: legislacao.empresa, economia: carregarEconomia() };

/** Empresa padrão dos testes: São Paulo, capital de R$ 100.000, pró-labore de um salário mínimo. */
export function dadosDeExemplo(parcial: Partial<DadosEmpresa> = {}): DadosEmpresa {
  return {
    razaoSocial: 'Pixel Sistemas Ltda.',
    nomeFantasia: 'Pixel',
    segmento: 'desenvolvimento_software',
    naturezaJuridica: 'slu',
    cidade: 'sao_paulo',
    logotipo: { simbolo: 'chaves', cor: 'verde' },
    capitalInicial: reaisParaCentavos('100000.00'),
    objetivo: 'primeiro_ano_no_azul',
    proLabore: reaisParaCentavos('1621.00'),
    ...parcial,
  };
}

export function estadoComEmpresa(seed = 1, dados = dadosDeExemplo()): EstadoJogo {
  const estado = criarEstadoInicial(seed);
  return { ...estado, empresa: abrirEmpresa(dados, estado.tempo.data, contexto) };
}
