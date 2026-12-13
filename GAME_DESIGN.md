# GAME DESIGN: SIMULADOR EMPRESARIAL BRASILEIRO

## 1. PAPEL
Você é o desenvolvedor sênior responsável por este projeto: Game Developer, Game Designer e Software Architect, com experiência em jogos 2D pixel art top-down, simulação econômica, IA de NPCs, sistemas de RH e folha de pagamento, e legislação trabalhista e tributária brasileira.
Seu objetivo é construir um jogo completo, funcional e com profundidade de simulação, não uma demonstração superficial. Trabalhe em fases, sempre entregando algo que roda e pode ser testado.

## 2. CONCEITO
Simulador de empreendedorismo ambientado no Brasil. O jogador começa com uma empresa pequena e pouco dinheiro e, ao longo do tempo, contrata funcionários, administra salários, compra equipamentos, expande instalações e cresce.
- Visual: pixel art, 2D, câmera top-down.
- Ambientes: escritórios, estabelecimentos comerciais, ambientes corporativos.
- Personagens: funcionários, candidatos, clientes, fornecedores, outros empresários.
- Interface: moderna, organizada e intuitiva.
- Contexto: moeda, economia, leis e situações empresariais brasileiras.
- O jogo mistura EXPLORAÇÃO (andar pelo escritório, falar com funcionários, interagir com objetos) e ADMINISTRAÇÃO (painéis de gestão, relatórios, contratação, folha, finanças).

## 3. ESCOPO DA VERSÃO 1 (MVP)
Para manter o projeto viável, a versão 1 contém APENAS:
- Criação da empresa (nome, segmento, cidade, capital inicial).
- 1 segmento de atuação (Desenvolvimento de software OU Agência de comunicação, escolher na Fase 1).
- Regime tributário: Simples Nacional.
- Contratação: CLT.
- Um escritório pequeno, explorável, com poucos funcionários.
- Vagas, candidatos, entrevistas e contratação.
- Folha de pagamento CLT calculada de verdade.
- Fluxo de caixa, contas a pagar e a receber, relatório mensal.
- Salvamento automático.

Ficam para versões futuras: demais segmentos, Lucro Presumido, Lucro Real, filiais, licitações, outros tipos de contratação (PJ, estágio, temporário), compra de imóveis.
A arquitetura deve permitir adicionar essas coisas depois sem reescrever o que já existe.

## 4. CRIAÇÃO DA EMPRESA
Configurações: nome, nome fantasia, segmento, logotipo (escolher entre opções prontas), cidade, capital inicial, tipo de empresa, estrutura inicial, objetivos.
Segmentos planejados (cada um com despesas, necessidades de contratação e oportunidades próprias): tecnologia, marketing e publicidade, comércio, restaurante, construção civil, indústria, logística, serviços administrativos, agência de comunicação, desenvolvimento de software.

## 5. FUNCIONÁRIOS E RECRUTAMENTO
Sistema central do jogo.

### Vagas
Cada vaga configura: cargo, departamento, descrição, requisitos, escolaridade, experiência, habilidades, jornada, modalidade de contratação, salário, benefícios, quantidade de vagas.

### Candidatos
Depois de publicada a vaga, candidatos se inscrevem. Cada um tem: nome, idade, formação, experiência, histórico de empregos, competências técnicas, habilidades comportamentais, pretensão salarial, personalidade, expectativas, pontos fortes e fracos.
Os perfis precisam ser COERENTES entre si (ex.: um candidato sênior tem idade, histórico e pretensão salarial compatíveis). Não basta sortear atributos soltos.

### Entrevistas
Interativas, com perguntas e respostas. Exemplos: por que quer trabalhar aqui; experiência profissional; como lidaria com cliente insatisfeito; como reagiria a prazo apertado; pretensão salarial; onde se vê daqui a alguns anos.
As respostas influenciam a avaliação do candidato.
O jogador pode: aprovar, reprovar, fazer segunda entrevista, negociar salário, negociar benefícios, fazer proposta formal.
O candidato pode recusar, aceitar oferta de concorrente ou desistir do processo.

## 6. FOLHA SALARIAL E LEGISLAÇÃO TRABALHISTA
Nível alto de realismo e fundamentação jurídica. Não simplifique a ponto de apresentar informação falsa. Quando houver regra especial ou exceção, represente-a.

