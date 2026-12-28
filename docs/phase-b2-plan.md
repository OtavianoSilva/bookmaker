# Plano da Fase B2 — títulos e elementos editoriais

> **Registro arquivado de fase concluída; não é a fila vigente.** O plano abaixo preserva decisões, parâmetros e evidências históricos da B2.1/B2.2. Na `main` auditada em 28/12/2026, B2.1/B2.2 e margens B3 estão integradas; o separador do editor e a fila foram corrigidos pelos PRs #16 e #17. O roadmap atual está em [ROADMAP.md](../ROADMAP.md), estado de controles em [docs/design-options.md](design-options.md), decisões em [docs/decisions.md](decisions.md) e auditoria em [docs/audit.md](audit.md). Datas/resultados abaixo são registros das sessões originais, não execuções desta etapa.

**Estado:** B2.1 entregue e verificada localmente em 2026-12-18, commit `cf7e040`; B2.2a feita e verificada localmente em 2026-12-19. B2.2b FEITA E VERIFICADA LOCALMENTE em 2026-12-19: `pnpm check`, spike 12/12, fidelity sem ampliar a matriz e dez ciclos de `pnpm test:flows` passaram; `git diff --check` passou. CI remoto não consultado; sem commit/push. B2.2 completa localmente. `EDITOR-SCENE-01` permanece parcial porque o node visível no manuscrito ainda usa símbolo fixo; conferir `docs/backlog.md`. B2 cobre overrides no nível do livro. Exceções de seção/capítulo e objeto permanecem para uma etapa posterior, conforme decisões vigentes.

## Objetivo

Permitir que a autora ajuste, por controles tipados e herdáveis, a hierarquia dos títulos e os elementos editoriais enumerados, preservando o tema como padrão e garantindo a mesma composição no Viewer e no PDF.

## Fatos do código e pré-condições

- Após B2.1, os três manifestos declaram defaults tipados para `h1`–`h3`; o bloco de elementos continua ausente e pertence à B2.2. `theme.css` contém regras diferentes para os títulos; defaults implícitos foram medidos em computed style no Chromium antes da normalização. O par de fidelidade com overrides passou no renderer PDF fixado, sem ampliar a matriz.
- A tipografia base do manifesto é 11 pt. A família do título atualmente herda o corpo. O CSS atual dá ao clássico peso 400 em h1; horror e moderno dão peso 600 ao conjunto h1–h3. Horror transforma h1 em maiúsculas; o tema moderno define `letter-spacing: -.025em` em h1 e horror `.035em` em h1–h3. As margens de h1/h2 diferem; h3 não tem regra explícita de margem nos temas.
- A abertura é detectada no compilador e recebe `.chapter-opening-paragraph`; diálogo e separador também são `<p>` (`p.dialogue`, `p.scene-break`). Citações são `<blockquote>`, listas usam `ul/ol/li`, e nota de rodapé é `span.footnote`.
- O capitular é uma regra condicional fixa a `templateId === "classic-novel"` em `packages/publication-engine/src/index.ts`, com `float:left` e `font-size:2.8em`.
- O armazenamento atual é `BookDesign.customOptions` JSON: `schemaVersion: 3`, `resolvedDesign` e `overrides`; B1 grava `overrides.book.typography` e B2.1 grava `overrides.book.headings`. A B2.2 acrescentará `elements` em `overrides.book`, sem migration se a estrutura JSON bastar.
- P19 exige ausência como herança, `false`/`0` explícitos, preservação em troca de tema/formato, aviso para valores não suportados, controles fechados e nenhuma regra de tema vencendo um override. O cabeçalho de P4 foi reconciliado com a aprovação registrada em P19; isso não amplia seu escopo. Decisões D-a/D-b registram controles independentes h1–h3 e alinhamento de título sem `justify`. Decisões de elementos editoriais seguem pendentes para B2.2.
- B1.1 resolveu TD-11: o HTML real usa `<main class="book-publication">`; overrides ancoram nessa raiz e respeitam exceções por classe, sem `!important`. Definição de parágrafo comum e ordem template → livro/tipografia → livro/títulos-elementos → seção estão em P20. B2 deve preservar esse contrato e testar computed styles no HTML compilado.

## Fora do escopo

- Margens (B3), Page Masters, fólio, abertura/quebra de página e exceções de seção/capítulo ou objeto.
- Imagens e assets remotos: TD-02 continua bloqueando a funcionalidade; nenhum controle de imagem será exposto.
- CSS, HTML, símbolo de separador ou outros textos tipográficos livres; extensões/plugin de tema; templates do usuário; novo perfil editorial.
- Alterações no documento Tiptap, IDs semânticos, conteúdo dos livros, schema relacional ou migration de banco, salvo necessidade demonstrada e aprovada em revisão separada.

