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
| 3. Criação e administração da empresa | Em revisão (branch `claude/fase-3`) |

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
| E | Interagir com o objeto destacado (no seu computador: painel da empresa) / fechar a janela |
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
data/economia/     valores de equilíbrio do jogo (cidades, despesas, opções de início)
data/segmentos/    segmentos de atuação (CNAE, MEI, Simples)
src/core/          núcleo da simulação: TypeScript puro, sem tela
src/app/           controlador: liga o núcleo à interface e ao mundo
src/persistencia/  salvamento no navegador (IndexedDB)
src/mundo/         Phaser: mapa, personagem, colisão
src/ui/            React: barra superior, janelas, rodapé
tests/             testes automatizados (Vitest)
docs/              decisões, legislação e assets
```
