import { useMemo, useState, type FormEvent } from 'react';
import { formatarCurta, type DataISO } from '../../core/datas/data';
import { formatarReais, lerReaisDigitados, reaisParaCentavos } from '../../core/dinheiro/dinheiro';
import {
  calcularProLaboreEm,
  custoMensalFixo,
  despesasFixasDaCidade,
  mesesDeFolego,
  salarioMinimoEm,
  validarDadosEmpresa,
  type ErrosEmpresa,
} from '../../core/empresa/empresa';
import type { ContextoEmpresa, DadosEmpresa } from '../../core/empresa/tipos';
import { vigenciaEm } from '../../core/legislacao/tabelas';
import { Logotipo } from '../componentes/Logotipo';

interface Props {
  contexto: ContextoEmpresa;
  data: DataISO;
  aoCriar: (dados: DadosEmpresa) => void;
}

const NOMES_SIMBOLOS: Record<string, string> = {
  chaves: 'Chaves',
  foguete: 'Foguete',
  raio: 'Raio',
  folha: 'Folha',
  estrela: 'Estrela',
  cubo: 'Cubo',
  engrenagem: 'Engrenagem',
  coracao: 'Coração',
};

function formatarParaCampo(centavos: number): string {
  return formatarReais(centavos).replace('R$ ', '');
}

