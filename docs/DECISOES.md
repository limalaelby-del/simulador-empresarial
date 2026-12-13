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
**Fase 2 · Aprovada**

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
**Fase 2 · Aprovada (pedido do jogador)**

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

---

## D-022 · Criação da empresa
**Fase 3 · Aprovada**

- Ao começar um jogo novo, o jogador abre a empresa e escolhe:
  - razão social e nome fantasia;
  - logotipo: 8 símbolos em pixel art e 6 cores;
  - tipo de empresa;
  - cidade;
  - capital inicial;
  - pró-labore;
  - objetivo.
- O relógio só começa a andar depois disso.
- **Tipos de empresa:** Sociedade Limitada Unipessoal (SLU) e Empresário Individual (EI).
  - A diferença está na responsabilidade: limitada ou ilimitada. Ela fica registrada agora e terá efeito quando existirem dívidas (etapa 6).
  - O MEI aparece bloqueado, porque desenvolvimento de software não é atividade permitida ao MEI (A VALIDAR).
  - A LTDA com sócios fica para o futuro.
  - Os tipos estão em `data/legislacao/naturezas_juridicas.json`.
- **Estrutura inicial:** uma sala comercial de 80 m² (o escritório do mapa). Escolher outro tamanho de sala fica para a etapa 8 (crescimento), quando o mapa puder mudar.
- **Capital inicial:** três opções (R$ 50 mil, R$ 100 mil e R$ 200 mil), que funcionam como níveis de dificuldade.
- **Objetivos:**
  - "Primeiro ano no azul", que já pode ser cumprido;
  - "Equipe de 10" e "Primeiro milhão", que avançam quando chegarem as contratações e os clientes.
- **Dados de equilíbrio:** cidades, aluguéis, despesas e opções de início ficam em `data/economia/`. São valores aproximados para o jogo, não dados oficiais. O segmento fica em `data/segmentos/` (D-001).

## D-023 · Contas em reais: BigInt e arredondamento meio para cima
**Fase 3 · Aprovada**

- Completa a D-004.
- Valores e alíquotas em texto ("7.5", "0.133145") viram frações exatas.
- As contas usam BigInt e arredondam ao centavo pela regra "meio para cima" (0,5 centavo vira 1 centavo), simétrica nos negativos.
- **A validar na etapa 5:** se algum tributo exige truncar em vez de arredondar.

## D-024 · Contas do mês, vencimentos e débito automático
**Fase 3 · Aprovada**

- No 1º dia de cada mês (e na abertura), o jogo gera as contas daquele mês (a competência).
- **Despesas fixas** (aluguel, condomínio e IPTU, contador, internet, energia):
  - se referem ao mês e vencem no mês seguinte, num dia fixo;
  - se o dia cair sem expediente bancário, o vencimento vai para o próximo dia útil.
- **Tributos** usam a regra da sua tabela (`regra_dia_nao_util`). INSS, IRRF e FGTS antecipam para o dia útil anterior; o DAS prorroga para o seguinte (A VALIDAR).
- **Pagamento:** as contas são pagas automaticamente no vencimento (débito automático). Pagar manualmente, atrasar com multa e juros e negociar fica para a etapa 6.
- **Saldo negativo:** a conta pode ficar negativa. O jogo avisa e pausa. Juros de cheque especial e empréstimo chegam na etapa 6.
- **Fechamento do mês:** no 1º dia do mês, o mês anterior é fechado (saldo inicial, entradas, saídas, saldo final). O jogo pausa e mostra o resumo (pausa automática da D-007).

## D-025 · Pró-labore: pagamento e recolhimento
**Fase 3 · Aprovada**

- O pró-labore é pago no último dia com expediente bancário do mês. Assim, a competência do INSS e o mês do pagamento (que define o IRRF) são o mesmo mês.
- A empresa retém 11% de INSS (até o teto) e o IRRF, que tem a redução da Lei 15.270/2025.
- Os dois são recolhidos num só DARF da DCTFWeb até o dia 20 do mês seguinte, antecipado se não for dia útil (A VALIDAR).
- Na contribuição patronal de 20% sobre o pró-labore, o Simples (Anexos III e V) já inclui a CPP no DAS. Sem faturamento, o DAS é zero, por isso ele ainda não aparece.
- Mudar o pró-labore vale para o mês atual se ele ainda não foi pago; senão, a partir do mês seguinte.
- **Calendários diferentes:**
  - "dia útil trabalhista": segunda a sábado, fora dos feriados. O sábado conta para o prazo de salário (IN SIT/MTb nº 1/1989).
  - "dia bancário": segunda a sexta, fora dos feriados e do Carnaval.

