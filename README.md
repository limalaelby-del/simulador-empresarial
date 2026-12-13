# Simulador Empresarial Brasileiro

Simulador de empreendedorismo em pixel art 2D, ambientado no Brasil, com folha de pagamento CLT e Simples Nacional.

> **Simulação educativa:** não substitui contador ou advogado.

- Design do jogo: [GAME_DESIGN.md](GAME_DESIGN.md)
- Decisões técnicas: [docs/DECISOES.md](docs/DECISOES.md)
- Tabelas legais e o que falta validar: [docs/LEGISLACAO.md](docs/LEGISLACAO.md)

## Situação

| Fase | Status |
|---|---|
| 1. Planejamento e arquitetura | Concluída |
| 2. Ambiente visual e movimentação (pixel art própria) | Concluída |
| 3. Criação e administração da empresa, com clientes e projetos simples | Concluída |
| 4. Equipe: vagas, candidatos, entrevistas, contratação, folha básica e desligamento | Concluída |
| 5. Folha e legislação trabalhista: férias, 13º, faltas, horas extras, VT, experiência, pedido de demissão e acordo | Aguardando aprovação |

## Como rodar no seu computador

É preciso ter o [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
npm install
npm run dev
```

Depois abra o endereço que aparecer no terminal (normalmente http://localhost:5173).

## Controles

| Tecla | Ação |
|---|---|
| W A S D ou setas | Andar |
| E | Interagir com o objeto destacado (seu computador: painel da empresa; recepção: clientes; mesas: equipe) / fechar a janela |
| Esc | Fechar a janela |
| Espaço | Pausar / continuar |
| 1, 2, 3 | Velocidade 1x, 2x, 4x |

## Tempo no jogo

- A empresa trabalha de segunda a sexta, das 08:00 às 17:36, com almoço das 12:00 às 13:12. São 42h por semana, na escala 5x2 (D-021).
- Na velocidade 1x, um dia de trabalho dura 15 segundos. Fins de semana e feriados passam mais rápido.

## Empresa

- Num jogo novo, você abre a empresa: nome, logotipo, tipo, cidade, capital, pró-labore e objetivo.
- No seu computador (sala do dono) fica o painel: saldo, contas a pagar, extrato e dados da empresa.
- As contas são pagas automaticamente no vencimento. No começo de cada mês aparece o fechamento do mês anterior.
- Clientes pedem orçamento de tempos em tempos. Na recepção você aceita, faz uma contraproposta ou recusa. Pedir mais do que o cliente aceita pagar faz ele desistir.
- Você trabalha 5 horas por dia de expediente nos projetos, primeiro no de prazo mais curto. A equipe soma horas a isso. Entregar no prazo aumenta a reputação, que traz mais clientes e projetos maiores.
- Cada parcela vira uma nota fiscal. O dinheiro entra quando o cliente paga (alguns atrasam). As notas do mês formam a receita do Simples Nacional: o DAS é calculado no fechamento do mês (Anexo III ou V, conforme o Fator R) e vence no dia 20 do mês seguinte. A aba Impostos mostra o cálculo.

## Equipe

- Nas mesas do escritório (ou na aba Equipe do painel) você publica vagas de desenvolvedor(a): júnior, pleno ou sênior, com o salário que quiser. O anúncio custa R$ 300,00.
- Os currículos chegam nos dias de expediente. Quanto mais experiência, maior a pretensão salarial e maior a produção.
- Entreviste (até 3 perguntas por entrevista, com uma segunda entrevista possível). As respostas dão pistas de técnica, comportamento e interesse.
- Faça uma proposta: o candidato aceita, pede um pouco mais ou recusa. Quem demora a receber resposta desiste.
- O contratado aparece na mesa a partir do dia útil seguinte e começa em adaptação (60% da produção nos 10 primeiros dias).
- A aba Equipe mostra quanto cada um custa de verdade (salário, descontos, FGTS e provisões) e a última folha. Salários vencem no 5º dia útil do mês seguinte; FGTS e o DARF do INSS e do IRRF retidos, no dia 20.
- **Desligar:** em cada funcionário, "Desligar…" mostra quanto custa cada forma de desligamento, com as verbas da rescisão:
  - sem justa causa com aviso indenizado (sai no dia);
  - sem justa causa com aviso trabalhado (trabalha mais 30 dias com 2 h a menos por dia);
  - justa causa, que só é possível com falta grave comprovada (CLT, art. 482) e por isso aparece indisponível.

  A rescisão e o FGTS (com a multa de 40%) vencem em até 10 dias. O termo fica na seção Desligamentos.
- **Experiência:** todo contratado começa com 45 dias de experiência, prorrogados sozinhos por mais 45. Nesse tempo, dá para encerrar antes (pagando metade dos dias que faltavam) ou não continuar no término (sem aviso e sem multa).
- **Férias:** depois de 12 meses de casa, a aba Férias marca as férias com 30 dias de aviso (até 3 partes, com venda de até 1/3). O recibo aparece antes de confirmar e é pago 2 dias antes do início. Férias fora do prazo saem em dobro.
- **13º:** 1ª parcela até 30/11 (metade, sem descontos) e 2ª até 20/12 (com INSS e IRRF), com a tabela na aba Equipe.
- **Faltas e atrasos:** acontecem de vez em quando e descontam na folha (a falta leva junto o domingo). Dá para advertir, suspender ou relevar. Depois de uma suspensão, uma nova falta permite a justa causa por desídia.
- **Horas extras:** escolha de 0 a 2 h por dia para a equipe, com 50% a mais e o reflexo no repouso. A aba mostra o custo estimado do mês.
- **Vale-transporte:** comprado no início do mês para quem gasta com passagem mais de 6% do salário; esse valor sai da folha.
- **Salário e propostas de fora:** quem ganha abaixo do mercado pode receber proposta de outra empresa. Cubra (vira aumento) ou deixe sair. Também dá para dar aumento a qualquer momento.
- **Acordo:** em "Desligar…", proponha o acordo (metade do aviso, multa de 20% e saque de 80% do FGTS); o funcionário pode recusar.

## Salvamento

- O jogo salva sozinho neste navegador. O botão "Salvo às HH:MM" no alto da tela abre a janela do save.
- **Na sua conta Claude:** quem abre o jogo no Claude, com a conta conectada e permissão para editar a página, tem o save guardado também na conta. Ele aparece como "Salvo às HH:MM na conta". Ao abrir em outro aparelho com a mesma conta, o jogo continua de onde parou. Se os dois saves divergirem, o jogo pergunta qual continuar.
- **Quem abre pelo link público** só tem o save do navegador: o Claude não deixa visitantes gravarem na página.
- **Código do save:** na mesma janela, "Gerar código" cria um texto (começa com `SE1:`) que leva o jogo para qualquer aparelho. É só colar em "Carregar um código" no outro navegador. Ao carregar, o código substitui o jogo daquele navegador.

## Comandos de desenvolvimento

| Comando | O que faz |
|---|---|
| `npm test` | Roda os testes automatizados |
| `npm run typecheck` | Confere os tipos do TypeScript |
| `npm run build` | Gera a versão final em `dist/` |
| `npm run verificar` | Abre o jogo num navegador automático e confere as mecânicas (requer Playwright instalado no ambiente) |

## Estrutura

```
data/legislacao/   tabelas legais em JSON (com vigência, fonte e status)
data/economia/     valores de equilíbrio do jogo (cidades, despesas, opções de início, clientes e projetos)
data/segmentos/    segmentos de atuação (CNAE, MEI, Simples)
src/core/          núcleo da simulação: TypeScript puro, sem tela
src/app/           controlador: liga o núcleo à interface e ao mundo
src/persistencia/  salvamento no navegador (IndexedDB)
src/mundo/         Phaser: mapa, personagem, colisão
src/ui/            React: barra superior, janelas, rodapé
tests/             testes automatizados (Vitest)
docs/              decisões, legislação e assets
```
