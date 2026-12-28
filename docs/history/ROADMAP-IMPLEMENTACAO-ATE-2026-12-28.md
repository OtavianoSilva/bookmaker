# Histórico de execução até 28/12/2026

> Arquivo preservado na reestruturação do planejamento. O estado vigente, próximas entregas e critérios estão em [ROADMAP.md](../../ROADMAP.md). Este histórico registra fatos e verificações das datas originais; não significa que esses testes tenham sido executados nesta sessão. Links internos foram ajustados para continuar apontando aos documentos preservados. main auditada: c3be9550bde759720b3cff695ab2fb7c38be34c1.

---

Este arquivo contém a única ordem de trabalho vigente. O conteúdo integral do roteiro anterior, inclusive registros e etapas adiadas, foi preservado sem edição em [docs/history/ROADMAP-HISTORICO.md](ROADMAP-HISTORICO.md). Decisões e propostas estão em [docs/decisions.md](../decisions.md); dívida técnica está em [docs/backlog.md](../backlog.md).

## Próximo passo

**B1.1, B2.1, B2.2a, B2.2b e B3 estão FEITAS E VERIFICADAS LOCALMENTE (B3 em 2026-12-26).** B3: `pnpm.cmd check` (typecheck, lint, `test:unit`, build, `test:integration` e `test:e2e`) e `git diff --check` passaram na branch `feat/book-design-b3` usando apenas bancos `_test`. CI remoto não consultado. Próximos itens da fila: `EDITOR-SCENE-01` (sincronizar o glifo visível do node `sceneBreak` no manuscrito), bugs relatados pelo autor (P1), `TD-04` (fila de exportação) e Etapa 7B.

## Fase A — inventário e compatibilidade

**Estado: FEITO MAS NÃO VERIFICADO para o gate de estabilidade de fluxos desta revisão.** Inventário em `docs/design-options.md`; P19 registrada em `docs/decisions.md`; resolvedor v3, conversão explícita v2→v3, dados v1 pelo catálogo e erro claro para v2/v3 corrompidos implementados. Overrides são armazenados em chave própria separada do design resolvido e a API preserva a chave ao trocar template/formato. PR #7 foi mesclado na `main` em `31538d1`. Node.js `v24.24.0`, pnpm `9.15.9`; `pnpm check` passou uma vez em 16/12/2026 após corrigir o fixture do job v2. A tentativa de dez ciclos de `pnpm test:flows` parou no ciclo 1/10 por falha na asserção do marcador CSS do fixture; 0 ciclos completos passaram antes da falha. Não declarar o gate 10/10 verificado; TD-09 permanece no backlog. Vivliostyle spike passou em 12/12 PDFs e fidelidade passou nos dois pares executados. Não há migração de banco nesta fase.

## Estado por etapa