## D-026 · Save versão 2
**Fase 3 · Registro**

- O estado ganhou o bloco `empresa`. Saves da versão 1 são migrados com `empresa: null` e abrem na tela de criação, mantendo a data e a posição.

## D-027 · Clientes e projetos antecipados; o dono trabalha nos projetos
**Fase 3 · Aprovada (pedido do usuário)**

- Uma versão simples de clientes e projetos, prevista para a etapa 7, entrou na etapa 3. Sem ela a empresa só tinha despesas até a etapa 4 (contratações).
- O dono trabalha nos projetos: 5 horas por dia de expediente (o resto vai para administração e atendimento). O valor fica em `data/economia/comercial.json`.
- O trabalho de um dia é creditado na virada para o dia seguinte. Projeto aceito no dia só começa no dia seguinte, e o prazo também conta a partir dele.
- **Ordem de trabalho:** prazo mais curto primeiro (EDF). A mesma regra é usada na previsão de entrega mostrada na interface, por isso ela é exata enquanto nada mudar.
- Fornecedores, contratos recorrentes, multas contratuais e inadimplência real (cliente que não paga) ficam para a etapa 7.

## D-028 · Pedidos de orçamento, negociação e reputação
**Fase 3 · Aprovada**

- **Chegada de clientes:**
  - O primeiro chega 2 dias depois da abertura. Os seguintes chegam a cada 5 a 10 dias, multiplicados por (1,5 − reputação/100).
  - Só chegam em dia de expediente. Ficam no máximo 3 pedidos abertos, e cada um vale 10 dias.
- **Tipos de projeto:** site, loja virtual, sistema interno e aplicativo, cada um com faixa de horas, fator de prazo, peso e reputação mínima.
  - O prazo é horas ÷ 5 × fator.
  - Sistemas e aplicativos têm fator abaixo de 1, ou seja, não cabem no tempo do dono sozinho. Por isso só aparecem com reputação 65 e 80, quando já for possível contratar.
- **Preço:**
  - O valor sugerido é horas × R$ 150 × 0,85 a 1,00, arredondado a R$ 100.
  - O cliente tem um teto escondido de horas × R$ 150 × (1,00 a 1,35 + 0,4% por ponto de reputação acima de 50).
  - Contraproposta até o teto é aceita; acima dele, o cliente desiste. Não há segunda rodada.
- **Reputação** (0 a 100, começa em 50):
  - +4 por entrega no prazo;
  - −8 quando o prazo vence sem entrega (uma vez por projeto);
  - a parcela final do projeto atrasado sai com 10% de desconto.
- A aleatoriedade (tipo, horas, cliente, preço, condição, pontualidade) usa o gerador do save (D-009). Os cálculos de dinheiro e imposto não usam.
- **Equilíbrio conferido por simulação:** o dono sozinho, aceitando o que cabe no prazo, fecha o primeiro ano com o caixa estável ou um pouco maior (cerca de +R$ 30 mil em São Paulo, +R$ 55 mil em Goiânia, com capital de R$ 100 mil). Para crescer de verdade será preciso contratar.

## D-029 · Notas fiscais e recebimentos
**Fase 3 · Aprovada**

- Cada parcela vira uma nota fiscal de serviço, emitida no momento da parcela: na assinatura (entrada) ou na entrega.
- **Condições de pagamento:**
  - 50% na assinatura (vence em 5 dias) e 50% na entrega (vence em 30 dias);
  - ou 100% na entrega (vence em 30 dias).
  - Vencimento em dia sem banco vai para o próximo dia útil.
