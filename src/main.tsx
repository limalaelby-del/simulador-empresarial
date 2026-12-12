import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CHAVE_SAVE, CHAVE_SAVE_CORROMPIDO, ControladorJogo } from './app/controlador';
import { carregarEconomia } from './app/economia';
import { carregarLegislacao } from './app/legislacao';
import type { ContextoEmpresa } from './core/empresa/tipos';
import { REGRAS_EXPEDIENTE } from './core/config/jogo';
import { criarEstadoInicial, type EstadoJogo } from './core/estado/estado';
import { carregarSave } from './core/estado/save';
import { Calendario } from './core/tempo/calendario';
import { criarArmazenamento } from './persistencia/armazenamento';
import { ligarSaveNaConta } from './app/saveNaConta';
import { App } from './ui/App';
import { ErroFatal } from './ui/componentes/ErroFatal';
import '@fontsource/pixelify-sans/latin-500.css';
import '@fontsource/pixelify-sans/latin-700.css';
import './ui/estilos/app.css';

function novaSeed(): number {
  const valores = new Uint32Array(1);
  crypto.getRandomValues(valores);
  return valores[0]!;
}

async function iniciar(): Promise<void> {
  const raiz = createRoot(document.getElementById('raiz')!);
  try {
    const legislacao = carregarLegislacao();
    const calendario = new Calendario(legislacao.feriados, REGRAS_EXPEDIENTE);
    const contexto: ContextoEmpresa = { calendario, legislacao: legislacao.empresa, economia: carregarEconomia() };
    const armazenamento = await criarArmazenamento();

    const avisos: string[] = [];
    const texto = await armazenamento.ler(CHAVE_SAVE);
    let estado: EstadoJogo | null = null;
    if (texto !== null) {
      const resultado = carregarSave(texto);
      if (resultado.ok) {
        estado = resultado.estado;
      } else {
        await armazenamento.gravar(CHAVE_SAVE_CORROMPIDO, texto);
        avisos.push(`Não foi possível abrir o jogo salvo (${resultado.erro}). Começamos um jogo novo; o save antigo foi guardado como cópia de segurança.`);
      }
    }
    if (armazenamento.tipo === 'memoria') {
      avisos.push('Este navegador não permite salvar dados. O progresso será perdido ao fechar a página.');
    }

    const controlador = new ControladorJogo(estado ?? criarEstadoInicial(novaSeed()), calendario, armazenamento, contexto);
    if (estado === null) await controlador.salvar();

    // Acesso para depuração e para o script de verificação automática.
    (window as unknown as { __simulador?: ControladorJogo }).__simulador = controlador;

    // Save na conta Claude (só quando o jogo roda dentro do Claude e o navegador guarda dados).
    const ligarConta = () => {
      if (armazenamento.tipo === 'memoria') controlador.definirEstadoNuvem({ situacao: 'indisponivel', salvaEm: null });
      else void ligarSaveNaConta(controlador, armazenamento);
    };

    raiz.render(
      <StrictMode>
        <App
          controlador={controlador}
          calendario={calendario}
          legislacao={legislacao}
          contexto={contexto}
          avisosIniciais={avisos}
        />
      </StrictMode>,
    );
    ligarConta();
  } catch (erro) {
    console.error(erro);
    raiz.render(<ErroFatal erro={erro} />);
  }
}

void iniciar();
