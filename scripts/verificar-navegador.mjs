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
  conferir(await pagina.locator('canvas').first().isVisible(), 'o canvas do jogo aparece');
  conferir((await pagina.locator('.relogio .data').textContent())?.includes('2026'), 'a barra superior mostra a data do jogo');
  conferir((await pagina.locator('.rodape').textContent())?.includes('Simulação educativa'), 'o aviso de simulação educativa aparece');

  // Criação da empresa: a tela aparece e o relógio espera.
  conferir(await pagina.locator('.tela-criacao').isVisible(), 'jogo novo abre a tela de criação da empresa');
  conferir((await estado()).tempo.fracaoDia === 0, 'o relógio fica parado até a empresa existir');
  await pagina.locator('.cartao-criacao').screenshot({ path: join(pastaCapturas, '1-criacao.png') });
  await pagina.click('text=Abrir a empresa');
  conferir((await pagina.locator('.erro-campo').count()) > 0 && (await estado()).empresa === null, 'sem nome, a empresa não abre e os erros aparecem');
  await pagina.getByLabel('Razão social').fill('Pixel Sistemas Ltda.');
  await pagina.getByLabel('Nome fantasia').fill('Pixel');
  await pagina.click('button[title=Foguete]');
  await pagina.click('[aria-label=roxo]');
  await pagina.locator('.campo-dinheiro input').fill('3.000,00');
  conferir((await pagina.locator('.calculo-pro-labore').first().textContent())?.includes('R$ 2.670,00'), 'o pró-labore mostra INSS e líquido na hora (R$ 3.000 → R$ 2.670)');
  await pagina.click('text=Abrir a empresa');
  await pagina.waitForTimeout(800);
  const criada = await estado();
  conferir(criada.empresa?.dados.nomeFantasia === 'Pixel' && criada.empresa.saldo === 9_820_000, 'a empresa é criada com o capital menos a abertura (R$ 98.200,00)');
  conferir((await pagina.locator('.marca').textContent())?.includes('Pixel'), 'a barra superior mostra o nome e o saldo da empresa');
  conferir(criada.tempo.fracaoDia > 0, 'o relógio anda depois da criação');
  await pagina.screenshot({ path: join(pastaCapturas, '2-escritorio.png') });

  // O jogador começa diante do próprio computador, que abre o painel da empresa.
  conferir((await instantaneo()).dica === 'Seu computador', 'o computador do dono está ao alcance no início');
  await pagina.keyboard.press('e');
  await pagina.waitForTimeout(200);
  let i = await instantaneo();
  conferir(i.interacao === 'Seu computador' && i.velocidade === 0 && (await pagina.locator('.dialogo.painel').isVisible()), 'E abre o painel da empresa e pausa o jogo');
  await pagina.click('role=tab[name="Contas"]');
  conferir((await pagina.locator('.conteudo-painel tbody tr').count()) >= 6, 'o painel lista as contas a pagar do mês');
  await pagina.screenshot({ path: join(pastaCapturas, '3-painel.png') });
  await pagina.keyboard.press('Escape');
  await pagina.waitForTimeout(200);
  i = await instantaneo();
  conferir(i.interacao === null && i.velocidade !== 0, 'Esc fecha o painel e o tempo volta a andar');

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
  await pagina.screenshot({ path: join(pastaCapturas, '4-andando.png') });

  // Fechamento do mês: avança o tempo até 1º de fevereiro.
  await pagina.evaluate(() => {
    const c = window.__simulador;
    for (let n = 0; n < 5000 && !c.obterInstantaneo().fechamento; n++) c.passo(250);
  });
  await pagina.waitForTimeout(300);
  conferir(await pagina.locator('text=Fechamento de 01/2026').isVisible(), 'na virada do mês aparece o fechamento de janeiro');
  const fev = await estado();
  conferir(fev.empresa.saldo === 9_820_000 - 267_000, 'em janeiro saiu só o pró-labore líquido (R$ 2.670,00)');
  await pagina.screenshot({ path: join(pastaCapturas, '5-fechamento.png') });
  await pagina.click('text=Continuar');
  conferir((await instantaneo()).velocidade === 4, 'Continuar fecha o resumo e o jogo segue');

  // Clientes: um pedido de orçamento chega, o jogador atende na recepção e fecha contrato.
  const comPedido = await pagina.evaluate(() => {
    const c = window.__simulador;
    for (let n = 0; n < 5000 && c.obterEstado().empresa.comercial.oportunidades.length === 0; n++) {
      if (c.obterInstantaneo().fechamento) c.fecharFechamento();
      c.passo(250);
    }
    return c.obterEstado().empresa.comercial.oportunidades.length;
  });
  conferir(comPedido > 0, 'clientes pedem orçamento com o passar dos dias');
  await pagina.evaluate(() =>
    window.__simulador.abrirInteracao({ id: 'recepcao', titulo: 'Recepção', texto: '', acao: 'clientes' }),
  );
  await pagina.waitForTimeout(200);
  conferir(
    (await pagina.locator('role=tab[name="Clientes"]').getAttribute('aria-selected')) === 'true' &&
      (await pagina.locator('.cartao-proposta').count()) > 0,
    'a recepção abre a aba Clientes com o pedido de orçamento',
  );
  await pagina.locator('.dialogo.painel').screenshot({ path: join(pastaCapturas, '6-pedido.png') });
  const pedido = (await estado()).empresa.comercial.oportunidades[0];
  await pagina.locator('.cartao-proposta .botao-aceitar').first().click();
  await pagina.waitForTimeout(200);
  const contratado = (await estado()).empresa.comercial;
  conferir(
    contratado.projetos.length === 1 && contratado.projetos[0].valor === pedido.valorSugerido,
    'aceitar o pedido cria o projeto pelo valor sugerido',
  );
  conferir(await pagina.locator('.aviso-ok').isVisible(), 'a interface confirma o contrato fechado');
  await pagina.keyboard.press('Escape');
  await pagina.evaluate(() => {
    const c = window.__simulador;
    const alvo = c.obterEstado().tempo.data;
    for (let n = 0; n < 5000; n++) {
      if (c.obterInstantaneo().fechamento) c.fecharFechamento();
      const p = c.obterEstado().empresa.comercial.projetos[0];
      if (p.minutosFeitos >= 900 || c.obterEstado().tempo.data > alvo.replace(/-\d\d$/, '-28')) break;
      c.passo(250);
    }
  });
  conferir((await estado()).empresa.comercial.projetos[0].minutosFeitos > 0, 'o dono trabalha no projeto nos dias de expediente');
  await pagina.evaluate(() =>
    window.__simulador.abrirInteracao({ id: 'recepcao', titulo: 'Recepção', texto: '', acao: 'clientes' }),
  );
  await pagina.waitForTimeout(200);
  conferir(await pagina.locator('.progresso-projeto').first().isVisible(), 'a aba Clientes mostra o progresso do projeto');
  await pagina.locator('.dialogo.painel').screenshot({ path: join(pastaCapturas, '7-projeto.png') });
  await pagina.click('role=tab[name="Impostos"]');
  conferir((await pagina.locator('.conteudo-painel').textContent())?.includes('Fator R'), 'a aba Impostos explica o Simples e o Fator R');
  await pagina.locator('.dialogo.painel').screenshot({ path: join(pastaCapturas, '8-impostos.png') });
  await pagina.keyboard.press('Escape');
  await pagina.waitForTimeout(200);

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
  conferir(recarregado.empresa?.dados.nomeFantasia === 'Pixel' && recarregado.empresa.extrato.length >= salvo.empresa.extrato.length, 'a empresa e o extrato sobrevivem a recarregar a página');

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
  conferir(novo.empresa === null && (await pagina.locator('.tela-criacao').isVisible()), 'Novo jogo volta para a criação da empresa');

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