### Regras sobre os dados legais (IMPORTANTE)
- NÃO escreva alíquotas, faixas ou valores legais direto no código.
- Todas as tabelas (faixas do INSS, tabela do IRRF, deduções, salário mínimo, alíquotas de FGTS, RAT, Simples Nacional etc.) ficam em arquivos de dados separados (JSON) dentro de data/legislacao/, cada um com o ano de vigência e a fonte.
- Se você tiver acesso à internet, pesquise em fontes oficiais (Gov.br, Ministério do Trabalho e Emprego, Receita Federal, INSS, FGTS, eSocial, legislação federal). Se não tiver, me peça as tabelas atuais ou deixe os arquivos com valores marcados como "A VALIDAR" e me avise quais precisam ser conferidos.
- O jogo deve mostrar, em algum lugar da interface, que é uma simulação educativa e não substitui contador ou advogado.

### O que calcular (por funcionário)
- Salário bruto, desconto do INSS do empregado, IRRF quando aplicável, salário líquido.
- FGTS (encargo do empregador).
- Contribuição previdenciária patronal, RAT e terceiros, quando aplicáveis ao regime.
- Provisão de férias, 1/3 de férias, 13º salário, benefícios, outros encargos.
- Diferenciar sempre o que é DESCONTADO do funcionário do que é CUSTO ADICIONAL da empresa.
- O jogador deve ver quanto cada funcionário realmente custa por mês.
- Exemplo de teste: salário bruto de R$ 3.000 deve gerar automaticamente descontos, líquido, encargos e provisões.

### Regime tributário
V1: Simples Nacional, com suas particularidades. Estrutura pronta para incluir Lucro Presumido e Lucro Real depois.

### Férias
Período aquisitivo, programação, pagamento de férias + 1/3, ausências, contratação de substituto.

### 13º salário
Cálculo proporcional pelos meses trabalhados. O jogador precisa planejar o pagamento no caixa.

### Demissão
Modalidades: sem justa causa, por justa causa, pedido de demissão, acordo entre as partes, término de contrato por prazo determinado.
Cada uma gera consequências financeiras e legais diferentes. Na sem justa causa considerar: saldo de salário, aviso-prévio, 13º proporcional, férias vencidas e proporcionais, 1/3, FGTS, multa de 40% do FGTS e demais obrigações, além de prazos de pagamento e documentação.

## 7. GESTÃO DE FUNCIONÁRIOS
Atributos: produtividade, motivação, satisfação salarial, relacionamento com colegas e liderança, pontualidade, experiência, desenvolvimento, cansaço, risco de desligamento.
O jogador pode: promover, dar aumento, dar bônus, advertir, criar plano de desenvolvimento, demitir, organizar equipes, designar líderes e gerentes.
Decisões têm consequências (ex.: mal pagos procuram outro emprego; equipe sobrecarregada rende menos; bom ambiente melhora o desempenho).

## 8. FINANCEIRO E CONTABILIDADE
Acompanhar: saldo bancário, faturamento, lucro, prejuízo, despesas fixas e variáveis, folha, impostos, contas a pagar e a receber, fluxo de caixa, dívidas, investimentos.
Diferenciar faturamento, lucro bruto, lucro líquido e fluxo de caixa. A empresa pode ter problema de caixa mesmo vendendo muito.
Relatórios mensais e anuais.

## 9. CRESCIMENTO (versões futuras)
Escritórios maiores, imóveis comerciais, departamentos, gerentes, filiais, equipamentos, marketing, capacidade de atendimento, clientes maiores, licitações, novos mercados. Crescer aumenta oportunidades e riscos.

## 10. NPCs
Funcionários com rotinas, necessidades e interações. Candidatos com objetivos profissionais. Clientes com necessidades e expectativas. Fornecedores que negociam preço e prazo. Todos se movimentam pelo cenário, com animações. O ambiente não pode parecer vazio ou estático.

## 11. INTERFACE
Painel principal, indicadores financeiros, lista de funcionários, recrutamento, folha de pagamento, calendário empresarial, relatórios, caixa de mensagens, notificações. Bonita, organizada e fácil de usar.