| Etapa | Estado | Histórico |
|---|---|---|
| 1–3 | Concluídas; Etapa 3 mantém ressalvas registradas | [Histórico](ROADMAP-HISTORICO.md) |
| 3.1 | Concluída e verificada | [Histórico](ROADMAP-HISTORICO.md) |
| 3.2 | Concluída e verificada em 14/12/2026 | [Histórico](ROADMAP-HISTORICO.md) |
| 4 | Concluída e verificada | [Histórico](ROADMAP-HISTORICO.md) |
| 5 | Concluída; publicação real validada | [Histórico](ROADMAP-HISTORICO.md) |
| 6A | POC concluída; não é a UI do produto | [Histórico](ROADMAP-HISTORICO.md) |
| 6B.1–6B.3 | Integradas na `main`; comparação Viewer/PDF cobre 2 de 12 pares | [Histórico](ROADMAP-HISTORICO.md) |
| 6C | Integrada na `main`; merge do PR #6 confirmado no commit `626ba73` | [Etapa 6C](#etapa-6c--preview-funcional) |
| Correções da prévia | Integradas na `main` pelo PR #8 em 17/12/2026 | Merge `69fdcce`; evidência local e CI do commit `fe02fc0` registrada abaixo |
| Fase B1 — texto no nível do livro | FEITO E VERIFICADO após B1.1; PR #9 (`de7aa0f`) + correção B1.1 | Cinco propriedades estavam inertes até a B1.1; CI remoto do merge não consultado |
| Fase B1.1 — precedência de overrides | FEITO E VERIFICADO em 18/12/2026; commits registrados abaixo | TD-11 resolvido; teste negativo/positivo e paridade com ressalva do spike |
| Fase B2.1 — títulos h1–h3 | Implementada e verificada localmente em 18/12/2026; CI não consultado | Registro abaixo; B2.2 segue separada |
| Fase B2.2a — separador, capitular e nota | FEITO E VERIFICADO localmente em 19/12/2026; CI não consultado | Matriz 12/12 e gates locais verdes; sem commit/push |
| Fase B2.2b — citação e diálogo | FEITO E VERIFICADO localmente em 19/12/2026; CI não consultado | Registro B2.2b abaixo; B2.2 completa localmente |
| Fase B3 — margens | FEITO E VERIFICADO localmente em 26/12/2026; CI não consultado | Branch `feat/book-design-b3`; `pnpm.cmd check` e `git diff --check` verdes |
| 7 | Planejada após Correções da prévia: 7B; fazer 7A apenas se necessário | [Histórico](ROADMAP-HISTORICO.md) |
| 7D | Adiada; aguarda gatilho e confirmação do autor | [Etapa 7D](#etapa-7d-acabamento-visual-e-microinterações) |
| 8 | Adiada conforme gatilho abaixo | [Histórico](ROADMAP-HISTORICO.md) |
| 9–10 | Adiadas conforme gatilho abaixo | [Histórico](ROADMAP-HISTORICO.md) |

## Fase B2.2b — citação, diálogo e editor

**Estado: FEITO E VERIFICADO LOCALMENTE em 2026-12-19.** B2.2 está completa localmente; `EDITOR-SCENE-01` permanece parcial conforme backlog. B3 não iniciada. CI remoto não consultado. Sem Git de escrita, commit ou push.

| Elemento/propriedade por template | Antes (tema, B1 ativo) | Depois | Esperado |
|---|---|---|---|
| `classic-novel` — citação: recuo/cor/alinhamento | 2 em / `rgb(18,52,86)` / herdado | 1,25 em por lado / `rgb(18,52,86)` / right | só `blockquote`; valores do override |
| `classic-novel` — diálogo: recuo/cor/alinhamento | 0 em / `rgb(18,52,86)` / herdado | 0,75 em por lado / `rgb(101,67,33)` / center | só `p.dialogue`; valores do override |
| `classic-horror` — citação: recuo/cor/alinhamento | 1,8 em / `rgb(18,52,86)` / herdado | 1,25 em por lado / `rgb(18,52,86)` / right | só `blockquote`; valores do override |
| `classic-horror` — diálogo: recuo/cor/alinhamento | 0 em / `rgb(18,52,86)` / herdado | 0,75 em por lado / `rgb(101,67,33)` / center | só `p.dialogue`; valores do override |
| `modern-novel` — citação: recuo/cor/alinhamento | 0 em / `rgb(68,91,104)` / herdado | 1,25 em por lado / `rgb(18,52,86)` / right | só `blockquote`; valores do override |
| `modern-novel` — diálogo: recuo/cor/alinhamento | 0 em / `rgb(18,52,86)` / herdado | 0,75 em por lado / `rgb(101,67,33)` / center | só `p.dialogue`; valores do override |

O harness computed verificou os mesmos valores nos três templates e manteve sem alteração parágrafo comum, abertura, separador, capitular, nota, h1–h3 e lista com B1/B2.1 ativos; a rodada B2.2a já tem computed próprio de capitular, nota e separador. Zod rejeitou enums, hex, faixas e chaves inválidas. Manifestos legados sem a chave nova continuaram válidos. Snapshots dos três templates passaram com CSS sem override byte a byte estável: SHA-256 `classic-novel` `4281b94ace5391998e43578771db178f914c78816226d2d52996b0ce1a3b3108`, `modern-novel` `b65796c1cc9e00cbcba0f9c191beb2b8cca589ecd6815d57320258626a4070fd`, `classic-horror` `a327c1ee193d72300b4d30f14563f5575ffd11b237abe451608111d7cfc3b3a6`.

**Failure → correção → aprovação:** o registro da execução negativa anterior informa que schema/API aceitavam `quote` e `dialogue`, mas a normalização descartava essas chaves e o CSS não as aplicava; o computed falhava nos valores dos alvos. Essa execução veio do log da retomada anterior e não foi repetida nesta sessão. Nesta sessão, o teste computed passou nos três templates e o E2E confirmou Preview atualizado. `EDITOR-LIST-01` foi diagnosticado: faltavam regras de `ul/ol/li`; computed no editor retornou `disc`, padding de 27 px e `list-item`. O E2E confirma botão `*`, inserção e persistência do node `sceneBreak`, mas seu glifo no manuscrito permanece fixo `⁂`; por isso `EDITOR-SCENE-01` é parcial.

**Gates locais:** Node `v24.24.0`, pnpm `9.15.9`; `pnpm check` passou; `pnpm test:publication-spike` passou 12/12; `pnpm --filter @bookmaker/publication-engine test:fidelity` passou nos dois pares existentes: `classic-novel/A4` com citação/diálogo reais teve Viewer/PDF 5/5 páginas, geometria até 0,5 mm e conteúdo/ordem iguais; `classic-horror/A5` permaneceu 7/7. `pnpm test:flows` passou dez ciclos consecutivos, todos exit 0; a mensagem isolada “não conseguiu consultar o próximo job” não apareceu em nenhum log. `git diff --check` passou após revisão dos documentos. Integrações usaram bancos `_test`; nenhuma escrita no banco de desenvolvimento, migration ou seed. O teste computed precisou ser executado fora do sandbox depois de três falhas ambientais iguais (`uv_os_get_passwd returned ENOMEM`); passou na execução externa. CI não consultado: conferir a aba Actions antes de integração.

**Arquivos alterados nesta retomada:** `packages/publication-engine/scripts/test-preview-fidelity.ts`, `docs/backlog.md`, `docs/decisions.md`, `docs/phase-b2-plan.md` e este arquivo; mudanças anteriores da rodada permanecem nos arquivos de UI, CSS, motor e E2E. Capturas `docs/evidence/phase-b1/publication-designer-1280x900.png` e `1366x768.png` também aparecem modificadas no estado recebido.

**Commit sugerido:** `Complete book quote and dialogue overrides`.

## Correções da prévia (antes da Fase B)

**Estado: FEITO E VERIFICADO localmente e no CI; PR #8 integrado na `main` pelo merge `69fdcce`.** Base do PR: PR #7 mesclado na `main` pelo commit `31538d1`.

**Verificação local em 2026-12-17:** Node.js `v24.24.0`, pnpm `9.15.9`; `pnpm check` passou; `pnpm test:flows` da raiz passou em 10/10 ciclos consecutivos (cada ciclo executa `pnpm check`). O E2E confirmou a página completa dentro do viewport do Viewer em 1280×900 e 1366×768; a asserção antiga, baseada apenas na altura do iframe, foi substituída por medição dos contêineres da página e do viewport. A falha original reproduzida media a página em 746,7×1056 px e o viewport em 1206×840 px. O Viewer agora recebe zoom numérico calculado pelo formato físico e espaço disponível e o recalcula ao redimensionar; `@vivliostyle/viewer` permanece intacto. O download E2E usa mouse com `scrollIntoViewIfNeeded()` seguido de `click()` e passou.

Capturas finais do E2E: [1280×900](../evidence/preview-fixes/preview-viewer-1280x900.png) e [1366×768](../evidence/preview-fixes/preview-viewer-1366x768.png). Testes de banco usaram somente bancos `_test`; nenhuma migration, seed ou escrita foi executada no banco de desenvolvimento. CI do commit `fe02fc0` passou em 17/12/2026, run [50079389383](https://github.com/OtavianoSilva/bookmaker/actions/runs/50079389383). Imagens HTTPS continuam sem suporte na prévia e aguardam decisão do autor conforme TD-02.

## Fila priorizada

1. **Fase B2:** revisar `docs/phase-b2-plan.md` e responder às perguntas abertas antes de iniciar B2.1; implementação em PRs B2.1/B2.2 separados.
2. **Fase B3:** margens, em PR separado, depois do aceite da B2.
3. **P1 — Bugs relatados pelo autor:** lista não fornecida; permanece pendente de registro.
4. **P1 — TD-04:** determinar a causa raiz da instabilidade da fila de exportação; ver [backlog](../backlog.md#td-04-fila-de-exportação).

## Fase B1 — texto no nível do livro

**Estado: FEITO E VERIFICADO.** PR #9 (`de7aa0f`) entregou os controles; indentEm, paragraphSpacingEm, widows, orphans e color só passaram a atingir o HTML publicado com a correção B1.1 abaixo. A aba Actions de `de7aa0f` não foi consultada nesta revisão.

- O resolvedor puro aplica template → livro. Os overrides tipográficos são estritos e limitados a famílias empacotadas, faixas numéricas e cores hexadecimais; trocar template/formato preserva escolhas. O storage mantém as outras camadas reservadas na Fase A.
- A API lê e grava seleção e overrides na mesma transação; campo omitido preserva, `null` restaura uma propriedade e `overrides: {}` restaura todas as escolhas do livro. A UI mostra herança/override e restauração por propriedade e total.
- A prévia de página reflete alterações não salvas. A aba Prévia paginada usa o design persistido. Preview e PDF empacotam a fonte selecionada.
- Hifenização não entrou: o suporte do Vivliostyle e a política por idioma não foram confirmados; requer spike. Elementos editoriais (B2.2) e margens (B3) não foram iniciados.
- Sem overrides, os hashes CSS dos três templates permaneceram idênticos. **Reconciliação do failure-first:** o relatório da entrega anterior declarou que os testes sem implementação não foram executados; a frase anterior deste roadmap dizendo que falharam contra `origin/main` não tinha evidência de execução e foi removida. Comparação de fonte confirmou que `69fdcce` não exportava `applyBookDesignOverrides`, importado pelo novo teste do motor, mas não foi executada uma rodada negativa isolada; logo a afirmação demonstrada é “não executada”, e não “falhou”.

Na B1.1, o teste computed executado antes da correção falhou: `classic-novel` manteve indent 1.25em, espaçamento 0.45em, widows/orphans 2 e cor #28231e. Depois da correção, o mesmo teste passou nos três templates; os snapshots sem override permaneceram inalterados. O teste B1 anterior era fraco porque verificava a presença textual das declarações no CSS, sem provar que os seletores casavam com o `<main class="book-publication">`.

### Registro B1.1 — correção TD-11 (2026-12-18)

Overrides ancorados em `.book-publication`, sem `!important`, preservando classes excepcionais e propriedades tipográficas já aplicadas no design resolvido. `buildBookTypographyOverrideCss` aplica indentação somente ao parágrafo comum; espaçamento exclui `.scene-break`; widows/orphans alcançam todos os parágrafos; cor é herdada da raiz e temas mantêm cores próprias de títulos, separador, citação moderna e nota.

**Execuções:** `pnpm --filter @bookmaker/publication-engine exec tsx scripts/test-book-typography-computed.ts` falhou antes da correção e passou depois; `pnpm --filter @bookmaker/publication-engine test:fidelity` passou com `classic-novel/A4` usando os cinco overrides (Viewer/PDF 6/6 páginas, geometria 0,5 mm, conteúdo/ordem aprovados); diferenças raster ficaram na faixa diagnóstica `antialiasing-e-rasterizacao`. O harness não mede indentação/espaçamento isoladamente no PDF. `pnpm test:publication-spike` passou 12/12 PDFs sem override, pois o script não oferece gancho para overrides. `pnpm check` falhou primeiro no typecheck, depois no E2E por asserções antigas de `!important`; após corrigir o filtro de valores `null` e fortalecer o E2E com computed styles, passou integralmente. `git diff --check` passou. Node `v24.24.0`, pnpm `9.15.9`; nenhuma escrita no banco de desenvolvimento.

**Commits:** registros/plano `0d1033b`, `1f1a185`; correção `f977d97`. **CI:** não consultado; `gh` indisponível e a API pública encerrou a conexão.

Capturas da interface: [1280×900](../evidence/phase-b1/publication-designer-1280x900.png) e [1366×768](../evidence/phase-b1/publication-designer-1366x768.png).

## Correção B2.1-fix — validação dos campos numéricos

**Estado: FEITO E VERIFICADO LOCALMENTE em 18/12/2026.** Branch `fix/book-design-numeric-input`, criada a partir de `origin/main` `3f1c1ce` (merge contém `cf7e040` e `b824b81`). `pnpm check` passou integralmente nesta rodada. CI remoto não consultado.

- Diagnóstico: inputs numéricos em `PublicationDesigner.tsx` convertiam cada edição com `Number()` e gravavam overrides sem validar. O rerender calcula `resolvedDesign` por `applyBookDesignOverrides` (`packages/publication-engine/src/index.ts`), cujo `parseOrThrow` lança se um override viola os schemas; a exceção nasce durante render, fora do tratamento de erro do `fetch`. API `PUT /api/books/[id]/design` já usa `safeParse` e retorna HTTP 400 para entrada inválida.
- Correção: `NumericInput` compartilhado mantém draft textual, aceita apenas valor finito na faixa, mantém último design válido no Preview e exibe erro inline com faixa. Nenhum schema/faixa mudou. Vazio/inválido preserva o último valor; restauração é explícita, conforme D-numeric-draft.
- Campos cobertos: seis campos do corpo (size 9–16 pt; line-height 1.2–2.2; indent 0–3 em; espaçamento 0–2 em; viúvas/órfãs inteiros 1–3) e quatro por título h1–h3 (size 9–36 pt; tracking -0.1–0.2 em; antes/depois 0–4 em). Peso 400/600/700 é enum em seletor. O E2E percorreu entradas abaixo/acima, vazia, texto, negativo e vírgula; ponto decimal válido dentro da faixa. A execução chegou à asserção posterior do Viewer, evidenciando que os casos de campo passaram.
- API: teste HTTP direto para `typography.sizePt: 8` recebeu 400 e mensagem coerente tanto na base antiga quanto na branch; a validação de servidor já existia antes da correção UI.
- Regressão: unitários de publication-engine passaram, incluindo snapshots HTML/CSS dos três templates sem override byte a byte.
- **Execuções locais:** `pnpm check` passou completo, incluindo E2E; `pnpm test:publication-spike` passou 12/12 PDFs reais; `pnpm --filter @bookmaker/publication-engine test:fidelity` passou nos pares configurados após permissão para contornar `EPERM` lendo tsx; `git diff --check` passou. Node `v24.24.0`, pnpm `9.15.9`. Nenhuma migration/seed ou escrita no banco de desenvolvimento; integrações usaram `_test`.
- **Failure-first:** na worktree limpa `origin/main` `3f1c1cee`, o mesmo E2E com os testes novos falhou na UI após digitar `8`: capturou pageerror `Overrides do livro inválido: typography.sizePt: Too small: expected number to be >=9` e assertou ausência de erro inline (`0 !== 1`). A verificação HTTP da API passou (400), pois já era tratada antes da mudança. Na branch, os mesmos casos numéricos e a API passaram; `pnpm check` repetiu o E2E e passou integralmente. A primeira execução dos testes novos teve um valor incorreto no teste de tracking (`1.5` fora da faixa), corrigido para `0.15` antes desta rodada.
- **Diagnóstico da falha de viewport anterior:** asserção em `apps/web/scripts/test-book-flows.ts:626–628`, que exige que a página inteira esteja dentro de `#vivliostyle-viewer-viewport` após `setViewportSize(1366, 768)` (linha 607). O viewport calculado mediu 708 px, conforme esperado (768 menos 60 px reservados); na execução que falhou, a página permaneceu sem zoom (793,7×1122,5 px, y=36), embora `PreviewWorkspace.tsx:69–76` calcule zoom para caber na altura disponível. Na worktree limpa, o E2E original passou nessa mesma asserção; na branch, houve falha intermitente anterior e duas execuções posteriores passaram (E2E atualizado e `pnpm check`). Evidência indica corrida na atualização do zoom/iframe após resize, não viewport físico menor nem regressão permanente causada pelos campos. Registrado como TD-14 no backlog; a asserção foi mantida.
- Lista/editor: código chama `toggleBulletList`/`toggleOrderedList` do StarterKit; `.tiptap-surface` não tem regra explícita para `ul/ol/li`, possível causa visual a confirmar em diagnóstico interativo. Separador é `<hr.scene-break>` estilizado por `::after { content: "⁂" }`, hoje fixo, não acompanha símbolo do template; sem correção.
- CI: não consultado; verificar a aba Actions antes de integração.

## Fase B2.1 — tipografia de títulos h1–h3

**Estado: FEITO E VERIFICADO LOCALMENTE em 18/12/2026. CI remoto não consultado.** Base `origin/main` `9d6c1ce`; branch `feat/book-design-b2-1`. O escopo inclui defaults medidos/normalizados, schema opcional `headings`, overrides no nível do livro, resolver, API e três grupos de controles, testes computed e validação PDF/fidelidade. B2.2 (elementos editoriais), B3 (margens), escopos locais, Tiptap e migrations permanecem fora.

**Evidência de testes:** execução negativa de `pnpm --filter @bookmaker/publication-engine exec tsx scripts/test-book-headings-computed.ts` contra a base atual falhou: os três manifestos rejeitavam a chave opcional `headings` (`manifestos devem aceitar o schema opcional headings`). Após a implementação, `pnpm --filter @bookmaker/publication-engine test:unit` passou, incluindo medições computadas por nível, rejeições Zod, compatibilidade com manifesto antigo, regressões B1 e snapshots byte a byte. `test-book-typography-computed.ts` mede também a mídia `print` (classic-novel/A4): indent ~2em, espaçamento ~1.25em, widows/orphans 3 e cor #123456.

**Implementação e preservação:** CSS de overrides de títulos ancora em `.book-publication`, sem `!important`; cada seletor h1/h2/h3 afeta somente seu nível. Família/fonte WOFF2 é empacotada para cada família escolhida. Os três templates mantêm os hashes de CSS sem override; campos omitidos/herdados conservam o comportamento anterior. Decisões aprovadas D-a/D-b/D-c estão em `docs/decisions.md`; P4 foi somente reconciliada com P19.

**Verificação local (18/12/2026):** `pnpm check` passou integralmente após corrigir falhas iniciais em typecheck (predicate de família), lint (variável não usada) e E2E (o próprio teste restaurava os headings antes da asserção de persistência; fluxo corrigido e repetido com sucesso). `pnpm test:flows` passou 10/10 ciclos consecutivos, exit code 0. `pnpm test:publication-spike` passou 12/12 PDFs reais sem overrides; o script não oferece gancho para receber overrides. `pnpm --filter @bookmaker/publication-engine test:fidelity` passou: o par `classic-novel/A4` com headings mediu 5 páginas em ambos, geometria dentro de 0,5 mm, conteúdo/ordem, fontes, TOC e fólios equivalentes; o par existente `classic-horror/A5` também passou sem alterar a matriz. O E2E exportou PDF A4 real de 4 páginas com Lora incorporada. `git diff --check` passou. Node `v24.24.0`, pnpm `9.15.9`; os testes de banco usaram apenas `_test`. Nenhuma migration, seed ou escrita no banco de desenvolvimento foi executada. A sequência de dez ciclos é necessária porque overrides novos são persistidos em `customOptions` JSON, embora não haja migration.

**Failure-first e compatibilidade:** antes da implementação, `pnpm --filter @bookmaker/publication-engine exec tsx scripts/test-book-headings-computed.ts` falhou nos três manifestos porque o schema estrito rejeitava a chave opcional `headings`. Depois, o teste computed passou nos três templates, rejeitando `justify`, hex inválido, faixas/enums desconhecidos e injeção, medindo independência dos níveis, alinhamentos e elementos de regressão. Manifesto legado sem `headings` preserva CSS gerado byte a byte; snapshots dos três templates sem override passaram. O teste B1.1 também mediu indent/espaçamento/widows/orphans/cor em mídia `print` no Chromium.

**Commit de implementação:** `cf7e040` (`Add book heading typography overrides`), sobre a base `origin/main` `9d6c1ce`. **CI:** não consultado; conferir a aba Actions antes de integração. Não declarar execução remota aprovada.

**Limites:** `test:publication-spike` não oferece parâmetro para overrides; o PDF com overrides é coberto pelo par existente de fidelidade. Isso não amplia a matriz nem representa fidelidade geral; TD-03/P12 seguem pendentes. Hifenização segue pendente de spike e política por idioma. TD-10 não foi alterado.

### Registro B1.1 — reprodução da cascata (2026-12-18)

Base `origin/main` `de7aa0f477da53baa8ae252f823e949d440c09f6`; branch `feat/book-design-b1-1`. Chromium mediu `getComputedStyle` sobre o HTML produzido pelo compilador, CSS do tema e CSS gerado, nos três templates. O HTML real envolve o conteúdo em `<main class="book-publication">`; a hipótese dizia que os seletores B1 `html body.book-publication p` atingiriam esses parágrafos. Eles não casam, porque `body` não tem a classe. Portanto a hipótese “indent/cor do livro anulam exceções de abertura/diálogo/separador” não foi reproduzida: indent de abertura, diálogo e separador ficou no valor calculado pela regra do tema (0); separador ficou centralizado; cores intencionais de separador e nota ficaram iguais ao baseline. Família, tamanho e entrelinha mudaram globalmente como esperado.

A medição também encontrou um defeito diferente: o indent 2em e a cor `#123456` não chegaram ao parágrafo comum (indent permaneceu 1.25em/1.15em/0 no HTML real; cor permaneceu a do tema), e espaçamento/widows/orphans não chegaram pelo seletor de parágrafo com prefixo `body.book-publication`. Pela instrução da rodada, A2/A3 foram puladas; registrar o problema para correção separada em TD-11. Não há teste de código B1.1 nem mudança no motor neste registro.

Comando: `pnpm --filter @bookmaker/web exec tsx scripts/test-publication-typography-precedence.ts`; Chromium retornou valores computados dos seis elementos nos três templates. Um segundo diagnóstico mediu `::first-letter` em classic-novel: 41.0667px com corpo 14.6667px (2.8em) e 48.5333px com corpo 17.3333px (2.8em); `float:left` permaneceu. Os scripts temporários foram removidos após as medições. A consulta pública da aba Actions/API não identificou uma execução ligada a `de7aa0f`; estado do CI permanece desconhecido e requer conferência do autor.

## Etapa 6C — Preview funcional

**Estado: FEITO E VERIFICADO.** A implementação e os critérios de aceite foram revisados no PR #6 e integrados na `main` pelo commit de merge `626ba73`.

**Escopo e critérios de aceite:**

- [x] Abrir explicitamente uma sessão para o livro, consultar o Viewer local, renderizar a publicação produzida pelo serviço de preview e navegar pelas páginas com os controles nativos do Viewer.
- [x] Usar somente conteúdo e design persistidos; abrir a aba Prévia não dispara autosave nem incorpora alterações de design ainda não salvas.
- [x] Exibir estados distintos para criação/falha, Viewer indisponível, sessão ativa, expiração, renovação e revogação; comunicar erros contratuais, incluindo `PREVIEW_LIMIT` e `ASSET_UNAVAILABLE`.
- [x] Renovar somente por ação explícita, rotacionar o token e recarregar o iframe; a validade/autorização é decidida pelo servidor. Encerrar explicitamente e tentar revogar ao sair via `pagehide`/`keepalive`; falha de rede permanece limitada pelo TTL.
- [x] Manter token de sessão em memória, sem expô-lo em logs/mensagens; não ler o DOM cross-origin nem inferir paginação pelo `onload`.
- [x] Servir `@vivliostyle/viewer@2.47.0` sem modificações, fora do bundle Next, de origem loopback; restringir métodos a `GET`/`HEAD`, conter caminhos e iniciar com `dev`/`start`.
- [x] Cobrir em E2E abertura/renderização, navegação, erros, expiração, renovação, revogação explícita e ao sair, ausência de requests externos e regressões do editor/snapshots. Testes de banco usam apenas `_test`.

**Verificação:** Node.js `v24.24.0`, pnpm `9.15.9`; `pnpm check` passou e `pnpm test:flows` passou em dez ciclos sequenciais, todos com exit code 0. CI #29 passou no commit de código `f5ae712`; o merge integrado é `626ba73`. A evidência local dos dez ciclos está em `%TEMP%/bookmaker-6c-final-gate-20261215-152113`.

**Limites preservados:** P11, P16, TD-04 e os dez pares restantes do P12 permanecem pendentes. Não há alegação de fidelidade geral da matriz Viewer/PDF.

## Backlog adiado

Etapas 8A–8E, importação (Etapa 9) e templates do usuário (Etapa 10) ficam adiados até haver **demanda real por livros técnicos/acadêmicos e aprovação explícita das propostas P1–P7**. P1–P7 continuam pendentes; não são aprovação implícita. A Etapa 7D também fica adiada conforme seu gatilho específico abaixo. Outros candidatos futuros permanecem no histórico, sem prioridade comprometida.

## Etapa 7D: acabamento visual e microinterações

**Estado: adiada.** Voltar quando o gatilho abaixo for atendido.

**Gatilho:** 7B concluída (ou fases descartadas pelo autor), prévia funcionando inclusive com imagens, bugs impeditivos resolvidos e confirmação do autor.

**Gatilho para retomar (todos):** Fases A a E da 7B concluídas ou explicitamente descartadas pelo autor; prévia paginada funcionando para os livros do autor, inclusive com imagens; bugs relatados pelo autor registrados e os que impedem escrever ou exportar resolvidos. Retomar somente com confirmação do autor.

Até lá, os controles novos que a 7B criar (chaves, botões, abas) devem ser componentes compartilhados simples, sem animação, para a 7D aprimorá-los sem retrabalho.

**Objetivo:** deixar o sistema mais bonito e agradável de usar, sem atrapalhar a escrita.

**Onde cada efeito se aplica:**

| Efeito | Onde | Observação |
|---|---|---|
| Toggle squash | chaves liga/desliga da diagramação | a chave "amassa" ao alternar |
| Hold to confirm | excluir livro, remover seção, excluir nota | substitui `window.confirm`; deve funcionar por teclado e permitir cancelar ao soltar |
| Magnetic buttons | somente tela inicial: criar livro e chamada principal | não usar no editor nem em listas |
| Tap pill glide | abas Projeto/Prévia e seletores de poucas opções (formato, template) | indicador desliza até a opção ativa |
| Skeleton handoff | carregamento da biblioteca, histórico e sessão de prévia | o esqueleto tem o formato do conteúdo e faz transição sem salto |
| Button to progress | gerar PDF, criar sessão de prévia | mostrar apenas estados reais (na fila, gerando, pronto, falhou); sem porcentagem inventada |
| Origin-aware menu | menus de ações e popovers que substituem `window.prompt` (link, imagem, nota, nome de capítulo) | abrem a partir do ponto que os acionou |
| Search expand | busca por título e autor na biblioteca | funcionalidade nova, filtro local |
| Velocity tilt | cartões de livros na biblioteca | leve; desligado em toque |
| Indicador de salvamento | editor | transição discreta entre salvando, salvo e erro |
| Resposta ao pressionar | botões em geral | pequena redução de escala |
| Transições de painéis | navegação do manuscrito, notas, diálogos e blocos expansíveis | curtas e interrompíveis |
| Estados vazios | biblioteca sem livros, histórico vazio, sem exportações | convite claro à próxima ação |

**Fatias (um PR cada):**

1. 7D.1 Base: tokens de cor, espaçamento, duração e curva em `globals.css`; componentes de botão, chave, abas e popover.
2. 7D.2 Ações: hold to confirm, origin-aware menu, button to progress, indicador de salvamento.
3. 7D.3 Carregamento e navegação: skeleton handoff, tap pill glide, transições, estados vazios.
4. 7D.4 Tela inicial: magnetic buttons, search expand, velocity tilt.

**Regras:**

- CSS e Web Animations; nova dependência só com justificativa e aprovação.
- Respeitar `prefers-reduced-motion` (sem movimento, mesma função).
- Tudo operável por teclado, com foco visível e rótulos acessíveis.
- Nenhuma animação na área de digitação do manuscrito.
- Não alterar CSS de templates, HTML publicado, prévia paginada nem PDF.
- Preservar `data-testid`. Testes E2E que hoje aceitam `window.confirm`/`window.prompt` serão adaptados à nova interação, mantendo as mesmas asserções de resultado.
- Fora do escopo: tema escuro, redesenho da navegação (7A) e novas funcionalidades além da busca na biblioteca.

**Critério de aceite:** cada fatia com E2E das interações que mudam comportamento, teste com movimento reduzido e capturas de tela para aprovação visual do autor antes do merge.

## Critério de avanço

Seguir somente a fila acima, sem uma ordem paralela. Iniciar cada item quando seus pré-requisitos e decisões estiverem registrados; aceitar apenas com os critérios específicos da etapa e evidências verificáveis. Não declarar CI verde sem consultar a execução correspondente. Aplicar o ritual de verificação de `AGENTS.md`; nenhuma mudança de escopo aprova decisões pendentes automaticamente.

## Mapeamento da numeração

| Numeração antiga | Numeração vigente | Correspondência |
|---|---|---|
| 6 — Preview e refinamento | 6 — Preview paginado | 6A POC, 6B serviço/fidelidade e 6C interface são subetapas distintas. |
| 7 — Diagramação por capítulo | 7 — Diagramação e experiência do projeto | 7B começa antes; 7A só se 7B exigir; 7C fica posterior. |
| 8 — Importação de conteúdo | 9 — Importação orientada pelo perfil | Adiada; depende das etapas 8A/8B e do gatilho de demanda/aprovação. |
| 9 — Templates do usuário | 10 — Templates personalizados e distribuição | Adiada; depende de contratos estáveis e do mesmo gatilho. |
| Sem equivalente | 8 — Perfis de publicação e objetos semânticos | Nova etapa inserida antes da importação; 8A–8E estão adiadas. |