- **Atraso do cliente:** cada cliente tem uma pontualidade (60% a 95%). Na emissão da nota, o gerador decide se aquele pagamento atrasa de 3 a 15 dias. O jogador só vê "pagamento atrasado" depois do vencimento.
- **Faturamento** (objetivo "Primeiro milhão" e receita do Simples) é a soma das notas emitidas, recebidas ou não. O caixa só muda quando o dinheiro entra.
- O ISS municipal fica dentro do DAS (Simples). Não há emissão real de NFS-e, apenas o registro no jogo.

## D-030 · Apuração mensal do Simples Nacional (DAS)
**Fase 3 · Aprovada**

- No fechamento de cada mês, o jogo apura o DAS sobre as notas emitidas no mês.
- **RBT12:**
  - com 12 meses ou mais de atividade, a soma dos 12 meses anteriores;
  - antes disso, a média dos meses anteriores × 12;
  - no 1º mês, ou se todos os meses anteriores foram sem receita, a receita do próprio mês × 12 (este último caso é A VALIDAR).
- **Fator R:** folha ÷ receita nos mesmos meses do RBT12.
  - Na fase 3, a folha era só o pró-labore bruto, que passou a ser guardado na conta do pró-labore (`base`). Desde a fase 4, inclui salários e FGTS (D-036).
  - A comparação com 28% é exata, em inteiros.
  - Fator R de 28% ou mais leva ao Anexo III; abaixo disso, ao Anexo V.
