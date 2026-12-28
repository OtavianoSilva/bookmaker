# Inventário de opções de diagramação

> **Inventário de controles e evidências, atualizado para a referência `c3be955` (28/12/2026).** As letras/fases da tabela abaixo são classificação histórica de planejamento. Para a ordem atual, consulte [ROADMAP.md](../ROADMAP.md); para requisitos, [SPEC.md](../SPEC.md). A lista fechada de IDs de template ainda impede adicionar pacote sem mudar o schema/catálogo.

Versões conferidas: Vivliostyle CLI `11.6.0` e Vivliostyle Viewer `2.47.0`. Este inventário registra o que existe no código e o suporte efetivamente observado; "não confirmado" não deve ser convertido em promessa.

## Convenções

- **Suporte atual:** CSS/renderer já usado em fixture ou manifesto.
- **Nível:** T = template, L = livro, S = seção/capítulo, O = objeto editorial.
- **Estado:** A = Fase A/compatibilidade, B = Fase B, C = Fase C, D = Fase D, E = Fase E, fora = não viável nesta etapa.
- Ausência significa herdar. `false` e `0` são valores explícitos.

## Texto

| Propriedade | Tipo e faixa | Níveis | Atual por template | Vivliostyle 11.6.0 / Viewer 2.47.0 | Fase | Observação |
|---|---|---|---|---|---|---|
| Família do corpo | lista fechada de famílias empacotadas | T/L/S/O | Classic Novel: Lora; Classic Horror: Cormorant Garamond; Modern: Montserrat | Confirmado em PDFs/spike e Viewer | B/C/E | Somente famílias empacotadas; CSS livre não é aceito |
| Tamanho do corpo | número inteiro/real 9–16 pt | T/L/S/O | 11 pt em todos | Confirmado no publication engine | B/C/E | Tipografia gerada pelo resolvedor |
| Entrelinha | número 1.20–2.20 | T/L/S/O | 1.55; 1.60; 1.70 | Confirmado no CSS gerado e PDFs/spike | B/C/E | |
| Alinhamento do corpo | `justify` ou `left` | T/L/S/O | justify; justify; left | Confirmado no CSS e Preview | B/C/E | Não há `right`/`center` no contrato atual |
| Recuo de primeira linha | número em `em`, faixa segura sugerida 0–3; boolean por classe | T/L/S/O | 1.25em; 1.15em; 0 | CSS confirmado no tema | B/C/E | Abertura e diálogo têm classes próprias |
| Espaço entre parágrafos | número em `em`, faixa segura sugerida 0–2 | T/L/S/O | 0.45em; 0.50em; 0.90em | CSS confirmado no tema | B/C/E | Mapear para `margin-bottom` |
| Hifenização | boolean/língua | T/L/S | não definido explicitamente | Não confirmado | Fora até spike | Não adicionar agora; depende de idioma/pacote e regra Vivliostyle |
| Viúvas | inteiro 1–3, preferência de CSS | T/L/S | 2 fixo | CSS `widows: 2` confirmado no publication engine | B/C | |
| Órfãs | inteiro 1–3 | T/L/S | 2 fixo | CSS `orphans: 2` confirmado no publication engine | B/C | |
| Cor do corpo | cor hexadecimal segura | T/L/S/O | #28231e; #2c2224; #263039 | Confirmado no tema | B/C/E | Tema já fornece cor; controle limitado a paleta/cor hexadecimal |

Na B1, hifenização fica explicitamente excluída: suporte do Vivliostyle e política de idioma não foram confirmados; requer spike antes de oferecer controle. As demais propriedades acima entram na B1 em nível de livro. Títulos/elementos e margens ficam para B2 e B3, respectivamente, em PRs separados.

## Títulos

| Propriedade | Tipo e faixa | Níveis | Atual por template | Vivliostyle / Viewer | Fase | Observação |
|---|---|---|---|---|---|---|
| Família | lista fechada empacotada | T/L/S/O | herda família do corpo | Confirmado por herança CSS | B/C/E | H1/H2/H3 podem herdar ou receber override futuro |
| Tamanho | 9–16 pt ou escala por nível | T/L/S/O | não fixado no manifesto; usa tamanho herdado do navegador/motor | Não confirmado por fixture dedicada | B/C/E | Definir controles por h1/h2/h3 em Zod |
| Peso | enum 400/600/700 | T/L/S | 400 h1 classic novel; 600 horror/modern; demais herdam 400 | Confirmado no theme.css | B/C | Classic horror/modern usam 600 |
| Caixa | `none`/`uppercase` | T/L/S | uppercase em h1 classic horror; demais none | Confirmado no CSS | B/C | |
| Espaçamento entre letras | comprimento em `em`, faixa -0.10–0.20 | T/L/S | -0.025em; 0.035em; 0.035em agregado h1/h2/h3 | Confirmado no CSS | B/C | Horror mantém 0.035em; classic novel não define |
| Alinhamento | `inherit`/`justify`/`left`/`right`/`center` | T/L/S | herda texto | Parte não confirmado; CSS standard previsto | B/C | Inventário não confunde herança com valor explícito |
| Espaço antes/depois | margens em `em`, faixa segura sugerida 0–4 | T/L/S | h1/h2 têm margens distintas; veja tema | CSS confirmado | B/C | Escopo por nível de título |
| Cor | hexadecimal segura | T/L/S | #29231d; #542d38; #172b3a | Confirmado no tema | B/C | |

