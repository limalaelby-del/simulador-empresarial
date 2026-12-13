# Legislação: tabelas e pendências de validação

> **Simulação educativa.** Os valores deste projeto servem ao jogo e não substituem contador ou advogado.

Todas as tabelas em `data/legislacao/` foram preenchidas a partir do conhecimento do assistente (sem consulta às fontes oficiais, que não estão acessíveis neste ambiente) e estão com `"status": "A VALIDAR"`. Depois de conferir um arquivo, troque para `"status": "VALIDADO"` e, se possível, acrescente o número exato do ato normativo em `fonte`.

O jogo começa em **01/01/2026**, por isso todas as vigências cobrem 2026.

## Como validar

Para cada item: compare com a fonte oficial e marque a caixa. A coluna **Confiança** indica onde é mais provável haver erro; comece pelos itens de confiança média e baixa.

Fontes oficiais sugeridas:
- INSS e salário-família: gov.br/inss e a Portaria Interministerial MPS/MF de janeiro de 2026.
- IRRF: gov.br/receitafederal (tabelas do IRPF 2026) e o texto da Lei nº 15.270/2025 em planalto.gov.br.
- FGTS: Lei nº 8.036/1990 em planalto.gov.br e fgts.gov.br.
- Simples Nacional: LC nº 123/2006 (texto compilado em planalto.gov.br) e www8.receita.fazenda.gov.br/simplesnacional.
- CLT: planalto.gov.br (Decreto-Lei nº 5.452/1943, texto compilado).
- Salário mínimo: decreto de 2026 em planalto.gov.br.
- Jornada (fim da escala 6x1): texto da emenda constitucional em planalto.gov.br (Emendas Constitucionais) e no Diário Oficial da União.

## 1. `salario_minimo.json`

| ✓ | Item | Valor | Confiança |
|---|---|---|---|
| [ ] | Salário mínimo 2026 | R$ 1.621,00 | Média |
| [ ] | Número do decreto de 2026 | não preenchido | — |

## 2. `inss.json`

| ✓ | Item | Valor | Confiança |
|---|---|---|---|
| [ ] | Faixa 1 (7,5%) | até R$ 1.621,00 | Média |
| [ ] | Faixa 2 (9%) | até R$ 2.902,84 | Média |
| [ ] | Faixa 3 (12%) | até R$ 4.354,27 | Média |
| [ ] | Faixa 4 (14%) | até R$ 8.475,55 | Média |
| [ ] | Teto do salário de contribuição | R$ 8.475,55 | Média |
| [ ] | Pró-labore: 11% retido, base mínima de 1 salário mínimo e base máxima no teto | — | Alta |
| [ ] | Patronal de 20% sobre pró-labore incluída no DAS (Anexos III e V) | — | Alta |
| [ ] | Salário-família: remuneração máxima | R$ 1.980,38 | Baixa |
| [ ] | Salário-família: cota por filho | R$ 67,54 | Baixa |
| [ ] | Número da Portaria Interministerial de 2026 | não preenchido | — |

Os valores de 2026 foram estimados aplicando o reajuste de 2026 sobre a tabela de 2025. Por isso a confiança é média.

## 3. `irrf.json`

| ✓ | Item | Valor | Confiança |
|---|---|---|---|
| [ ] | Tabela progressiva mensal (5 faixas, alíquotas e parcelas a deduzir) | isento até R$ 2.428,80 … 27,5% acima de R$ 4.664,68 | Alta |
| [ ] | Dedução por dependente | R$ 189,59 | Alta |
| [ ] | Desconto simplificado mensal | R$ 607,20 | Alta |
| [ ] | Redução da Lei 15.270/2025 até R$ 5.000,00 | até R$ 312,89 (zera o imposto) | Média |
| [ ] | Redução entre R$ 5.000,01 e R$ 7.350,00 | R$ 978,62 − 0,133145 × rendimento | Média |
| [ ] | **Base da redução**: rendimento tributável bruto ou base após deduções? | assumido: bruto | **Baixa** |
| [ ] | **A redução se aplica ao 13º** (tributação exclusiva)? | não definido | **Baixa** |
| [ ] | A redução se aplica igualmente ao pró-labore? | assumido: sim | Média |

