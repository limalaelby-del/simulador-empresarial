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
**Fase 1 · Resolvida**

- O código fica em `limalaelby-del/simulador-empresarial`, no GitHub.
- Cada fase é desenvolvida num branch próprio (ex.: `claude/fase-2`). Quando a fase é aprovada, o branch é incorporado ao `main`.

---

## D-014 · Phaser 3.90 (e não Phaser 4)
**Fase 2 · Registro**

- A tecnologia aprovada foi o Phaser 3. A versão usada é a 3.90.0, a última da linha 3.
- O Phaser 4 já foi lançado. Por enquanto seguimos no 3, que é estável e tem muito material de referência. A migração pode ser avaliada na Fase 10.
- **Consequência:** como só `src/mundo/` importa Phaser (D-003), uma troca futura de versão fica restrita a essa pasta.

## D-015 · "Dia de expediente" é diferente de "dia útil" legal
**Fase 2 · Aprovada**

- O relógio do escritório usa **dia de expediente**: segunda a sexta, sem feriado. É ele que define se o dia dura 15 s ou 3 s.
- Prazos legais usam regras próprias. Por exemplo, para o pagamento do salário até o 5º dia útil, o sábado conta como dia útil. Essas funções serão criadas na Fase 5, com testes, e não podem reaproveitar o "dia de expediente".

## D-016 · Datas móveis no calendário do jogo
**Fase 2 · Proposta**

- Sexta-feira da Paixão: **sem expediente**. É feriado religioso definido por lei municipal, mas adotado na prática em todo o país.
- Carnaval e Corpus Christi: **com expediente**, por serem pontos facultativos.
- A regra fica em `src/core/config/jogo.ts` (`REGRAS_EXPEDIENTE`). As datas e os tipos vêm de `data/legislacao/feriados_nacionais.json`.
- Feriados estaduais e municipais da cidade escolhida ficam para versões futuras.

## D-017 · Relógio exibido no horário do expediente
**Fase 2 · Aprovada (horário alterado pela D-021)**

- Cada dia do jogo é exibido como um expediente de 08:00 a 17:36 (antes, 08:00 a 18:00), em passos de 10 minutos. O horário vem da escala da empresa (D-021). Fins de semana e feriados usam a mesma escala, mas passam 5 vezes mais rápido.
- Se o jogador sai da aba, o relógio para: só avança enquanto a página está visível, com no máximo 250 ms processados por quadro.

## D-018 · Colisão própria em grade (sem o motor de física do Phaser)
**Fase 2 · Aprovada**

- A colisão do personagem com paredes e móveis é uma função pura (`src/mundo/fisica.ts`) sobre a grade do mapa, testada sem navegador.
- **Motivo:** é simples, determinística e testável. A física Arcade do Phaser seria excessiva para um escritório em grade.
- **Consequência:** NPCs (Fase 9) vão usar a mesma função e a mesma grade para achar caminhos.

## D-019 · Salvamento: quando acontece
**Fase 2 · Aprovada**

- O jogo salva: ao começar cada novo dia do jogo, ao mudar a velocidade, a cada 5 s se o personagem se moveu, e ao esconder ou fechar a página.
- A pausa automática (janela aberta) não é gravada como pausa: ao recarregar, o jogo volta na velocidade que o jogador tinha escolhido.
- Um save que não abre é guardado como cópia (`autosave-corrompido`), e o jogo avisa e começa um jogo novo. Ele nunca é apagado em silêncio.

## D-020 · Pixel art própria, guardada como dados
**Fase 2 · Proposta (pedido do jogador)**

- O jogador pediu um visual em pixel art no estilo das referências enviadas (personagens chibi de escritório), com personagens próprios.
- Em vez de placeholders geométricos ou de um pacote de terceiros, a arte é desenhada pixel a pixel e guardada em `assets/pixelart/*.json` (grades de letras e paletas). O código só pinta esses dados; ele não "inventa" formas.
- Isso ajusta a regra da seção 12 do GAME_DESIGN.md ("não desenhar sprites complexos por código"). Os sprites são pequenos (16x16 e 16x24), ficam em arquivos de dados editáveis e têm testes de formato e de cor.
- Personagens são modulares (penteado, corpo, pele, cabelo, roupa, calça, óculos). Isso prepara os NPCs da Fase 9.
- A interface usa a fonte Pixelify Sans (licença OFL 1.1), registrada em docs/ASSETS.md.
- **Consequência:** na Fase 10, dá para manter esta arte ou trocá-la por um pacote licenciado sem mexer na lógica do jogo.

## D-021 · Escala 5x2 de 42h e nova jornada legal
**Fase 2 · Aprovada (pedido do jogador)**

- A empresa trabalha de segunda a sexta, das 08:00 às 17:36, com 1h12 de almoço (12:00 às 13:12). São 8h24 por dia e 42h por semana.
- O jogador pediu o fim do expediente às 17:36 por causa da nova escala 5x2. Com 1h12 de almoço, o horário fecha exatamente nas 42h da primeira etapa da nova jornada.
- A escala é escolha da empresa e fica em `src/core/config/jogo.ts` (`ESCALA_DA_EMPRESA`). Os limites legais ficam em `data/legislacao/jornada.json`, por vigência:
  - até 15/12/2026: 44h semanais e 1 dia de descanso;
  - de 16/12/2026 a 15/12/2027: 42h e 2 dias de descanso (fim da escala 6x1);
  - a partir de 16/12/2027: 40h.
  - Fonte: Emenda Constitucional nº 141/2026, segundo notícias da imprensa. As datas foram estimadas a partir da promulgação em outubro de 2026. Tudo está marcado como **A VALIDAR**.
- O bloco "jornada" saiu de `clt.json` e foi para `jornada.json`, porque mudou de valor em datas diferentes das outras regras da CLT.
- `src/core/trabalho/escala.ts` confere a escala contra a lei: horas por semana, dias de descanso, almoço entre 1h e 2h, e se passa de 8h por dia (o que exige acordo de compensação).
- O relógio mostra "Horário de almoço" na barra superior.
- **Consequência:** em dezembro de 2027 o limite cai para 40h, e a escala atual passa a gerar 2h extras por semana. A folha (Fase 5) e os funcionários (Fase 9) vão precisar tratar isso: pagar as horas extras ou mudar a escala.