## Propriedades e padrões a levar para schema/UI

Em todas as linhas, a ausência herda o valor do tema. As faixas abaixo são propostas fechadas para a implementação e devem ser revistas contra os valores computados do renderer antes de virar contrato. `inherit` é um estado de controle, não CSS livre.

### Títulos por nível

| Nível / propriedade | Tipo e faixa proposta | Romance clássico | Clássico de horror | Romance moderno | Aceite verificável |
|---|---|---|---|---|---|
| h1/h2/h3 — família | `inherit` ou enum Cormorant Garamond/Lora/Montserrat | Lora herdada | Cormorant Garamond herdada | Montserrat herdada | família computada e fonte WOFF2 empacotada no Viewer/PDF |
| h1/h2/h3 — tamanho | 9–36 pt, valor independente por nível | herdado; UA atual (h1 2em, h2 1.5em, h3 1.17em em Chromium) | igual, sem regra de tamanho nos temas | igual | override computado no nível escolhido; outros níveis preservados |
| h1/h2/h3 — peso | enum `400/600/700` | h1 `400`; h2/h3 UA `700` | `600` em h1–h3 | `600` em h1–h3 | pesos computados correspondem ao controle e aos assets disponíveis |
| h1/h2/h3 — caixa | enum `none/uppercase` | `none` | h1 `uppercase`; h2/h3 `none` | `none` | texto visual muda sem alterar texto/âncora semântica |
| h1/h2/h3 — tracking | -0.10–0.20 em | h1–h3 herdado/normal (0) | `.035em` | h1 `-.025em`; h2/h3 herdado/normal | `letter-spacing` computado respeita herança e override explícito |
| h1/h2/h3 — alinhamento | enum `inherit/left/center/right` | corpo `justify` | corpo `justify` | corpo `left` | computed style por nível; herança volta ao tema ao restaurar; `justify` não é override permitido |
| h1/h2/h3 — espaço antes/depois | 0–4 em, campos separados | h1 `2.2/1.8`; h2 `1.8/1`; h3 UA `1/1` | h1 `2.4/1.7`; h2 `1.8/1`; h3 UA `1/1` | h1 `1.8/1.2`; h2 `1.5/.8`; h3 UA `1/1` | geometria do título medida em HTML/PDF; nenhum nível não editado muda |
| h1/h2/h3 — cor | `inherit` ou `#RRGGBB` validado | `#29231d` | `#542d38` | `#172b3a` | cor computada no nível selecionado; aceitar apenas hex estrito |

Os valores “UA” são a referência observada no Chromium com corpo 11 pt, não defaults a codificar cegamente. O fixture deve fixar seus valores computados por template/renderer antes da implementação e confirmar equivalência no Vivliostyle.

### Elementos editoriais

