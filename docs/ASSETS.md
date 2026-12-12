# Assets (arte e som)

Registro da origem e da licença de toda arte e todo som usados no jogo (GAME_DESIGN.md, seção 12).

## Situação atual (Fase 2)

A arte é **pixel art original do projeto**, desenhada pixel a pixel e guardada como dados (grades de letras e paletas em JSON). Nenhuma imagem externa é usada. Os personagens foram criados com base em referências de estilo enviadas pelo jogador (chibi, cabeça grande, contorno escuro), sem copiar nenhum personagem existente.

| Asset | Origem | Licença |
|---|---|---|
| Personagens (cabeças, corpos, cores) | `assets/pixelart/personagens.json` | Original do projeto |
| Tiles do escritório (piso, paredes, móveis) | `assets/pixelart/escritorio.json` | Original do projeto |
| Símbolos dos logotipos da empresa (8x8) | `assets/pixelart/logotipos.json` | Original do projeto |
| Fonte Pixelify Sans (títulos e números) | Pacote `@fontsource/pixelify-sans` (npm) | SIL Open Font License 1.1: uso livre, inclusive comercial; não pode ser vendida sozinha |

## Como a arte funciona

- Cada sprite é uma grade de letras (uma letra por pixel). Cada letra aponta para uma cor da paleta.
- `src/mundo/pixelart/` pinta essas grades em imagens no navegador e entrega ao Phaser como texturas.
- Personagens são montados por partes: penteado, tipo de corpo, pele, cor do cabelo, roupa, calça e óculos. Assim, os funcionários da Fase 9 terão aparências variadas sem desenhar cada um.
- Tamanhos: tiles de 16x16 e personagens de 16x24, ampliados 2x no jogo.

## Para a arte final (Fase 10)

- A arte própria pode ser mantida, ampliada ou trocada por um pacote licenciado. Isso será decidido na Fase 10.

- Usar asset packs com licença que permita uso (ex.: CC0 ou CC-BY de itch.io e OpenGameArt).
- Registrar aqui, para cada pacote: nome, autor, link, licença e se exige crédito.
- Manter uma identidade visual consistente (mesmo tamanho de tile e a mesma paleta).
