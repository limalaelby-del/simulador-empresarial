# Decisões técnicas

Registro das decisões importantes do projeto: o que foi decidido, por quê e o que isso implica.

---

## D-001 · Segmento da V1: Desenvolvimento de software
**Fase 1 · Aprovada**

- A empresa da V1 atua com desenvolvimento de software sob encomenda (CNAE de referência 6201-5/01).
- **Motivo:** o Fator R do Simples Nacional (Anexo III ou V) vira uma decisão estratégica real, e projetos medidos em horas de trabalho são simples de simular.
- **Consequência:** a definição do segmento fica em `data/segmentos/`. Novos segmentos entram como novos arquivos de dados, sem mudar o núcleo.

## D-002 · Tecnologia: TypeScript + Phaser 3 + React + Vite + Vitest
**Fase 1 · Aprovada**

- Phaser 3 desenha o mundo (mapa, personagens, câmera). React desenha os painéis de gestão sobre o canvas. Vite faz o build e o servidor de desenvolvimento. Vitest roda os testes.
- **Motivo:** metade do jogo é interface de gestão (tabelas, formulários, relatórios), onde React é muito superior. O jogo roda no navegador sem instalação, e TypeScript reduz erros nos cálculos.
- **Consequência:** uma versão desktop futura pode empacotar o mesmo código (Tauri ou Electron).

## D-003 · Arquitetura em três camadas com núcleo puro
**Fase 1 · Aprovada**

- `src/core/` contém a simulação inteira em TypeScript puro, sem importar Phaser, React ou APIs do navegador.
- `src/app/` expõe comandos e consultas. `src/mundo/` (Phaser) e `src/ui/` (React) só conversam com o núcleo por essa camada.
- **Motivo:** permite testar 100% da lógica sem tela, simular anos inteiros em testes e trocar a apresentação sem tocar nas regras.
- **Consequência:** a regra será checada no lint, com importações proibidas de `phaser`, `react` e `window` dentro de `src/core/`.

## D-004 · Dinheiro em centavos inteiros
**Fase 1 · Aprovada**

- Todo valor monetário no núcleo é um inteiro em centavos. Nenhum cálculo usa ponto flutuante para dinheiro.
- Alíquotas e coeficientes são convertidos a partir de strings decimais exatas. O arredondamento é sempre explícito, com a regra documentada no cálculo.
- **A definir na Fase 5:** a representação interna de alíquotas com muitas casas (ex.: 0,133145) e a regra de arredondamento de cada tributo.

## D-005 · Tabelas legais em JSON versionado por vigência
**Fase 1 · Aprovada**

- Os arquivos ficam em `data/legislacao/`, um por assunto. Cada um tem `status` (`A VALIDAR` ou `VALIDADO`), `vigencias[]` com `inicio`, `fim` e `fonte`.
- Valores monetários e alíquotas são **strings decimais** (ex.: `"1621.00"`, `"7.5"`), legíveis para conferência humana e sem imprecisão de ponto flutuante.
- O núcleo escolhe a vigência pela data da competência. Quando a lei mudar, basta acrescentar uma vigência nova.
- O carregador valida a estrutura ao iniciar o jogo. Se houver tabela `A VALIDAR`, a interface mostra um aviso.
- As pendências de validação estão em `docs/LEGISLACAO.md`.

## D-006 · O jogo começa em 01/01/2026
**Fase 1 · Proposta**

- **Motivo:** é o período coberto pelas tabelas legais disponíveis.
- **Consequência:** ao chegar a uma data sem vigência cadastrada, o jogo usa a última vigência conhecida e avisa que a tabela está desatualizada. Ele não inventa valores.

## D-007 · Ritmo: 1 mês de jogo ≈ 6 minutos na velocidade 1x
**Fase 1 · Aprovada**

- O dia útil dura cerca de 15 s. Fim de semana e feriado passam rápido, cerca de 3 s cada. Num mês típico (22 dias úteis + 8 não úteis) isso dá cerca de 5,9 min.
- Velocidades de 1x, 2x e 4x, mais pausa.
- **Pausa automática** em decisões importantes: candidato respondeu à proposta, pedido de demissão, caixa insuficiente para um vencimento, fechamento do mês.
- **Consequência:** os valores ficam em configuração e serão ajustados no balanceamento (Fase 10).

## D-008 · Pró-labore do dono desde o início
**Fase 1 · Aprovada**

- O sócio recebe pró-labore desde o primeiro mês, com retenção de 11% de INSS e IRRF pela tabela progressiva. A CPP patronal de 20% já está no DAS.
- O valor mínimo é um salário mínimo e o jogador pode alterá-lo.
- **Consequência:** o pró-labore entra na folha do Fator R. Aumentá-lo pode mudar a empresa do Anexo V para o III, e isso é ensinado no jogo.

## D-009 · Aleatoriedade com seed controlável
**Fase 1 · Aprovada**

- Um único gerador pseudoaleatório com seed fica no estado salvo e é usado apenas para candidatos, clientes e eventos.
- Cálculos financeiros e legais nunca usam aleatoriedade.
- **Consequência:** mesma seed e mesmas ações produzem o mesmo jogo, o que permite reproduzir bugs e escrever testes de simulação longa.

## D-010 · Persistência: IndexedDB com versão e migrações
**Fase 1 · Aprovada**

- O estado completo é um JSON com `versaoSave`. O salvamento automático acontece a cada dia de jogo e após ações importantes.
- Cada mudança de formato ganha uma migração (`v1 → v2 …`), para saves antigos continuarem abrindo.
- Há exportar e importar save como arquivo, para backup.

## D-011 · Folha provisória na Fase 4
**Fase 1 · Proposta**

- Na Fase 4 já é possível contratar, mas a folha real só chega na Fase 5. Até lá, o salário bruto é debitado como "folha provisória", com marcação visível na interface.
- **Consequência:** a Fase 5 substitui o cálculo sem mudar a contratação.

## D-012 · Vencimentos corrigidos em relação ao plano inicial
**Fase 1 · Registro**

- O plano da Fase 1 citava "dia 7: FGTS". Desde o FGTS Digital (Lei nº 14.438/2022), o depósito vence no **dia 20** do mês seguinte, junto do DAS. Isso fica pendente de validação em `docs/LEGISLACAO.md`.

## D-013 · Repositório do código
**Fase 1 · Pendente**

- Aguardando a definição do repositório GitHub para salvar o projeto.