- **Cálculo:** DAS = receita × (RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12, em BigInt, arredondado meio para cima (D-023).
- O DAS vence no dia 20 do mês seguinte e prorroga se não for dia útil (A VALIDAR). Mês sem receita não gera DAS.
- Receita acima de R$ 4,8 milhões (exclusão do Simples) ainda não é tratada: o cálculo recusa com erro.
- A repartição do DAS entre os tributos continua pendente; ela não muda o valor a pagar.

## D-031 · Save versão 3
**Fase 3 · Registro**

- A empresa ganhou os blocos `comercial` (reputação, pedidos, projetos, notas) e `fiscal` (apurações mensais).
- **Migração 2 → 3:**
  - reputação 50;
  - nenhum cliente ainda (o primeiro pode chegar já no dia seguinte);
  - os meses já fechados entram no histórico fiscal com receita zero;
  - nas contas antigas de pró-labore sem o bruto, vale o pró-labore atual.
- `processarDia` agora recebe e devolve o estado do gerador aleatório. O controlador guarda o novo valor no save.

## D-032 · Escopo da fase 4: equipe, recrutamento e folha básica
**Fase 4 · Aprovada**

- **Entra nesta fase:** publicar vagas, receber currículos, entrevistar, propor salário, contratar, ver o funcionário trabalhando na mesa e a folha mensal básica.
- **Só um cargo:** desenvolvedor(a) de software, em três níveis (júnior, pleno, sênior). Outros cargos e departamentos vêm depois.
- **Folha básica antecipada da fase 5:** salário bruto, INSS do empregado, IRRF, líquido, FGTS de 8% e o custo real com as provisões de 13º, férias e 1/3. Sem a folha, contratar não teria custo realista.
- **Fica para a fase 5:** pagamento de férias e de 13º, faltas, demissões e rescisões, benefícios, contrato de experiência. As provisões aparecem no custo, mas ainda não viram pagamento.
- Os números de equilíbrio (salários de mercado, produção por nível, custo do anúncio, chances) ficam em `data/economia/recrutamento.json`.

## D-033 · Candidatos coerentes
**Fase 4 · Aprovada**

- Cada candidato nasce de um nível: os anos de experiência vêm da faixa do nível, e às vezes do nível vizinho (20% abaixo, 10% acima).
- **A idade** é a idade de início de carreira (19 a 24 anos) mais a experiência.
- **O histórico de empregos** divide os meses de carreira entre 1 e alguns empregos (empresas fictícias). O cargo de cada um segue a experiência acumulada até ali: estágio, júnior, pleno, sênior. Os meses somam a experiência declarada.
- **Atributos escondidos (0 a 100):**
  - técnica: base do nível + 2 por ano acima ou abaixo do meio da faixa + ruído de até ±15;
  - comportamento e interesse: sorteados entre 25 e 95.
- **Pretensão:** salário de mercado do nível × (0,85 + 0,30 × técnica/100), com variação de ±5%, arredondada em R$ 100. Quem é melhor pede mais.
- **Salário mínimo aceito (escondido):** 88% a 97% da pretensão.
- Quem só aceitaria bem mais do que a vaga oferece (mínimo acima de 115% do salário) nem se candidata.
- A chance de candidatura por dia útil cresce com o salário oferecido em relação ao mercado.
- O candidato fica disponível por 7 a 14 dias, mais até 4 se tiver muito interesse. Depois disso, desiste.

## D-034 · Entrevistas e propostas
**Fase 4 · Aprovada**

- **Perguntas:** são 5 (experiência, cliente insatisfeito, prazo apertado, motivação, pretensão). Cada uma revela um atributo escondido.
  - Cada entrevista tem até 3 perguntas. Pode haver uma segunda entrevista com as que sobraram.
  - A resposta (fraca, média ou boa) vem do atributo mais um ruído de ±8, ou seja, é uma pista, não o valor exato.
- **Proposta:** só depois de entrevistar.
  - Se o valor for maior ou igual ao mínimo escondido, o candidato aceita.
  - De 90% do mínimo para cima, pede de volta o mínimo (contraproposta).
  - Abaixo disso, recusa e sai do processo.
  - Candidato com pouco interesse (abaixo de 40) exige a pretensão inteira.
- **Contratação:** é preciso ter mesa livre. As 10 estações do mapa são o limite (`estacoes_de_trabalho`).
  - A admissão é no dia do aceite. O trabalho começa no dia de expediente seguinte.
- O anúncio custa R$ 300,00 (categoria "recrutamento" no extrato).

## D-035 · Produção da equipe
**Fase 4 · Aprovada**

- Cada nível tem uma produção base em minutos por dia (júnior 180, pleno 300, sênior 390).
- A produção é multiplicada por dois fatores:
  - técnica: de 0,75 a 1,25;
  - comportamento: de 0,90 a 1,10.
- Nos primeiros 10 dias trabalhados (adaptação), a produção cai para 60%.
- **A capacidade da empresa** é a produção do dono mais a da equipe presente no dia. Ela entra na fila de projetos (prazo mais curto primeiro) e nas previsões de entrega da aba Clientes.
- **No escritório:**
  - o funcionário aparece no piso abaixo da sua mesa, de costas, nos dias de expediente e fora do almoço;
  - a aparência vem de uma semente guardada no save;
  - o assento ocupado vira obstáculo;
  - a porta da copa mudou uma coluna para a direita, para nenhuma mesa ocupada bloquear a passagem.
- **Teste de equilíbrio** (1 ano em São Paulo, pró-labore de R$ 3.000, aceitando só pedidos que dá para cumprir no prazo; o saldo inicial é de cerca de R$ 98 mil):

| Equipe | Saldo no fim do ano |
|---|---|
| Só o dono | R$ 92 a 124 mil |
| Um pleno a partir de fevereiro | R$ 192 a 212 mil |
| Um júnior | R$ 127 a 160 mil |

  - As provisões de 13º e férias ainda não são pagas (fase 5). Quando forem, o resultado com equipe cai.

## D-036 · Folha mensal, contas e Fator R
**Fase 4 · Aprovada**

- **Fechamento do mês:** para cada funcionário, calcula bruto, INSS, IRRF, líquido e FGTS.
  - No mês da admissão, o salário é proporcional pelo mês comercial de 30 dias, contando o dia da admissão (A VALIDAR para meses de 28, 29 e 31 dias).
- **INSS do empregado:** soma exata das faixas progressivas, arredondada uma vez no fim, meio para cima (A VALIDAR).
- **Contas geradas:**
  - salários líquidos: até o 5º dia útil do mês seguinte, contando os sábados. Se cair num dia sem banco, antecipa (A VALIDAR);
  - FGTS: dia 20 (FGTS Digital), antecipa;
  - INSS e IRRF retidos dos empregados: somados ao DARF do pró-labore do mesmo mês ("DARF: INSS e IRRF (pró-labore e salários)").
- **Fator R:** a folha passa a ser pró-labore bruto + salários brutos + FGTS. Contratar ajuda a manter a empresa no Anexo III.
- A contribuição patronal (CPP) continua dentro do DAS (Anexos III e V).
- **Custo mensal mostrado na aba Equipe:**
  - bruto + FGTS + 1/12 de 13º + 1/12 de férias + 1/3 de férias + FGTS sobre as provisões;
  - o custo fixo do Resumo soma salários e FGTS da equipe.

## D-037 · Save versão 4
**Fase 4 · Registro**

- A empresa ganhou o bloco `rh` (vagas, candidatos, funcionários, folhas e o próximo id).
- A migração 3 → 4 cria o bloco vazio. A validação confere vagas, candidatos, funcionários e folhas.
- O RH usa o mesmo gerador aleatório do comercial, guardado em `estado.rng`.


## D-038 · Save na conta Claude e código do save
**Fase 4 · Aprovada (pedido do jogador)**

- **Problema:** o save fica no IndexedDB do navegador. Quem abre o link em outro aparelho começa do zero.
- **Save na conta:** a página declara as capacidades `db` e `user` do Claude.
  - O save fica em `data/users/<id do usuário>/autosave`, como `{codigo, salvoEm, formato: 1}`.
  - `codigo` é o save em JSON comprimido com gzip e passado para base64 (prefixo `SE1:`). O JSON cru cresce uns 85 KB por ano de jogo e passaria do limite de 256 KiB por documento em 3 anos; comprimido, fica perto de 28 KB em 3 anos. Limite de segurança: 240 mil caracteres.
  - O IndexedDB continua sendo o save principal. A conta é um espelho: o envio acontece no máximo a cada 20 s, um por vez, e é forçado quando a aba é escondida ou fechada.
- **Na abertura** (`decidirSincronizacao`):
  - conta vazia: envia o save local;
  - iguais: nada;
  - navegador sem jogo: carrega o da conta;
  - conta mais antiga: envia o local;
  - local sem mudanças desde a última sincronização: carrega o da conta;
  - nos outros casos, pergunta ao jogador qual continuar (o jogo fica pausado).
- **Limites:** só quem pode editar a página (o dono e editores convidados) grava na conta. Visitantes do link público ficam só com o navegador, e o diálogo explica isso. Um save da conta que não abre nunca é sobrescrito (a situação vira "erro").
- **Código do save:** o mesmo texto `SE1:` pode ser gerado, copiado e colado em outro navegador. A leitura ignora espaços e quebras de linha e valida o save antes de substituir. `SE0:` (base64 sem gzip) existe para navegadores sem `CompressionStream`.
- O código fica em `src/persistencia/codigoSave.ts`, `src/persistencia/nuvem.ts` e `src/app/saveNaConta.ts`, fora do núcleo.

## D-039 · Janelas em telas baixas
**Fase 4 · Correção**

- **Problema:** em janelas baixas, o painel da empresa ficava cortado embaixo e não rolava. O fundo centralizava com grid, e o `max-height` em porcentagem não limitava a altura.
- **Correção:**
  - o fundo do diálogo passou a ser flex, com 12 px de margem;
  - o painel tem `max-height: 100%`; cabeçalho, abas e rodapé têm altura fixa; só o conteúdo rola (`min-height: 0`).
- **Verificação:** o teste no navegador abre o painel numa janela de 1100×520 e confere que o botão Fechar aparece e que o conteúdo rola até o fim.

## D-040 · Teclado em campos de texto
**Fase 4 · Correção**

- **Problema:** o Phaser capturava W, A, S, D, E e espaço na página toda. Digitar "Sawdes Ltda" num campo virava "e Lt".
- **Correção:**
  - as teclas são criadas sem captura (`addKey(codigo, false)`);
  - `digitandoEmCampo` (em `src/app/teclado.ts`) faz o jogo ignorar atalhos digitados em campos de texto, áreas de texto e listas.
- **Verificação:** o teste no navegador digita o nome da empresa tecla por tecla.

## D-041 · Desligamento de funcionários
**Fase 4 · Aprovada (pedido do jogador, antecipado da fase 5)**

- **O que o jogador pode fazer:** na aba Equipe, "Desligar…" compara, para o dia de hoje:
  - **sem justa causa, aviso indenizado:** sai no mesmo dia; o aviso (30 + 3 dias por ano completo, até 90) é pago e projeta o contrato para 13º e férias;
  - **sem justa causa, aviso trabalhado:** trabalha mais 30 dias com produção de 76% (2 h a menos num dia de 8h24); o salário segue na folha; os dias proporcionais além dos 30 são pagos na rescisão. A rescisão acontece no dia seguinte ao último;
  - **justa causa:** mostrada com o custo e a explicação, mas indisponível. Ela exige falta grave do art. 482, e o jogo ainda não registra faltas, advertências nem suspensões (`justaCausaPermitida`).
- **Cálculo** (`src/core/tributos/rescisao.ts`, regras em `clt.json` e `fgts.json`):
  - verbas de cada modalidade vêm da tabela;
  - saldo de salário, aviso, 13º (avos de 15 dias), férias vencidas e proporcionais com 1/3;
  - INSS e IRRF sobre o saldo e, à parte, sobre o 13º; aviso e férias indenizadas sem desconto;
  - FGTS de 8% sobre saldo, aviso e 13º; multa de 40% sobre o FGTS das folhas do contrato mais o da rescisão (sem correção monetária).
- **Simplificações enquanto férias e 13º não são pagos durante o contrato:**
  - 13º de anos anteriores entra como "ainda não pago" em qualquer modalidade;
  - férias vencidas entram simples, sem a dobra do art. 137.
- **Contas:** "Rescisão de X (líquido)" e "FGTS rescisório de X" vencem 10 dias após o último dia (antecipa se cair sem banco). O INSS e o IRRF retidos vão para o DARF do mês, junto com os da folha e do pró-labore.
- **Fator R:** saldo de salário, 13º e FGTS da rescisão contam como folha; aviso indenizado, férias indenizadas e multa não (A VALIDAR).
- **Save versão 5:** o RH ganha `desligamentos` (o termo de cada rescisão) e o funcionário ganha `aviso` enquanto cumpre aviso trabalhado. A migração 4 → 5 cria a lista vazia.
- **Fora por enquanto:** pedido de demissão, acordo (art. 484-A), término de contrato de experiência, faltas e medidas disciplinares (que tornariam a justa causa possível).

## D-042 · Contrato de experiência
**Etapa 5 · Proposta**

- Todo contratado começa com 45 dias de experiência, prorrogáveis por mais 45 (`recrutamento.json`, `pessoal.experiencia`). Um teste confere que a soma não passa dos 90 dias do art. 445 (`clt.json`).
- No fim dos primeiros 45 dias, o contrato é prorrogado sozinho; no fim da prorrogação, vira prazo indeterminado. O jogador é avisado em cada passo.
- **Durante a experiência, "Desligar…" mostra:**
  - **encerrar agora:** sai no dia, sem aviso, com a indenização do art. 479 (metade do salário dos dias que faltavam) e a multa de 40% do FGTS;
  - **não continuar depois do término:** trabalha até o fim e sai sem aviso e sem multa (verba `termino_contrato_prazo_determinado`). Dá para mudar de ideia até lá;
  - **justa causa**, com as mesmas regras de sempre.
- A dispensa sem justa causa com aviso não é oferecida na experiência: o contrato tem prazo e a forma de encerrar antes é a do art. 479.
- **Fora:** o pedido de demissão do empregado na experiência (art. 480, em que ele indeniza a empresa).

## D-043 · Férias
**Etapa 5 · Proposta**

- **Na aba Equipe → Férias**, o jogador escolhe o período aquisitivo, o início, os dias de descanso e os dias vendidos. O recibo aparece na hora.
- **Validação** (`validarProgramacaoDeFerias`, regras em `clt.json`):
  - período aquisitivo completo;
  - aviso de 30 dias;
  - início num dia de expediente e fora dos 2 dias antes de domingo ou feriado;
  - até 3 partes: uma com 14 dias ou mais, as outras com 5 ou mais. Nenhuma sobra pode ficar menor que 5;
  - abono de até 1/3 do direito;
  - direito reduzido pelas faltas sem justificativa (tabela do art. 130).
- **Recibo:**
  - férias + 1/3;
  - abono + 1/3, sem INSS, IRRF nem FGTS;
  - dias de gozo depois do fim do período concessivo recebem a dobra (art. 137): remuneração + 1/3 desses dias outra vez;
  - INSS e IRRF calculados no recibo;
  - FGTS de 8% sobre férias + 1/3 (+ dobra).
- **Pagamento:** a conta "Férias de X" vence 2 dias antes do início e é antecipada se o dia não tiver banco. Férias não pagas ainda podem ser desmarcadas.
- **Na folha do mês:**
  - o salário é pago pelos dias fora das férias (no máximo 30);
  - o INSS do mês incide sobre a soma (salário + férias + 1/3), descontado o que o recibo já reteve (A VALIDAR);
  - o FGTS das férias vai na guia do mês; o INSS e o IRRF, no DARF.
- **Fator R:** férias, terço e dobra contam como folha; o abono não.
- **Na rescisão:**
  - as férias vencidas consideram as faltas e os dias já usados em cada período;
  - as vencidas fora do prazo saem em dobro;
  - férias marcadas para depois do último dia são desmarcadas e a conta não paga some;
  - férias pagas e não terminadas bloqueiam o desligamento até acabarem.
- **Com isso, cai a simplificação do D-041** (vencidas sempre simples).

## D-044 · 13º em duas parcelas
**Etapa 5 · Proposta**

- **1ª parcela:** metade do 13º esperado no ano (salário × avos até dezembro ÷ 12), sem descontos. Calculada em novembro, vence em 30/11, antecipada se o dia não tiver banco.
  - A lei fala em metade do salário do mês anterior; para quem entrou no ano, o jogo usa a metade proporcional (A VALIDAR).
- **2ª parcela:** 13º do ano menos a 1ª. O INSS e o IRRF de todo o 13º saem nela (tributação exclusiva). Vence em 20/12, antecipada se preciso; o DARF do 13º vence no mesmo dia.
- **Recálculo:** enquanto não foi paga nem venceu, a parcela é recalculada a cada dia (aumento, admissão, desligamento).
- **FGTS:** o de cada parcela entra na guia do mês em que ela é paga.
- **Fator R:** as parcelas contam como folha.
- **Na rescisão:**
  - o 13º já pago aparece como desconto (`adiantamento_decimo_terceiro_{ano}`);
  - se o adiantamento passar do que é devido (saída antes de dezembro), a diferença é compensada no acerto, até 1 salário e até o líquido (art. 477, § 5º).

## D-045 · Faltas, atrasos, punições e justa causa
**Etapa 5 · Proposta**

- **Ocorrências:** em cada dia de expediente, cada funcionário pode faltar, atrasar ou trazer atestado. As chances ficam em `recrutamento.json`:
  - comportamento baixo aumenta as chances;
  - advertências e suspensões já aplicadas reduzem as faltas e os atrasos (`efeito_medida`).
- **Na folha:**
  - a falta sem justificativa desconta o dia e o domingo da semana (Lei 605/49);
  - o atraso acima de 10 min no dia é descontado por inteiro (art. 58, § 1º);
  - o atestado não desconta.
  - Quem falta, está de atestado, de férias ou suspenso não produz e não aparece na mesa. O atraso tira os minutos da produção do dia.
- **Punições:** na aba Faltas e atrasos, cada falta ou atraso pode ser advertido, suspenso (1, 2, 3 ou 5 dias, a partir do dia seguinte, sem salário) ou relevado.
  - A punição precisa vir em até 30 dias (imediatidade: referência de jurisprudência, A VALIDAR).
  - A suspensão não pode cair nas férias.
- **Justa causa por desídia (art. 482, e):** só fica disponível quando há uma falta ou atraso depois de uma suspensão, ainda dentro dos 30 dias (gradação das penas). Sem isso, o painel explica o que falta.

## D-046 · Horas extras e vale-transporte
**Etapa 5 · Proposta**

- **Horas extras:**
  - o jogador escolhe quanto a equipe faz por dia: 0, 30, 60, 90 ou 120 minutos, no máximo 2 h (art. 59);
  - a hora extra = salário ÷ (horas semanais × 5) × (1 + adicional de `jornada.json`);
  - o reflexo no repouso (DSR) = horas extras ÷ dias úteis × domingos e feriados do mês (Súmula 172);
  - os dias úteis vão de segunda a sábado, por isso o sábado sem expediente conta como útil (A VALIDAR);
  - cansada, a equipe rende 80% nessas horas (`horas_extras.rendimento`);
  - quem cumpre aviso dado pela empresa não faz extras;
  - a aba Equipe mostra a estimativa do mês (`custoMensalDeHorasExtras`): horas + DSR + FGTS.
- **Vale-transporte:**
  - a tarifa de cada cidade fica em `cidades.json`;
  - a empresa compra no 1º dia útil do mês 2 passagens por dia de expediente, para quem já estava na equipe;
  - o funcionário só opta quando a passagem custa mais que os 6% que seriam descontados (Lei 7.418/85);
  - o desconto é o menor valor entre o custo e 6% do salário-base do mês;
  - a conta tem a categoria "Benefícios".

## D-047 · Pedido de demissão, acordo e propostas de fora
**Etapa 5 · Proposta**

- **Valor de mercado:** cada funcionário tem um valor de mercado = salário de mercado do nível × (0,85 + 0,30 × técnica/100), arredondado em R$ 100.
- **Propostas de fora:** quem ganha menos que o valor de mercado pode receber proposta de outra empresa (fictícia):
  - a chance é de 0,8% por dia de expediente;
  - a proposta oferece de 8% a 20% a mais;
  - não há propostas durante a experiência, no aviso, nem nos 90 dias seguintes a uma proposta.
- **Respostas à proposta** (o jogo pausa e avisa):
  - **cobrir:** vira aumento;
  - **deixar sair cumprindo o aviso:** o funcionário trabalha 30 dias, em ritmo normal;
  - **deixar sair hoje:** o aviso é dispensado e não é pago.
  - Sem resposta em 5 dias, o funcionário pede demissão e cumpre o aviso.
- **Pedido de demissão:** saldo, 13º e férias com 1/3. Sem multa, sem saque do FGTS e sem seguro-desemprego.
- **Acordo (art. 484-A):** metade do aviso indenizado, multa de 20% e saque de 80% do FGTS, sem seguro-desemprego.
  - O funcionário aceita com 35% de chance, ou 90% se tiver uma proposta de fora.
  - Se recusar, só dá para propor de novo depois de 30 dias.
- **Aumento:** na aba Salário. A CLT não deixa reduzir salário. O aumento vale para a folha do mês e recalcula o 13º não pago.

## D-048 · Organização do núcleo da empresa
**Etapa 5 · Aprovada (técnica)**

- `src/core/empresa/empresa.ts` passava de mil linhas e foi dividido:
  - `base.ts`: competências, tabelas e livro caixa;
  - `folhaEmpresa.ts`: folha, guias, 13º e vale-transporte;
  - `pessoal.ts`: férias, disciplina, salário e desligamentos;
  - `src/core/rh/equipe.ts`: presença, ocorrências e propostas.
- `empresa.ts` reexporta o que a interface usa.
- Os cálculos puros novos ficam em `src/core/tributos/`:
  - `ferias.ts`;
  - `decimoTerceiro.ts`;
  - `remuneracao.ts` (horas extras, DSR, faltas e vale-transporte).
- Cada um tem testes.

## D-049 · Save versão 6
**Etapa 5 · Proposta**

- **Funcionário:**
  - `experiencia` (término, prorrogação, encerrar no término);
  - `ferias` (com o recibo);
  - `ocorrencias`;
  - `minutosExtras` do mês;
  - `propostaExterna`, `semPropostaAte` e `semAcordoAte`.
- **Aviso:** ganha a `modalidade` (dado pela empresa ou pedido de demissão).
- **RH:** ganha `horasExtrasPorDia`, `decimos` (as parcelas calculadas) e `valesTransporte` (as compras).
- **Migração 5 → 6:**
  - quem já estava na equipe fica sem contrato de experiência (prazo indeterminado) e com as listas vazias;
  - avisos em andamento são da empresa;
  - os termos de rescisão antigos recebem os mesmos campos.