## 4. `fgts.json`

| ✓ | Item | Valor | Confiança |
|---|---|---|---|
| [ ] | Depósito mensal / aprendiz | 8% / 2% | Alta |
| [ ] | Multa sem justa causa / acordo | 40% / 20% | Alta |
| [ ] | Saque no acordo | 80% | Alta |
| [ ] | Incidência sobre aviso-prévio indenizado | sim | Alta |
| [ ] | Não incidência sobre férias indenizadas na rescisão | — | Alta |
| [ ] | Vencimento: dia 20 do mês seguinte (FGTS Digital) | — | Média |
| [ ] | Regra quando o dia 20 não é útil | assumido: antecipa | **Baixa** |
| [ ] | **INSS do empregado: soma exata das faixas e um único arredondamento no fim** (ex.: R$ 3.000,00 → R$ 248,60) | assumido | Média |

## 5. `simples_nacional.json`

| ✓ | Item | Valor | Confiança |
|---|---|---|---|
| [ ] | Limites ME / EPP / sublimite | R$ 360 mil / R$ 4,8 mi / R$ 3,6 mi | Alta |
| [ ] | Tabela do Anexo III (6 faixas) | 6% … 33% | Alta |
| [ ] | Tabela do Anexo V (6 faixas) | 15,5% … 30,5% | Alta |
| [ ] | Fator R: limite de 28% e composição da folha | — | Alta |
| [ ] | Desenvolvimento de software sob encomenda sujeito ao Fator R (inciso exato do art. 18) | — | Média |
| [ ] | Regra de RBT12 no início de atividade: 1º mês = receita do mês × 12; do 2º ao 12º = média dos meses anteriores × 12 | — | Média |
| [ ] | Meses anteriores todos sem receita: o jogo usa a receita do próprio mês × 12 | assumido | **Baixa** |
| [ ] | Fator R no início de atividade: mesma janela de meses do RBT12 (no 1º mês, folha e receita do próprio mês) | assumido | Média |
| [ ] | Receita do mês = notas fiscais emitidas no mês (regime de competência, sem opção pelo regime de caixa) | assumido | Média |
| [ ] | Folha do Fator R = pró-labore bruto + salários brutos + FGTS (13º e férias entram quando forem pagos; CPP do Simples fica fora) | — | Alta |
| [ ] | CPP e RAT dentro do DAS; isenção de terceiros | — | Alta |
| [ ] | Vencimento do DAS: dia 20 do mês seguinte | — | Alta |
| [ ] | Regra quando o dia 20 não é útil | assumido: prorroga | **Baixa** |
| [ ] | **Repartição dos tributos por faixa (Anexos III e V)** | **não preenchido** | — |

## 6. `clt.json`