## Elementos editoriais

| Propriedade | Tipo e faixa | Níveis | Atual por template | Vivliostyle / Viewer | Fase | Observação |
|---|---|---|---|---|---|---|
| Capitular | boolean + estilo fechado (`none`/`float`) | T/L/S/O | clássica flutua apenas classic novel; demais ausente | Confirmado no CSS gerado; Viewer/PDF | B/C/E | Chave fixada por template; O exige identificação estável |
| Citação | alinhamento, recuo, borda/estilo, cor | T/L/S/O | margens, bordas e estilos variam nos três temas | Confirmado no CSS do tema | B/E | Fase E exige objeto e proposta separada |
| Listas | margem e padding fechado, boolean marcador | T/L/S/O | margens/padding variantes | Confirmado no tema | B/E | Fase B pode controlar nível geral; objeto em E |
| Separador de cena | texto/símbolo fechado, margem, cor, tracking | T/L/S/O | `* * *`, variantes de margem/tracking/cor | Confirmado no PDF spike e tema | B/E | Símbolo livre não será permitido; usar enum |
| Imagem | largura máxima, alinhamento, margem, borda/raio | T/L/S/O | block, max-width 100%; margens e raio/grayscale variam | CSS confirmado; assets locais não disponíveis | E | TD-02 bloqueia preview/exportação local real |
| Nota de rodapé | visibilidade, família, tamanho, linha, borda | T/L/S/O | float footnote; 0.85em; borda no @footnote | Confirmado no CLI spike | B/C/E | O objeto depende de ancoragem estável |
| Sumário | quebra, alinhamento, estilo de leaders | T/L/S | quebra antes/depois; líderes com target-counter | Confirmado no CSS/PDF e teste de alvo | B/C/D | Mudanças devem preservar targets e página |
| Folha de rosto | alinhamento, min-height, quebra | T/L/S | centralizada, 70vh, quebra após página | CSS confirmado | B/C/D | Page master/fólio condicionado à Fase D |
| Diálogo | recuo/padding/borda | T/L/S/O | indent zero no clássico; padding/borda no moderno | Confirmado no tema | B/E | Heurística atual começa com travessão |
| Código | largura/layout e família herdada | T/L/S/O | `pre-wrap`, família herdada | CSS confirmado | Fora/Fase E | Perfil técnico não aprovado |

## Página

| Propriedade | Tipo e faixa | Níveis | Atual por template | Vivliostyle / Viewer | Fase | Observação |
|---|---|---|---|---|---|---|
| Formato físico | enum A4/A5/14×21/16×23 | L | seleção global por livro | Confirmado em ambos | A | Formato continua global |
| Margens | 8–40 mm por lado | T/L/S | tabela por template/formato | Confirmado no CSS @page e preview | B/C | Menores limites podem exigir segurança contra bleed |
| Margens esquerda/direita espelhadas | boolean | T/L/S | @page:left troca left/right | CSS confirmado | D | Implementar apenas após Page Master spike |
| Abertura de capítulo | enum `page`/`right`/`any` | T/L/S | capítulos começam nova página | `break-before: page` confirmado | B/D | Página par/ímpar depende do spike |
| Abertura de parte | enum `page`/`right`/`any` | T/L/S | partes começam nova página | `break-before: page` confirmado | B/D | |
| Quebras especiais | enum `page`/`left`/`right`/`avoid` | T/L/S/O | regras fixas por tipo | Parte não confirmada | D | Página esquerda/direita requer confirmação |
| Fólio visível | boolean | L/S/Page Master | oculto na primeira página; visível em demais | Confirmado em regras atuais | D | Distinguir visibilidade do contador |
| Contador lógico | inteiro/literal fechado | L/S/Page Master | contador CSS `counter(page)` | Confirmado parcialmente | D | Reinício não confirmado |
| Reinício de numeração | boolean + ponto/offset | L/S/Page Master | nenhum reinício declarado | Não confirmado | D | Spike obrigatório |
| Página física | derivada pelo motor | L/S/Page Master | não persistida | Não confirmado para branco par/ímpar | D | Não confundir com contador |
| Cabeçalhos | texto fechado/running head/ausente | L/S/Page Master | inexistentes no CSS atual | Não confirmado | D | Spike obrigatório |
| Rodapés | texto fechado/running foot/ausente | L/S/Page Master | apenas fólio central | Apenas padrão confirmado | D | Page Masters condicionam |
| Folha em branco | boolean/automática | L/S/Page Master | não declarada | Não confirmado | D | Spike obrigatório |

## Separação de herança

O resolvedor atual resolve template → ajustes do livro → ajustes da seção/capítulo. O formato físico permanece global na decisão vigente. Fase A não muda margens/tipografia efetivas: v3 é o formato compatível do design resolvido atual e v2 é convertido explicitamente.