export function TelaCriacaoEmpresa({ contexto, data, aoCriar }: Props) {
  const { economia } = contexto;
  const tipos = vigenciaEm(contexto.legislacao.naturezas, data).vigencia.tipos;
  const segmento = economia.segmentos.find((s) => s.disponivel)!;
  const minimo = salarioMinimoEm(data, contexto);
  const capitalPadrao = economia.inicial.capitais[1] ?? economia.inicial.capitais[0]!;

  const [dados, setDados] = useState<DadosEmpresa>(() => ({
    razaoSocial: '',
    nomeFantasia: '',
    segmento: segmento.segmento,
    naturezaJuridica: tipos[0]!.codigo,
    cidade: economia.cidades[0]!.id,
    logotipo: { simbolo: economia.inicial.logotipos.simbolos[0]!, cor: economia.inicial.logotipos.cores[0]!.id },
    capitalInicial: reaisParaCentavos(capitalPadrao.valor),
    objetivo: economia.inicial.objetivos[0]!.id,
    proLabore: minimo,
  }));
  const [textoProLabore, setTextoProLabore] = useState(formatarParaCampo(minimo));
  const [erros, setErros] = useState<ErrosEmpresa>({});
  const [tentou, setTentou] = useState(false);

  const alterar = <K extends keyof DadosEmpresa>(campo: K, valor: DadosEmpresa[K]) => {
    const novos = { ...dados, [campo]: valor };
    setDados(novos);
    if (tentou) setErros(validarDadosEmpresa(novos, data, contexto));
  };

  const corHex = economia.inicial.logotipos.cores.find((c) => c.id === dados.logotipo.cor)?.hex ?? '#888888';
  const despesas = useMemo(() => despesasFixasDaCidade(dados.cidade, contexto), [dados.cidade, contexto]);
  const proLaboreValido = dados.proLabore >= minimo;
  const calculo = proLaboreValido ? calcularProLaboreEm(dados.proLabore, data, contexto) : null;
  const custoMensal = custoMensalFixo(dados.cidade, Math.max(dados.proLabore, minimo), contexto);
  const abertura = reaisParaCentavos(economia.inicial.custos_de_abertura.valor);
  const folego = mesesDeFolego(dados.capitalInicial - abertura, custoMensal);

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    setTentou(true);
    const encontrados = validarDadosEmpresa(dados, data, contexto);
    setErros(encontrados);
    if (Object.keys(encontrados).length === 0) aoCriar(dados);
  };

  const erro = (campo: keyof DadosEmpresa) =>
    erros[campo] ? (
      <p className="erro-campo" role="alert">
        {erros[campo]}
      </p>
    ) : null;

  return (
    <div className="tela-criacao">
      <form className="cartao-criacao" onSubmit={enviar} noValidate>
        <header className="cabecalho-criacao">
          <Logotipo simbolo={dados.logotipo.simbolo} cor={corHex} tamanho={60} />
          <div>
            <h1>Abra a sua empresa</h1>
            <p>Escolha como a empresa começa. O jogo começa em {formatarCurta(data)}.</p>
          </div>
        </header>

        <section>
          <h2>1. Nome</h2>
          <div className="campos-lado">
            <label>
              Razão social
              <input
                value={dados.razaoSocial}
                maxLength={60}
                placeholder="Ex.: Pixel Sistemas Ltda."
                onChange={(e) => alterar('razaoSocial', e.target.value)}
              />
              <small>O nome oficial, que aparece no CNPJ e nos contratos.</small>
              {erro('razaoSocial')}
            </label>
            <label>
              Nome fantasia
              <input
                value={dados.nomeFantasia}
                maxLength={60}
                placeholder="Ex.: Pixel"
                onChange={(e) => alterar('nomeFantasia', e.target.value)}
              />
              <small>O nome que os clientes conhecem.</small>
              {erro('nomeFantasia')}
            </label>
          </div>
        </section>

        <section>
          <h2>2. Logotipo</h2>
          <div className="grade-simbolos" role="radiogroup" aria-label="Símbolo do logotipo">
            {economia.inicial.logotipos.simbolos.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={dados.logotipo.simbolo === s}
                className={`opcao-simbolo ${dados.logotipo.simbolo === s ? 'escolhida' : ''}`}
                onClick={() => alterar('logotipo', { ...dados.logotipo, simbolo: s })}
                title={NOMES_SIMBOLOS[s] ?? s}
              >
                <Logotipo simbolo={s} cor={corHex} tamanho={36} titulo={NOMES_SIMBOLOS[s]} />
              </button>
            ))}
          </div>
          <div className="cores" role="radiogroup" aria-label="Cor do logotipo">
            {economia.inicial.logotipos.cores.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={dados.logotipo.cor === c.id}
                aria-label={c.id}
                className={`opcao-cor ${dados.logotipo.cor === c.id ? 'escolhida' : ''}`}
                style={{ background: c.hex }}
                onClick={() => alterar('logotipo', { ...dados.logotipo, cor: c.id })}
              />
            ))}
          </div>
        </section>

        <section>
          <h2>3. Tipo de empresa</h2>
          <div className="opcoes-cartao">
            {tipos.map((t) => (
              <button
                key={t.codigo}
                type="button"
                className={`opcao ${dados.naturezaJuridica === t.codigo ? 'escolhida' : ''}`}
                aria-pressed={dados.naturezaJuridica === t.codigo}
                onClick={() => alterar('naturezaJuridica', t.codigo)}
              >
                <strong>
                  {t.nome} ({t.sigla})
                </strong>
                <span>{t.resumo}</span>
                <small>Responsabilidade {t.responsabilidade}</small>
              </button>
            ))}
            <div className="opcao desabilitada" aria-disabled="true">
              <strong>Microempreendedor Individual (MEI)</strong>
              <span>{segmento.mei.motivo}</span>
              <small>Indisponível para este segmento</small>
            </div>
          </div>
          {erro('naturezaJuridica')}
        </section>

        <section>
          <h2>4. Segmento</h2>
          <div className="opcoes-cartao">
            <div className="opcao escolhida">
              <strong>{segmento.nome}</strong>
              <span>{segmento.descricao}</span>
              <small>
                CNAE {segmento.cnae.codigo} · Simples Nacional
              </small>
            </div>
          </div>
          <p className="nota">Em versões futuras: {segmento.outros_segmentos_planejados.join(', ')}.</p>
        </section>

        <section>
          <h2>5. Cidade</h2>
          <label>
            Onde fica o escritório
            <select value={dados.cidade} onChange={(e) => alterar('cidade', e.target.value)}>
              {economia.cidades.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} ({c.uf})
                </option>
              ))}
            </select>
          </label>
          <p className="nota">
            {economia.inicial.sala.descricao} de {economia.inicial.sala.area_m2} m². O aluguel muda de cidade para cidade.
          </p>
          {erro('cidade')}
        </section>

        <section>
          <h2>6. Capital inicial</h2>
          <div className="opcoes-cartao tres">
            {economia.inicial.capitais.map((c) => {
              const valor = reaisParaCentavos(c.valor);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`opcao ${dados.capitalInicial === valor ? 'escolhida' : ''}`}
                  aria-pressed={dados.capitalInicial === valor}
                  onClick={() => alterar('capitalInicial', valor)}
                >
                  <strong>{formatarReais(valor)}</strong>
                  <span>{c.rotulo}</span>
                  <small>{c.descricao}</small>
                </button>
              );
            })}
          </div>
          {erro('capitalInicial')}
        </section>

        <section>
          <h2>7. Seu pró-labore</h2>
          <label className="campo-dinheiro">
            Quanto você tira por mês (bruto)
            <span className="entrada-reais">
              <span>R$</span>
              <input
                inputMode="decimal"
                value={textoProLabore}
                onChange={(e) => {
                  setTextoProLabore(e.target.value);
                  alterar('proLabore', lerReaisDigitados(e.target.value) ?? -1);
                }}
              />
            </span>
            <small>Mínimo de um salário mínimo ({formatarReais(minimo)}).</small>
          </label>
          {calculo && (
            <dl className="calculo-pro-labore">
              <dt>INSS retido (11%)</dt>
              <dd>− {formatarReais(calculo.inss)}</dd>
              <dt>IRRF</dt>
              <dd>− {formatarReais(calculo.irrf.imposto)}</dd>
              <dt>Você recebe</dt>
              <dd>
                <strong>{formatarReais(calculo.liquido)}</strong>
              </dd>
            </dl>
          )}
          {erro('proLabore')}
        </section>

        <section>
          <h2>8. Objetivo</h2>
          <div className="opcoes-cartao tres">
            {economia.inicial.objetivos.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`opcao ${dados.objetivo === o.id ? 'escolhida' : ''}`}
                aria-pressed={dados.objetivo === o.id}
                onClick={() => alterar('objetivo', o.id)}
              >
                <strong>{o.titulo}</strong>
                <span>{o.descricao}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="resumo-criacao">
          <h2>Custo mensal sem nenhum cliente</h2>
          <table>
            <tbody>
              {despesas.map((d) => (
                <tr key={d.id}>
                  <td>{d.descricao}</td>
                  <td>{formatarReais(d.valor)}</td>
                </tr>
              ))}
              <tr>
                <td>Pró-labore (bruto)</td>
                <td>{formatarReais(Math.max(dados.proLabore, minimo))}</td>
              </tr>
              <tr className="total">
                <td>Total por mês</td>
                <td>{formatarReais(custoMensal)}</td>
              </tr>
            </tbody>
          </table>
          <p>
            Depois de pagar a abertura ({formatarReais(abertura)}), o capital cobre cerca de{' '}
            <strong>{folego} {folego === 1 ? 'mês' : 'meses'}</strong> sem faturar.
          </p>
        </section>

        <footer className="rodape-criacao">
          {tentou && Object.keys(erros).length > 0 && <p className="erro-campo">Confira os campos marcados.</p>}
          <button type="submit" className="botao botao-primario">
            Abrir a empresa
          </button>
        </footer>
      </form>
    </div>
  );
}