| ✓ | Item | Confiança |
|---|---|---|
| [ ] | Salário até o 5º dia útil | Alta |
| [ ] | **5º dia útil num sábado (sem banco): o jogo paga no dia bancário anterior** | **Baixa** |
| [ ] | Salário proporcional no mês da admissão: mês comercial de 30 dias, contando o dia da admissão | Média |
| [ ] | **Proporcional em meses de 28, 29 e 31 dias** (ex.: admissão em 31/01 = 1 dia; em 28/02 = 3 dias) | **Baixa** |
| [ ] | Provisões mensais: 1/12 de 13º, 1/12 de férias e 1/3 sobre as férias, com FGTS sobre elas | Alta |
| [ ] | Contrato de experiência: 90 dias, 1 prorrogação | Alta |
| [ ] | Férias: tabela de faltas, 1/3, pagamento 2 dias antes, abono, fracionamento, dobro | Alta |
| [ ] | 13º: avo com 15 dias, prazos de 30/11 e 20/12 | Alta |
| [ ] | Aviso-prévio: 30 + 3 dias por ano, máximo 90, redução de jornada | Alta |
| [ ] | **Aviso proporcional no pedido de demissão** | **Baixa** |
| [ ] | Verbas de cada modalidade de rescisão | Alta |
| [ ] | Prazo de 10 dias e multa do art. 477 | Alta |
| [ ] | Prazo da rescisão contado do dia seguinte ao término (OJ 162 da SDI-1); se cair em dia sem banco, o jogo antecipa | Média |
| [ ] | **Aviso trabalhado: 30 dias trabalhados e os dias proporcionais além disso indenizados** | **Baixa** |
| [ ] | Saldo de salário: salário ÷ 30 × dias no mês; mês inteiro = salário cheio | Média |
| [ ] | Férias proporcionais: fração de 15 dias ou mais conta como mês (art. 146) | Alta |
| [ ] | Projeção do aviso indenizado para 13º e férias | Alta |
| [ ] | INSS e IRRF só sobre saldo de salário e 13º (este em separado); aviso e férias indenizadas isentos | Média |
| [ ] | **IRRF do 13º na rescisão com desconto simplificado e redução da Lei 15.270/2025** | **Baixa** |
| [ ] | Multa de 40% sobre os depósitos do contrato mais o FGTS da rescisão (sem correção/JAM no jogo) | Média |
| [ ] | **Fator R: saldo de salário, 13º e FGTS da rescisão entram; aviso indenizado, férias indenizadas e multa não** | **Baixa** |
| [ ] | Férias vencidas fora do período concessivo pagas em dobro na rescisão (art. 137) | Alta |
| [ ] | Dobra das férias sem INSS e sem FGTS (natureza indenizatória) | **Baixa** |
| [ ] | Férias gozadas: INSS do mês somado à folha, descontado o já retido no recibo | **Baixa** |
| [ ] | Abono pecuniário + 1/3 sem INSS, IRRF e FGTS | Média |
| [ ] | Férias: pagamento 2 dias antes do início, antecipado se não houver banco | Média |
| [ ] | **13º, 1ª parcela: metade do 13º proporcional do ano para quem entrou no ano** | **Baixa** |
| [ ] | 13º, 2ª parcela: INSS e IRRF de todo o 13º; DARF do 13º no mesmo dia (20/12) | Média |
| [ ] | Compensação do adiantamento do 13º na rescisão limitada a 1 salário (art. 477, § 5º) | Média |
| [ ] | Acordo (art. 484-A): metade do aviso, multa de 20%, saque de 80%, sem seguro-desemprego | Alta |
| [ ] | Rescisão antecipada da experiência pela empresa: metade dos dias restantes (art. 479), com multa de 40% | Alta |
| [ ] | Término da experiência: sem aviso e sem multa | Alta |
| [ ] | Falta sem justificativa: desconta o dia e o repouso da semana (Lei 605/49, art. 6º) | Alta |
| [ ] | **Feriado da semana perdido junto com o repouso** (o jogo não desconta) | **Baixa** |
| [ ] | Atraso: tolerância de 10 min por dia; acima disso, desconto integral (art. 58, § 1º) | Alta |
| [ ] | Suspensão de até 30 dias, sem salário (art. 474) | Alta |
| [ ] | **Imediatidade de 30 dias para punir** (referência de jurisprudência) | **Baixa** |
| [ ] | Justa causa por desídia só depois de advertência e suspensão (gradação) | Média |
| [ ] | Horas extras: até 2 h por dia, divisor = horas semanais × 5, adicional de 50% | Alta |
| [ ] | **DSR sobre horas extras com sábado contado como dia útil na escala 5x2** | **Baixa** |
| [ ] | Vale-transporte: opção só quando o custo passa de 6% do salário-base | Média |
| [ ] | Prazo determinado: arts. 479, 480 e 481 | Média |
| [ ] | Desconto de VT até 6% | Alta |

## 7. `jornada.json`

Esta tabela foi preenchida com base em notícias de outubro de 2026 sobre o fim da escala 6x1. As páginas oficiais não puderam ser abertas neste ambiente.

