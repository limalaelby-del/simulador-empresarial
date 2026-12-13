/**
 * Carrega e valida as tabelas legais de data/legislacao/ uma única vez.
 * Camada de aplicação: o núcleo recebe as tabelas prontas.
 */

import { validarTabelaLegal, type StatusTabela, type TabelaLegal } from '../core/legislacao/tabelas';
import type { VigenciaFeriados } from '../core/tempo/calendario';
import type { VigenciaJornada } from '../core/trabalho/escala';
import type { LegislacaoEmpresa, VigenciaNaturezas } from '../core/empresa/tipos';
import type { VigenciaInss, VigenciaIrrf, VigenciaSalarioMinimo } from '../core/tributos/proLabore';
import type { VigenciaSimples } from '../core/tributos/simples';
import type { VigenciaClt, VigenciaFgts } from '../core/tributos/folha';

import salarioMinimo from '../../data/legislacao/salario_minimo.json';
import inss from '../../data/legislacao/inss.json';
import irrf from '../../data/legislacao/irrf.json';
import fgts from '../../data/legislacao/fgts.json';
import simplesNacional from '../../data/legislacao/simples_nacional.json';
import clt from '../../data/legislacao/clt.json';
import feriadosNacionais from '../../data/legislacao/feriados_nacionais.json';
import jornada from '../../data/legislacao/jornada.json';
import naturezasJuridicas from '../../data/legislacao/naturezas_juridicas.json';

const BRUTAS: Record<string, unknown> = {
  salario_minimo: salarioMinimo,
  inss,
  irrf,
  fgts,
  simples_nacional: simplesNacional,
  clt,
  feriados_nacionais: feriadosNacionais,
  jornada,
  naturezas_juridicas: naturezasJuridicas,
};

export interface Legislacao {
  feriados: TabelaLegal<VigenciaFeriados>;
  jornada: TabelaLegal<VigenciaJornada>;
  /** Tabelas usadas pela empresa (pró-labore, tipos de empresa, Simples Nacional). */
  empresa: LegislacaoEmpresa;
  /** Todas as tabelas validadas, para consulta de status. */
  todas: Record<string, TabelaLegal>;
}

export function carregarLegislacao(): Legislacao {
  const todas: Record<string, TabelaLegal> = {};
  for (const [nome, dados] of Object.entries(BRUTAS)) {
    todas[nome] = validarTabelaLegal(dados, nome);
  }
  return {
    feriados: todas.feriados_nacionais as TabelaLegal<VigenciaFeriados>,
    jornada: todas.jornada as TabelaLegal<VigenciaJornada>,
    empresa: {
      inss: todas.inss as TabelaLegal<VigenciaInss>,
      irrf: todas.irrf as TabelaLegal<VigenciaIrrf>,
      salarioMinimo: todas.salario_minimo as TabelaLegal<VigenciaSalarioMinimo>,
      naturezas: todas.naturezas_juridicas as TabelaLegal<VigenciaNaturezas>,
      simples: todas.simples_nacional as TabelaLegal<VigenciaSimples>,
      fgts: todas.fgts as TabelaLegal<VigenciaFgts>,
      clt: todas.clt as TabelaLegal<VigenciaClt>,
      jornada: todas.jornada as TabelaLegal<VigenciaJornada>,
    },
    todas,
  };
}

export function tabelasComStatus(legislacao: Legislacao, status: StatusTabela): string[] {
  return Object.values(legislacao.todas)
    .filter((t) => t.status === status)
    .map((t) => t.tabela);
}
