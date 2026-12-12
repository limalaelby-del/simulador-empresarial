import { describe, expect, it } from 'vitest';
import { criarEstadoInicial, VERSAO_SAVE_ATUAL } from '../../src/core/estado/estado';
import { carregarSave, serializarSave } from '../../src/core/estado/save';

describe('save', () => {
  it('estado inicial começa em 01/01/2026, velocidade 1x, sem posição', () => {
    const estado = criarEstadoInicial(99);
    expect(estado.versaoSave).toBe(VERSAO_SAVE_ATUAL);
    expect(estado.tempo).toEqual({ data: '2026-01-01', fracaoDia: 0, velocidade: 1 });
    expect(estado.mundo.jogador).toBeNull();
    expect(estado.seed).toBe(99);
  });

  it('salvar e carregar devolve o mesmo estado', () => {
    const estado = {
      ...criarEstadoInicial(7),
      tempo: { data: '2026-03-10', fracaoDia: 0.42, velocidade: 2 as const },
      mundo: { jogador: { x: 150.5, y: 140, direcao: 'esquerda' as const } },
    };
    const r = carregarSave(serializarSave(estado));
    expect(r).toEqual({ ok: true, estado });
  });

  it('recusa JSON quebrado sem lançar exceção', () => {
    expect(carregarSave('{ quebrado')).toEqual({ ok: false, erro: 'o arquivo de save não é um JSON válido' });
  });

  it('recusa save de versão mais nova', () => {
    const texto = JSON.stringify({ ...criarEstadoInicial(1), versaoSave: VERSAO_SAVE_ATUAL + 1 });
    const r = carregarSave(texto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/versão mais nova/);
  });

  it.each([
    ['data inválida', (e: Record<string, any>) => ({ ...e, tempo: { ...e.tempo, data: '2026-02-30' } })],
    ['velocidade inválida', (e: Record<string, any>) => ({ ...e, tempo: { ...e.tempo, velocidade: 3 } })],
    ['fração fora do intervalo', (e: Record<string, any>) => ({ ...e, tempo: { ...e.tempo, fracaoDia: 1 } })],
    ['posição inválida', (e: Record<string, any>) => ({ ...e, mundo: { jogador: { x: 'a', y: 1, direcao: 'cima' } } })],
    ['direção inválida', (e: Record<string, any>) => ({ ...e, mundo: { jogador: { x: 1, y: 1, direcao: 'norte' } } })],
    ['sem versão', (e: Record<string, any>) => ({ ...e, versaoSave: undefined })],
  ])('recusa save com %s', (_nome, alterar) => {
    const texto = JSON.stringify(alterar(criarEstadoInicial(1) as unknown as Record<string, any>));
    expect(carregarSave(texto).ok).toBe(false);
  });
});
