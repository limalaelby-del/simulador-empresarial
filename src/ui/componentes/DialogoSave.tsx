import { useEffect, useRef, useState } from 'react';
import { ControladorJogo, type EscolhaDeSave, type EstadoNuvem, type ResumoDeSave } from '../../app/controlador';
import { formatarCurta } from '../../core/datas/data';
import { formatarReais } from '../../core/dinheiro/dinheiro';
import type { TipoArmazenamento } from '../../persistencia/armazenamento';
import { codificarSave, decodificarSave } from '../../persistencia/codigoSave';

interface Props {
  controlador: ControladorJogo;
  nuvem: EstadoNuvem;
  tipoArmazenamento: TipoArmazenamento;
  aoFechar: () => void;
}

function hora(data: Date): string {
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function textoDaSituacao(nuvem: EstadoNuvem, tipo: TipoArmazenamento): { titulo: string; texto: string; ok: boolean } {
  const local =
    tipo === 'memoria'
      ? 'Este navegador não deixa salvar: o progresso se perde ao fechar a página.'
      : 'O jogo continua salvo neste navegador.';
  switch (nuvem.situacao) {
    case 'ativa':
      return {
        titulo: 'Salvo na sua conta Claude',
        texto: `Entre com a mesma conta em outro computador ou no celular e o jogo continua de onde parou.${
          nuvem.salvaEm ? ` Último envio às ${hora(nuvem.salvaEm)}.` : ''
        }`,
        ok: true,
      };
    case 'conectando':
      return { titulo: 'Conectando à sua conta Claude…', texto: local, ok: false };
    case 'sem_permissao':
      return {
        titulo: 'Salvo só neste navegador',
        texto: `Quem abre o jogo pelo link compartilhado não pode salvar na conta: só o dono do jogo e editores convidados. ${local} Para jogar em outro aparelho, use o código abaixo.`,
        ok: false,
      };
    case 'erro':
      return {
        titulo: 'Não foi possível salvar na conta agora',
        texto: `${nuvem.mensagem ? `${nuvem.mensagem} ` : ''}${local} O envio é tentado de novo no próximo salvamento.`,
        ok: false,
      };
    case 'indisponivel':
    default:
      return {
        titulo: 'Salvo só neste navegador',
        texto: `O save na conta funciona quando o jogo é aberto no Claude, com a conta conectada. ${local} Para jogar em outro aparelho, use o código abaixo.`,
        ok: false,
      };
  }
}

export function DescricaoDoSave({ resumo }: { resumo: ResumoDeSave }) {
  return (
    <ul className="descricao-save">
      <li>
        <strong>{resumo.empresa ?? 'Nenhuma empresa ainda'}</strong>
      </li>
      <li>Data no jogo: {formatarCurta(resumo.dataDoJogo)}</li>
      {resumo.saldo !== null && <li>Saldo: {formatarReais(resumo.saldo)}</li>}
      {resumo.salvoEm && (
        <li>
          Salvo em {new Date(resumo.salvoEm).toLocaleDateString('pt-BR')} às {hora(new Date(resumo.salvoEm))}
        </li>
      )}
    </ul>
  );
}

export function DialogoSave({ controlador, nuvem, tipoArmazenamento, aoFechar }: Props) {
  const fechar = useRef<HTMLButtonElement>(null);
  useEffect(() => fechar.current?.focus(), []);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [colado, setColado] = useState('');
  const [lido, setLido] = useState<{ texto: string; resumo: ResumoDeSave } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const areaCodigo = useRef<HTMLTextAreaElement>(null);
  const situacao = textoDaSituacao(nuvem, tipoArmazenamento);

  const gerar = async () => {
    setCodigo(await codificarSave(controlador.textoDoSave()));
    setCopiado(false);
  };
  const copiar = async () => {
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
    } catch {
      // Sem acesso à área de transferência: seleciona o texto para o jogador copiar.
      areaCodigo.current?.select();
    }
  };
  const ler = async () => {
    setErro(null);
    setLido(null);
    try {
      const texto = await decodificarSave(colado);
      const resumo = ControladorJogo.resumirSave(texto, null);
      if (!resumo) throw new Error('O código abriu, mas o save não é válido para esta versão do jogo.');
      setLido({ texto, resumo });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };
  const carregar = async () => {
    if (!lido) return;
    await controlador.substituirSave(lido.texto, new Date().toISOString());
    window.location.reload();
  };

  return (
    <div className="fundo-dialogo fundo-tela" onClick={aoFechar}>
      <div className="dialogo dialogo-save" role="dialog" aria-modal="true" aria-labelledby="titulo-save" onClick={(e) => e.stopPropagation()}>
        <h2 id="titulo-save">Jogo salvo</h2>
        <div className={`situacao-save ${situacao.ok ? 'ok' : ''}`}>
          <strong>{situacao.titulo}</strong>
          <p>{situacao.texto}</p>
        </div>

        <h3>Levar o jogo para outro aparelho</h3>
        <p className="nota">Gere o código, copie e guarde (num e-mail para você mesmo, por exemplo). No outro aparelho, cole em “Carregar um código”.</p>
        {codigo === null ? (
          <button type="button" className="botao" onClick={() => void gerar()}>
            Gerar código do save
          </button>
        ) : (
          <>
            <textarea ref={areaCodigo} className="codigo-save" readOnly value={codigo} aria-label="Código do save" onFocus={(e) => e.currentTarget.select()} />
            <div className="acoes-proposta">
              <button type="button" className="botao" onClick={() => void copiar()}>
                Copiar código
              </button>
              {copiado && <span className="aviso-ok">Copiado!</span>}
            </div>
          </>
        )}

        <h3>Carregar um código</h3>
        <textarea
          className="codigo-save"
          value={colado}
          placeholder="Cole aqui o código (começa com SE1:)"
          aria-label="Código para carregar"
          onChange={(e) => {
            setColado(e.target.value);
            setLido(null);
            setErro(null);
          }}
        />
        {erro && <p className="erro-campo">{erro}</p>}
        {lido ? (
          <div className="confirmar-carga">
            <p>Este é o jogo do código:</p>
            <DescricaoDoSave resumo={lido.resumo} />
            <p className="atencao">O jogo deste navegador será substituído por ele.</p>
            <button type="button" className="botao botao-perigo" onClick={() => void carregar()}>
              Substituir e carregar
            </button>
          </div>
        ) : (
          <button type="button" className="botao" disabled={colado.trim() === ''} onClick={() => void ler()}>
            Ler código
          </button>
        )}

        <div className="rodape-dialogo acoes">
          <button ref={fechar} type="button" onClick={aoFechar}>
            Fechar <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

export function DialogoEscolhaSave({ escolha }: { escolha: EscolhaDeSave }) {
  const [decidindo, setDecidindo] = useState(false);
  return (
    <div className="fundo-dialogo fundo-tela">
      <div className="dialogo dialogo-save" role="alertdialog" aria-modal="true" aria-labelledby="titulo-escolha">
        <h2 id="titulo-escolha">Qual jogo continuar?</h2>
        <p>A sua conta Claude tem um jogo diferente do que está neste navegador. O que você não escolher será substituído.</p>
        <div className="opcoes-save">
          <div className="cartao-proposta">
            <small>Na sua conta Claude</small>
            <DescricaoDoSave resumo={escolha.daConta} />
            <button
              type="button"
              className="botao botao-aceitar"
              disabled={decidindo}
              onClick={() => {
                setDecidindo(true);
                escolha.continuarDaConta();
              }}
            >
              Continuar este
            </button>
          </div>
          <div className="cartao-proposta">
            <small>Neste navegador</small>
            <DescricaoDoSave resumo={escolha.desteNavegador} />
            <button
              type="button"
              className="botao"
              disabled={decidindo}
              onClick={() => {
                setDecidindo(true);
                escolha.continuarDesteNavegador();
              }}
            >
              Continuar este
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