| ✓ | Item | Valor | Confiança |
|---|---|---|---|
| [ ] | Até a mudança: 44h semanais, 8h por dia, divisor 220, 1 dia de descanso | — | Alta |
| [ ] | **Número da emenda** | EC nº 141/2026 | **Média** |
| [ ] | **Data de publicação e início da 1ª etapa** (60 dias após a publicação) | 16/12/2026 | **Baixa** |
| [ ] | 1ª etapa: 42h semanais e 2 dias de descanso | — | Média |
| [ ] | **Início da 2ª etapa** (cerca de 14 meses após a publicação) | 16/12/2027 | **Baixa** |
| [ ] | 2ª etapa: 40h semanais | — | Média |
| [ ] | **Divisor mensal na nova jornada** | 210 e 200 | **Baixa** |
| [ ] | Limite diário de 8h continua igual | — | **Baixa** |
| [ ] | Os 2 dias de descanso precisam ser seguidos ou incluir domingo? | não preenchido | — |
| [ ] | Exceções (servidores; diploma superior e salário a partir de R$ 21.188,00) | não usado no jogo | Média |
| [ ] | Almoço: mínimo 1h e máximo 2h para quem trabalha mais de 6h | — | Alta |
| [ ] | Hora extra: adicional de 50% | — | Alta |

## 8. `feriados_nacionais.json`

| ✓ | Item | Confiança |
|---|---|---|
| [ ] | 9 feriados fixos, incluindo 20/11 | Alta |
| [ ] | Carnaval e Corpus Christi como ponto facultativo | Alta |
| [ ] | Decisão de jogo: tratar datas móveis como dias não úteis? | — |

## 9. `naturezas_juridicas.json`

| ✓ | Item | Confiança |
|---|---|---|
| [ ] | SLU: um sócio, responsabilidade limitada (Código Civil, art. 1.052, §§ 1º e 2º) | Alta |
| [ ] | EI: responsabilidade ilimitada (Código Civil, art. 966) | Alta |

## 10. Regras de recolhimento e calendário bancário (etapa 3)

| ✓ | Item | Onde | Confiança |
|---|---|---|---|
| [ ] | INSS retido do pró-labore: dia 20 do mês seguinte, antecipa se não for dia útil | `inss.json` | Alta |
| [ ] | IRRF retido: dia 20 do mês seguinte ao pagamento, antecipa | `irrf.json` | Média |
| [ ] | INSS e IRRF do pró-labore recolhidos juntos no DARF da DCTFWeb | `inss.json` | Média |
| [ ] | INSS e IRRF retidos dos empregados no mesmo DARF do pró-labore (DCTFWeb) | `inss.json` | Média |
| [ ] | FGTS (FGTS Digital): dia 20, antecipa | `fgts.json` | Média |
| [ ] | DAS: dia 20, prorroga para o próximo dia útil | `simples_nacional.json` | **Baixa** |
| [ ] | Bancos fechados no Carnaval (segunda e terça) e na Sexta-feira da Paixão; abertos no Corpus Christi | `feriados_nacionais.json` | **Baixa** |
| [ ] | Sábado conta como dia útil para o prazo do salário (IN SIT/MTb nº 1/1989) | código do calendário | Média |

## 11. `data/segmentos/desenvolvimento_software.json`

| ✓ | Item | Valor | Confiança |
|---|---|---|---|
| [ ] | CNAE | 6201-5/01 | Alta |
| [ ] | **Atividade não permitida ao MEI** | Resolução CGSN nº 140/2018, Anexo XI | Média |
| [ ] | Anexo V, ou III com Fator R de 28% ou mais | LC nº 123/2006, art. 18, § 5º-I e § 5º-J | Alta |

## Fora da V1 (registrado para o futuro)

- Encargos fora do Simples: CPP de 20%, RAT de 1% a 3% × FAP, terceiros (cerca de 5,8%). Entram com Lucro Presumido e Lucro Real.
- Pisos estaduais e convenções coletivas.
- Feriados estaduais e municipais.
- Indenização adicional da Lei nº 7.238/1984 (dispensa nos 30 dias antes da data-base).
- PLR, adicionais de insalubridade, periculosidade e noturno.