| Elemento / propriedade | Tipo e faixa proposta | Romance clássico | Clássico de horror | Romance moderno | Aceite verificável |
|---|---|---|---|---|---|
| Capitular — habilitar/estilo | boolean + enum `none/float` | `true/float`, 2.8em | `false/none` | `false/none` | default idêntico ao atual; 2.8em relativo ao corpo e proporção constante quando o tamanho muda |
| Citação — alinhamento/recuo | enum `inherit/left/justify/center/right`; 0–4 em | alinhamento herdado, recuo lateral `2em` | herdado, `1.8em` | `inherit/left`, sem margem lateral | CSS computado; só blockquote alterado |
| Citação — apresentação/cor | enum `plain/left-rule`; espessura 0–4 px; cor herdada ou hex; itálico boolean | `plain`, itálico, sem borda, herdada | `left-rule`, 2 px `#7b4a56`, itálico | `left-rule`, 3 px `#5f879d`, fundo/padding atual `.2em 1em`, cor `#445b68` | PDF real mantém regras de quebra e não altera parágrafos comuns |
| Lista — margem/padding | 0–4 em por lado | ul/ol `.8em 0 1em 1.6em`, padding 0; item `.25em 0`, `.2em` | `.9em 0 1.1em 1.7em`; item `.3em 0`, `.2em` | `1em 0 1.2em 1.5em`; item `.45em 0`, `.35em` | lista ordenada/não ordenada mantém ordem, marcador e indentação independente |
| Lista — marcador | boolean fechado | visível | visível | visível | desligar/religar sem modificar conteúdo JSON ou ordem |
| Separador — símbolo | enum fechado `asterisks-3`, `asterisk`, `em-dash` (sem texto livre) | `asterisks-3` (`* * *`) | igual | igual | HTML/PDF só emitem o texto do enum; conteúdo malicioso e chaves desconhecidas recusados |
| Separador — espaço/tracking/cor | espaço 0–4 em; tracking -0.10–1 em; `inherit` ou hex | `1.7em`, `.45em`, cor herdada do corpo | `1.8em`, `.55em`, `#7b4a56` | `2.2em`, `.35em`, `#537488` | segue centralizado; seus defaults coloridos continuam do tema |
| Diálogo — estilo/recuo | enum `plain/left-rule`; recuo 0–3 em; borda 0–4 px | `plain`, indent 0 | `plain`, indent 0 | `left-rule`, padding `.7em`, regra 2 px `#c8d5dd` | seletor de diálogo muda apenas `p.dialogue`; opening/scene-break permanecem intactos |
| Nota — tamanho/família/linha | tamanho relativo `.75–1em`; família `inherit` ou enum empacotado; linha 1.2–2.2 ou inherit | `.85em`, família/linha herdadas | `.85em`, família/linha herdadas | `.85em`, família/linha herdadas | `.85em` permanece relativo ao novo tamanho corporal; fonte/linha computadas |
| Nota — cor/borda/visibilidade | cor herdada ou hex; enum `none/top-rule`; boolean visível | `#65563e`, `top-rule`, visível | `#68414a`, `top-rule`, visível | `#516b79`, `top-rule`, visível | footnote real no PDF, sem afetar marcador ou texto âncora; preview apresenta fallback legível |

As listas de símbolos e os enums de estilo são recomendações, não aprovação para novos adornos. Não oferecer opção cujo suporte no template não tenha fixture e aviso de incompatibilidade.

## Armazenamento e compatibilidade

1. Manter `BookDesign.customOptions.schemaVersion: 3` e a forma de `resolvedDesign`; acrescentar somente `overrides.book.headings` e `overrides.book.elements` ao lado de `typography`.
2. Estender o Zod estrito de overrides do livro com schemas estritos por nível/elemento, enums fechados, booleanos explícitos, faixas finitas e cores hex. O request rejeita chaves desconhecidas; a leitura antiga v1/v2/v3 continua válida.
3. Dados anteriores não têm as novas chaves: tratá-las como ausência/herança, sem reescrita automática nem migration. `GET` devolve vazio/ausente conforme contrato final; `PUT` parcial preserva siblings existentes. Troca de template/formato atualiza `resolvedDesign`, preservando `headings/elements` inclusive se o template não os suporta, e devolve aviso em vez de descartá-los.
4. A serialização/restore deve manter campos reservados de B1 e futuras camadas. Testar ida e volta da JSON antiga sem perda; versionar somente se a forma do documento de overrides mudar incompativelmente, não por acrescentar propriedades opcionais.
5. Preview e exportação usam a mesma função de resolução e CSS, sobre o HTML real do compilador (`main.book-publication`). Seletor/camada deve respeitar classes semânticas da abertura, diálogo, cena, citação, lista e nota; evitar `!important` e regras genéricas que incluam classes excepcionais. Mudanças de cascata precisam demonstrar computed style e CSS de snapshot sem override idênticos.

## Testes e critérios de aceite

- **Unidade/schema:** herança por cada template; override e restauração; `false`/`0`; faixas e enums; keys desconhecidas; preservação e aviso ao trocar tema; snapshots de CSS sem override byte a byte iguais.
- **Motor/renderer:** em Chromium sobre HTML compilado, computed style de h1/h2/h3 e cada elemento; verificar pseudo-elemento `::first-letter`, composição do capitular, especificidade, cores intencionais, diálogo e separador. Não usar substring de CSS como única asserção.
- **API:** GET/PUT, posse 404, validação estrita, parcial preserva irmãos, objeto vazio restaura somente a camada solicitada, troca de template não apaga escolhas não suportadas, leitura de customOptions v1/v2/v3, serialização sem migration.
- **UI E2E:** cada controle com rótulo acessível, `data-testid`, indicação herdado/override, restaurar por item e total; alteração imediata na prévia, aba Prévia apenas persistida; trocar template não perde valores.
- **PDF real:** gerar ao menos um PDF por PR com Vivliostyle fixado; validar texto, fontes embutidas e propriedades renderizadas com fixture adequada (incluindo uma nota de rodapé e uma capitular). Guardar resultado verificável.
- **Paridade:** adaptar um par já existente de `test:fidelity` para usar overrides de headings/elements, sem aumentar a matriz 2/12. O mesmo pacote/revisão é medido no Viewer e no PDF; verificar geometria/conteúdo e os sinais tipográficos disponíveis.
- Cada teste deve falhar se o comportamento correspondente estiver ausente; antes do PR, registrar uma execução negativa contra uma versão isolada do motor anterior e uma execução positiva após implementação.

