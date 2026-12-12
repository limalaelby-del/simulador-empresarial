/**
 * Verificação automática no navegador: confirma que o jogo abre e que as
 * mecânicas da fase funcionam de ponta a ponta.
 *
 * Uso: npm run build && npm run verificar [-- pasta-das-capturas]
 * Requer Playwright com Chromium instalado no ambiente (não é dependência do projeto).
 */

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// require: usa o Playwright instalado no ambiente, mesmo fora das dependências do projeto.
const { chromium } = createRequire(import.meta.url)('playwright');

const PORTA = 4317;
const URL = `http://localhost:${PORTA}/`;
const pastaCapturas = process.argv[2] ?? join(tmpdir(), 'simulador-verificacao');
mkdirSync(pastaCapturas, { recursive: true });

const falhas = [];
function conferir(condicao, mensagem) {
  console.log(`${condicao ? '✔' : '✘'} ${mensagem}`);
  if (!condicao) falhas.push(mensagem);
}

// Roda o Vite direto pelo Node (sem npx), para que encerrar o processo encerre o servidor de fato.
const servidor = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORTA), '--strictPort'], {
  stdio: 'pipe',
});
await new Promise((resolve, reject) => {
  const limite = setTimeout(() => reject(new Error('o servidor não subiu a tempo')), 20_000);
  servidor.stdout.on('data', (d) => {
    if (String(d).includes(String(PORTA))) {
      clearTimeout(limite);
      resolve();
    }
  });
  servidor.on('exit', (codigo) => reject(new Error(`o servidor encerrou (código ${codigo})`)));
});

const navegador = await chromium.launch();
try {
  const pagina = await navegador.newPage({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 2 });
  const errosConsole = [];
  pagina.on('console', (m) => m.type() === 'error' && errosConsole.push(m.text()));
  pagina.on('pageerror', (e) => errosConsole.push(String(e)));

  const estado = () => pagina.evaluate(() => window.__simulador.obterEstado());
  const instantaneo = () =>
    pagina.evaluate(() => {
      const i = window.__simulador.obterInstantaneo();
      return { dica: i.dica?.titulo ?? null, interacao: i.interacao?.titulo ?? null, velocidade: i.tempo.velocidade };
    });

  await pagina.goto(URL);
  await pagina.waitForSelector('canvas', { timeout: 15_000 });
  await pagina.waitForTimeout(1500);
  conferir(await pagina.locator('canvas').isVisible(), 'o canvas do jogo aparece');
  conferir((await pagina.locator('.relogio .data').textContent())?.includes('2026'), 'a barra superior mostra a data do jogo');
  conferir((await pagina.locator('.rodape').textContent())?.includes('Simulação educativa'), 'o aviso de simulação educativa aparece');
  await pagina.screenshot({ path: join(pastaCapturas, '1-inicio.png') });

  const inicio = await estado();
  conferir(inicio.tempo.fracaoDia > 0, 'o relógio está andando');

  // O jogador começa diante do próprio computador.
  conferir((await instantaneo()).dica === 'Seu computador', 'o computador do dono está ao alcance no início');
  await pagina.keyboard.press('e');
  await pagina.waitForTimeout(200);
  let i = await instantaneo();
  conferir(i.interacao === 'Seu computador' && i.velocidade === 0, 'E abre a interação e pausa o jogo');
  await pagina.screenshot({ path: join(pastaCapturas, '2-interacao.png') });
  await pagina.keyboard.press('Escape');
  await pagina.waitForTimeout(200);
  i = await instantaneo();
  conferir(i.interacao === null && i.velocidade !== 0, 'Esc fecha a interação e o tempo volta a andar');

  // Andar: sai da sala do dono pela porta (para baixo).
  const antes = (await estado()).mundo.jogador;
  await pagina.keyboard.down('s');
  await pagina.waitForTimeout(1200);
  await pagina.keyboard.up('s');
  const depois = (await estado()).mundo.jogador;
  conferir(depois.y > antes.y && depois.direcao === 'baixo', 'S move o personagem para baixo');
  await pagina.keyboard.down('ArrowRight');
  await pagina.waitForTimeout(800);
  await pagina.keyboard.up('ArrowRight');
  const direita = (await estado()).mundo.jogador;
  conferir(direita.x > depois.x, 'seta para a direita move o personagem');

  // Velocidade e pausa pelo teclado.
  await pagina.keyboard.press('3');
  conferir((await instantaneo()).velocidade === 4, 'tecla 3 muda para 4x');
  await pagina.keyboard.press('Space');
  conferir((await instantaneo()).velocidade === 0, 'Espaço pausa');
  await pagina.keyboard.press('Space');
  conferir((await instantaneo()).velocidade === 4, 'Espaço retoma na última velocidade');
  await pagina.screenshot({ path: join(pastaCapturas, '3-andando.png') });

  // Salvamento automático: espera o salvamento periódico e recarrega.
  await pagina.waitForTimeout(6000);
  const salvo = await estado();
  await pagina.reload();
  await pagina.waitForSelector('canvas');
  await pagina.waitForTimeout(800);
  const recarregado = await estado();
  conferir(
    Math.abs(recarregado.mundo.jogador.x - salvo.mundo.jogador.x) < 1 &&
      Math.abs(recarregado.mundo.jogador.y - salvo.mundo.jogador.y) < 1,
    'a posição do personagem sobrevive a recarregar a página',
  );
  conferir(recarregado.tempo.data >= salvo.tempo.data && recarregado.tempo.velocidade === 4, 'a data e a velocidade sobrevivem a recarregar a página');

  // Novo jogo: confirmação dentro do jogo, depois volta ao início.
  await pagina.click('text=Novo jogo');
  conferir(await pagina.locator('[role=alertdialog]').isVisible(), 'Novo jogo pede confirmação dentro do jogo');
  await pagina.click('text=Cancelar');
  conferir((await pagina.locator('[role=alertdialog]').count()) === 0, 'Cancelar fecha a confirmação sem apagar nada');
  await pagina.click('text=Novo jogo');
  await Promise.all([pagina.waitForEvent('load'), pagina.click('text=Apagar e começar de novo')]);
  await pagina.waitForSelector('canvas');
  await pagina.waitForTimeout(500);
  const novo = await estado();
  conferir(novo.tempo.data === '2026-01-01' && novo.seed !== recarregado.seed, 'Novo jogo recomeça em 01/01/2026 com outra seed');
  conferir((await instantaneo()).dica === 'Seu computador', 'Novo jogo devolve o personagem ao ponto inicial');

  conferir(errosConsole.length === 0, `nenhum erro no console${errosConsole.length ? `: ${errosConsole.join(' | ')}` : ''}`);
  console.log(`\nCapturas em ${pastaCapturas}`);
} finally {
  await navegador.close();
  servidor.kill();
}

if (falhas.length > 0) {
  console.error(`\n${falhas.length} verificação(ões) falharam.`);
  process.exit(1);
}
console.log('\nTudo certo: o jogo abre e as mecânicas da fase funcionam.');