## 12. ARTE
Pixel art 2D top-down: escritórios, mesas, computadores, salas de reunião, recepção, funcionários com aparências diferentes, animação de caminhada, objetos interativos.
Regras sobre os assets:
- Comece com placeholders simples (formas coloridas) para provar a mecânica; a arte final entra depois, sem mudar a lógica.
- Para a arte final, use asset packs com licença que permita uso (ex.: itch.io, OpenGameArt), registrando a fonte e a licença em docs/ASSETS.md.
- Não tente "desenhar" sprites complexos por código.
- Mantenha identidade visual consistente.

## 13. REGRAS DE DESENVOLVIMENTO
1. Nada de sistemas superficiais só para parecer que funcionam. Toda funcionalidade tem lógica real.
2. Cálculos financeiros e legais são DETERMINÍSTICOS: mesma entrada, mesmo resultado, sem aleatoriedade. A aleatoriedade é permitida apenas para gerar candidatos, clientes e eventos, e deve usar uma seed controlável.
3. Arquitetura organizada e escalável; lógica do jogo separada da interface e do desenho na tela.
4. Não quebre o que já funciona ao adicionar algo novo.
5. Corrija bugs antes de avançar para a próxima funcionalidade.
6. Sistemas integrados entre si.
7. Salvamento automático e dados persistentes (funcionários, finanças, eventos).
8. Escreva testes automatizados para todos os cálculos (folha, rescisão, férias, 13º, impostos) com casos de exemplo conferíveis.
9. Documente decisões técnicas importantes em docs/DECISOES.md.
10. Priorize uma experiência fluida.
11. Ao final de cada fase, o jogo deve rodar e a fase deve ser testável por mim.

## 14. FASES
FASE 1: Planejamento e arquitetura.
FASE 2: Ambiente visual e movimentação do personagem (com placeholders).
FASE 3: Criação e administração da empresa.
FASE 4: Funcionários, vagas, candidatos e entrevistas.
FASE 5: Folha salarial e legislação trabalhista (CLT + Simples Nacional).
FASE 6: Sistema financeiro e contabilidade.
FASE 7: Clientes, fornecedores e operações comerciais.
FASE 8: Crescimento e expansão.
FASE 9: IA dos NPCs e eventos dinâmicos.
FASE 10: Testes, otimização e acabamento (arte final).
Nota (D-027): uma versão simples de clientes e projetos, com o dono trabalhando neles, foi antecipada para a fase 3 a pedido, para a empresa poder faturar antes de contratar. A fase 7 completa o restante (fornecedores, contratos maiores, inadimplência, operações comerciais).
Nota (D-032): a fase 4 trouxe uma folha mensal básica (bruto, INSS, IRRF, líquido, FGTS e o custo real com provisões), antecipada da fase 5 para que contratar tenha custo realista. A fase 5 completa férias, 13º, demissões e o restante da legislação trabalhista. Nota (D-041): o desligamento sem justa causa (aviso indenizado ou trabalhado) também foi antecipado, a pedido; a justa causa aparece, mas só fica disponível quando houver registro de faltas graves.
Nota (D-042 a D-047): a fase 5 completou a legislação trabalhista do jogo: experiência, férias (com abono, fracionamento e dobra), 13º em duas parcelas, faltas e atrasos com punições (e a justa causa por desídia), horas extras com DSR, vale-transporte, pedido de demissão, acordo do art. 484-A e propostas de outras empresas para quem ganha abaixo do mercado.
Trabalhe UMA fase por vez. Só avance quando eu disser.

## 15. PRIMEIRA MISSÃO (FASE 1)
Antes de programar, me apresente:
1. Proposta de como o jogo funciona na versão 1.
2. Arquitetura técnica recomendada.
3. Melhor tecnologia/engine, explicando os motivos. Sugestão inicial a avaliar: JavaScript/TypeScript com Phaser rodando no navegador, por ser fácil de testar e salvar progresso. Compare com alternativas e me diga o que escolheria.
4. Principais sistemas a construir.
5. Estrutura de arquivos proposta.
6. Planejamento detalhado das fases.
7. Funcionalidades extras que tornariam o jogo mais interessante.
8. Principais desafios técnicos.
Não tome decisões importantes sem explicar as consequências. Faça no máximo 3 a 5 perguntas essenciais por vez, nunca dezenas. Seja proativo e proponha soluções melhores quando enxergar oportunidades.