## Riscos e mitigação

| Risco | Mitigação |
|---|---|
| CSS do tema e seletores semânticos entram em conflito | HTML real + computed style em Chromium por template; ordem explícita, seletores específicos e sem `!important` sem justificativa documentada |
| h3 depende do CSS user-agent e pode variar entre renderers | Registrar baseline de versões fixas, adicionar regra de normalização apenas se preservar os hashes e a aparência atual; paridade PDF/Viewer no par existente |
| tamanho/margens de títulos alteram paginação, sumário e destinos | PDFs reais, asserts de páginas/âncoras e teste de regressão do TOC |
| nota de rodapé usa float e pseudo-elementos próprios do Vivliostyle | separar medições do preview (fallback screen) e impressão; conferir PDF real e posição do marcador |
| capitular fica acoplada ao ID do template | mover default para campo tipado do manifesto e manter regra idêntica quando ausente; snapshot byte a byte sem override |
| dados preservados, mas não suportados pelo tema escolhido | guardar o valor e exibir aviso; nunca apagar ou normalizar silenciosamente |
| alteração de manifesto acidentalmente altera hashes publicados | baseline dos três CSS e validação de compatibilidade sem overrides antes de aceitar |

## Divisão sugerida de PRs

1. **B2.1 — Títulos — entregue localmente em 2026-12-18:** inventário/normalização dos defaults computed; schema opcional `headings` no manifesto; resolver, API/UI por h1/h2/h3; HTML computed tests e PDF real; snapshots sem override e paridade no par já existente. Evidência e limites no registro B2.1 do ROADMAP. Não tocar nos controles de elementos.
2. **B2.2a — Separador, capitular e nota — FEITA E VERIFICADA localmente em 2026-12-19:** defaults tipados, overrides opcionais do livro, UI/API/resolver e computed tests; matriz real de 3 templates × 4 símbolos passou 12/12. `* * *`, `*` e `—` foram extraídos e centralizados no PDF; a régua teve geometria/borda no HTML de impressão e tinta no raster PDF. `pnpm check`, spike 12/12, fidelity e `git diff --check` passaram. CI remoto não consultado.
3. **B2.2b — Citação, diálogo e toolbar do separador — FEITA E VERIFICADA LOCALMENTE em 2026-12-19:** schema Zod, merge API parcial com 400 para dados inválidos, resolver/CSS ancorado em `.book-publication` e sem `!important`, controles com `NumericInput` compartilhado e restauração herdada. O par existente `classic-novel/A4` da fidelity recebe citação e diálogo reais, sem ampliar a matriz; Viewer/PDF passaram com 5 páginas, geometria em até 0,5 mm e conteúdo/ordem iguais. `EDITOR-LIST-01` corrigido com CSS pequeno/computed no Chromium. `EDITOR-SCENE-01` parcial: o botão mostra o símbolo efetivo e insere `sceneBreak`, mas a representação do node dentro do manuscrito ainda é fixa. D-5 a D-7, D-9 e D-10 registradas em `docs/decisions.md`. CI não consultado; sem commit/push.

B2.2 depende da cascata e contrato JSON estabilizados em B2.1. Margens, escopo por seção e objetos individuais continuam fora; não abrir B3 até aceite e revisão da B2.

## Perguntas para Otaviano

1. Para h1/h2/h3, aprova controles independentes por nível? **Respondida em D-a (2026-12-18):** sim, um grupo por nível, herança como estado inicial; campo ausente mantém comportamento atual.
2. Símbolos do separador: **respondida em D-1 (2026-12-18)**; usar `* * *`, `*`, `—` e régua fina, condicionados à validação de fontes/Preview/PDF.
3. Visibilidade da nota: **respondida em D-2 (2026-12-18)**; sempre visível, sem controle de ocultação.
4. Capitular: **respondida em D-3 (2026-12-18)**; booleano herdável, ligada somente no clássico e com float 2.8em.
5. Alinhamento: títulos seguem D-b (`inherit/left/center/right`, sem `justify`). Citação e diálogo seguem D-5, com `justify` permitido; alinhamento por parágrafo permanece fora conforme D-4/D-7.
