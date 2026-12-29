# Backlog de dívida técnica

Registro de problemas confirmados para priorização futura. Os critérios abaixo descrevem aceitação; não autorizam correções nesta tarefa.

> **29/12/2026:** onde um item abaixo pede decisão do autor, vale o [registro de decisões](decisions.md#registro-de-decisões-de-29122026). TD-02: upload local com aviso de resolução. TD-06: D24. TD-07: GitHub App e uso sem login. TD-08: manter o código, sem uso. TD-12: hifenização decidida, falta o teste no renderizador. EDITOR-FOOTNOTE-01: coluna lateral. EDITOR-ALIGN-01: segue o template, com mudança local.

**Estado da `main` auditada (`c3be955`, 2026-12-28):** `EDITOR-SCENE-01` foi integrado pelo PR #16: toolbar, node visível e glifo seguem o design efetivo, com E2E computed; `EDITOR-LIST-01` também está integrado. TD-04 foi corrigido pelo PR #17. Os logs das sessões que executaram `pnpm check` são históricos; não foram reexecutados nesta reestruturação. `EDITOR-ALIGN-01` continua pendente. TD-10, TD-12 e TD-14 permanecem candidatos abertos, sujeitos a confirmar evidência atual antes de iniciar.

## TD-13 — Campos numéricos de diagramação derrubavam a tela

- **Estado:** FEITO E VERIFICADO LOCALMENTE em 18/12/2026; `pnpm check` passou após a comparação failure-first.
- **Área / tamanho:** UI de design e validação de entrada, P; sem alteração de persistência ou schema.
- **Descrição:** B1 e B2.1 convertiam texto do input com `Number()` no `onChange` e aplicavam imediatamente os overrides. O render seguinte passava a entrada a `applyBookDesignOverrides`, que usa `parseOrThrow`; exceções de render chegavam à tela de erro do Next.
- **Correção:** campo numérico compartilhado mantém rascunho textual e aplica somente números finitos dentro da faixa; entradas inválidas exibem erro junto ao campo e preservam o último preview válido. A API já rejeita body inválido com HTTP 400 por `safeParse`.
- **Dependências:** nenhuma. **Decisão do Otaviano:** não necessária para a correção; política de vazio registrada como D-numeric-draft em `docs/decisions.md`.
- **Evidência:** na worktree limpa de `origin/main`, os novos testes UI falharam com pageerror `Overrides do livro inválido: typography.sizePt: Too small: expected number to be >=9` e sem erro inline para valor `8`; os mesmos testes passaram na branch. API retornou 400 na base e na branch, pois a proteção já existia. `pnpm check`, snapshots CSS, spike 12/12 e fidelity passaram localmente; conferir o registro no ROADMAP. CI não consultado.

## Demandas de UI/editor registradas nesta rodada

IDs únicos, estimativas e dependências para priorização; estados de `EDITOR-LIST-01` e `EDITOR-SCENE-01` foram atualizados com a evidência desta rodada.

| ID | Demanda / área | Tamanho | Dependências | Decisão do Otaviano |
|---|---|---:|---|---|
| UX-BOOK-01 | Redesign do seletor de template/diagramação em cartões com miniaturas e comparação clara | G | Revisar inventário de templates e critérios de acessibilidade | Não; recomendação: prototipar cartões responsivos antes de codificar |
| EDITOR-FOOTNOTE-01 | Edição integrada de notas de rodapé na página, com inserção no cursor e marcador visível | G | Modelo Tiptap e UI de nota atual | Sim, pendente: escolher edição em linha ou painel; recomendação: painel lateral inicialmente para evitar interferir no fluxo do texto |
| EDITOR-LIST-01 | Diagnosticar botões de lista ordenada/não ordenada sem mudança visual | P | Resolvido com CSS pequeno e medição computed no Chromium | Feito localmente nesta rodada |
| EDITOR-SCENE-01 | Inserir separador efetivo do template/livro | M | Node `sceneBreak` e toolbar usam o design efetivo; representação do node no editor sincronizada via `data-scene-symbol` | Feito e verificado localmente em 2026-12-26 (`fix/editor-scene-01`) |
| EDITOR-ALIGN-01 | Alinhamento por parágrafo/bloco com template herdado | G | Modelo do documento Tiptap, compilador, Preview e PDF | Sim, **DECISÃO PENDENTE** de modelo (atributo em cada parágrafo ou bloco). Recomendação: atributo por parágrafo; compilador mapeia atributo a classe/estilo fechado, Preview e PDF consomem o mesmo CSS resolvido. Exige migração/normalização retrocompatível, schema Zod e testes de ida/volta, HTML computed e fidelidade PDF. |

**Ordem recomendada:** B2.2 definiu o contrato do separador; retomar `EDITOR-SCENE-01` apenas para sincronizar o glifo visível do node com o design efetivo. `EDITOR-LIST-01` está resolvido. Depois: `EDITOR-FOOTNOTE-01` após decisão de interação/modelo; `EDITOR-ALIGN-01` após decisão de dados e antes de ampliar o compilador; `UX-BOOK-01` após estabilizar controles B2.2/B3. B3 segue sua sequência própria para margens. B2.2 mantém-se limitada a elementos editoriais; B3 a margens; nenhum item amplia esses escopos.

**Organização/layout da página do livro:** já consta no inventário histórico em `docs/history/ROADMAP-HISTORICO.md`, seção “Auditoria de interface” (slice de auditoria/plano de reorganização; não há ID estável). Estado registrado: organização parcial; a página combina metadados, diagramação/preview, exportações e estrutura. Para rastreio futuro, ID atribuído nesta rodada: **UX-BOOK-02**, tamanho G, dependências: navegação e fluxo editorial; decisão do Otaviano: não necessária para iniciar descoberta. Não implementado.

## TD-14 — E2E do Viewer pode medir antes de aplicar zoom após resize

- **Estado:** aberto; identificado em 18/12/2026, sem correção nesta rodada.
- **Área / tamanho:** estabilidade do E2E de preview, P.
- **Evidência:** asserção `apps/web/scripts/test-book-flows.ts:626–628` após viewport 1366×768 (linha 607). Falha observada com viewport interno de 708 px e página ainda em 793,7×1122,5 px, y=36; `PreviewWorkspace.tsx:69–76` calcula zoom com altura útil de `768 - 60`. O E2E original passou em worktree limpa de `origin/main`; houve uma falha na branch seguida por duas execuções completas aprovadas (E2E e `pnpm check`). Isso caracteriza corrida intermitente na atualização do zoom/iframe, não diferença de viewport físico.
- **Próximo passo:** investigar sincronização entre resize, troca de URL do iframe, carregamento e estado do loading overlay; manter a asserção geométrica. Confirmar no CI antes de alterar o teste.
- **Dependências / decisão:** nenhuma; não requer decisão do Otaviano para diagnóstico.

## TD-01 — Notas editoriais ancoradas

- **Estado:** FEITO E VERIFICADO — resolvida na Etapa 3.2 em 2026-12-14.
- **Descrição:** o painel de notas mede âncoras com `getBoundingClientRect()` e o painel com coordenadas de viewport, recalcula posições em cada `scroll` e chama `setNotePositions`. Notas fora da janela visível são descartadas; a colisão usa `Math.max(targetTop, nextTop + 120)`.
- **Evidência original:** `apps/web/src/app/books/[id]/ManuscriptEditor.tsx`.
- **Risco:** notas podem se afastar das âncoras, desaparecer durante a rolagem e causar renderizações React a cada evento.
- **Critério de aceite:** renderizar as notas dentro da coluna que rola, posicionadas em relação à âncora; preservar todas as notas, ordem do texto e separação necessária sem atualizar estado React a cada `scroll`. Cobrir rolagem desktop e móvel.
- **Resolução/evidência:** manuscrito e margem compartilham a coluna de rolagem; observers recalculam em mudanças de conteúdo/layout, e o listener móvel altera apenas uma variável CSS. `apps/web/scripts/test-book-flows.ts` cobre duas notas próximas, rolagem desktop/móvel, preservação fora da janela e reflow; `pnpm test:flows` passou.
- **Prioridade:** P0; resolvida na Etapa 3.2.

## TD-02 — Imagens indisponíveis na prévia

- **Descrição:** `assertNoRemoteImages` rejeita qualquer nó `image`, inclusive imagem local. O preview não tem fluxo de upload/armazenamento de mídia identificado. O MIME assume `font/woff2` para todo arquivo que não termine em `.html` ou `.css`. O modelo `Asset` existe, mas não representa por si só um fluxo de ingestão.
- **Evidência:** `apps/web/src/server/previews/preview-service.ts:211,282-290`; `apps/web/prisma/schema.prisma:87-107`; estado do editor por URL em `README.md:87-97`.
- **Risco:** livros com imagens não podem ser pré-visualizados e um recurso não suportado pode receber MIME incorreto.
- **Divergência confirmada:** o editor aceita imagens HTTPS e a exportação as processa, mas a prévia as recusa. Nenhuma solução está aprovada ou implementada; retomar somente após decisão explícita do autor.
- **Opções e riscos para decisão:**
  1. Buscar/proxy no servidor durante a criação do pacote: pode oferecer limites e comportamento controlados, mas cria risco de SSRF por URLs, redirecionamentos e DNS rebinding; exige bloqueio de redes privadas, validação de cada destino, timeout e limites de bytes/tipos.
  2. Carregar a URL HTTPS diretamente no Viewer: menor implementação no servidor, mas expõe requisições e IP do autor a terceiros, permite tracking e conteúdo mutável/indisponível, tornando a prévia não determinística.
  3. Ingerir mídia em armazenamento local gerenciado: maior controle e determinismo, mas amplia o escopo para upload, validação, limites, persistência, limpeza e migração de dados.
- **Critério de aceite:** definir política de imagens locais e seus limites de formato/tamanho/armazenamento; validar recursos durante a criação do pacote; substituir o fallback implícito por mapa explícito extensão→MIME, rejeitando extensões desconhecidas com erro claro. Testar imagem válida, inválida e ausente.
- **Prioridade:** P1; não ampliar o escopo da 6C atual.

## TD-03 — Cobertura de fidelidade Viewer × PDF

- **Descrição:** a comparação executada cobre dois dos doze pares de template/formato. O CI chama `test:fidelity` para `classic-novel/A4` e `classic-horror/A5`; a classificação visual do harness declara o limiar diagnóstico, não um gate pass/fail.
- **Evidência:** `.github/workflows/ci.yml:48-50`; `packages/publication-engine/scripts/test-preview-fidelity.ts:43-106`; `packages/publication-engine/scripts/fidelity-harness.ts:673-675`; registro de execução em `docs/history/ROADMAP-HISTORICO.md:464-465`.
- **Risco:** diferenças em dez pares e em outros ambientes podem permanecer desconhecidas; resultados diagnósticos não significam fidelidade completa.
- **Critério de aceite:** acrescentar os dez pares progressivamente, registrar cada par realmente executado e preservar artifacts/versões. Para cada par, tornar dimensões, páginas, conteúdo/ordem, recursos esperados e ausência de tráfego externo critérios bloqueantes; manter percentuais/diffs visuais informativos até estabilidade multiplataforma e decisão P12 explícita.
- **Prioridade:** P1, em paralelo à 6C e apenas informativa para o aceite da interface.

## TD-04 — Causa raiz da instabilidade da fila de exportação

- **Estado:** correção integrada na `main` pelo PR #17. O teste concorrente de `test-export-service.ts` existe; execuções descritas abaixo são evidência histórica da branch e não foram repetidas na auditoria/replanejamento. O gate de dez ciclos é uma exigência para PR sensível, não autorização para afirmar que a configuração online distribuída está resolvida.
- **Descrição:** havia três pontos de corrida na fila em `export-service.ts`: `claimNextExportJob` lia o próximo job antes de travar `ExportQueueGate` (sob `READ COMMITTED`), `schedulePump` descartava novos *wakeups* quando `pump` estava em andamento (`if (pumping) return`), e falhas em `fail()`/`exportQueueGate` no `finally` de `execute` não eram isoladas.
- **Correção:** lock transacional `pg_advisory_xact_lock(874563211)` e criação garantida da linha `ExportQueueGate` em `claimNextExportJob`, flag `pumpRequested` para reprocessar *wakeups* pendentes em `pump()`, e proteção `.catch(() => undefined)` em `fail()` e liberação do gate no `finally` de `execute()`.
- **Evidência:** `apps/web/scripts/test-export-service.ts` (3 reivindicações concorrentes e geração/recuperação real de PDF) e `pnpm.cmd check` completos passaram em 2026-12-26.
- **Prioridade:** risco operacional futuro; a corrida local descrita foi corrigida. Fila/workers para operação multi-instância estão planejados separadamente na fase online do ROADMAP.

## TD-05 — Lifecycle e inicialização de storage do preview

- **Descrição:** limpeza é inicializada no escopo do módulo por `initialize` e `setInterval`; o workspace é derivado de `process.cwd()/../..`; cada operação de criação, leitura, limpeza, renovação e revogação chama `storage.initialize`.
- **Evidência:** `apps/web/src/server/previews/preview-service.ts:59,143,200,228,249,272,315-316`.
- **Risco:** comportamento de inicialização/lifecycle acoplado ao processo e ao diretório corrente, além de trabalho repetido por requisição.
- **Critério de aceite:** definir explicitamente o lifecycle de processo único e a inicialização do storage; resolver diretórios sem depender implicitamente do diretório corrente; inicializar uma vez quando seguro e manter operações idempotentes, concorrência e recuperação de órfãos cobertas por testes.
- **Prioridade:** P2; revisar antes de qualquer suporte multi-instância.

## TD-06 — Crescimento de snapshots protegidos

- **Descrição:** `MANUAL`, `PRE_DELETE`, `PRE_RESTORE` e `CONFLICT` não têm retenção automática e cada registro copia o livro inteiro.
- **Evidência:** `README.md:79-83`; `apps/web/prisma/schema.prisma:34-40,111-130`.
- **Risco:** crescimento ilimitado do banco e custo crescente de backup/restauração.
- **Critério de aceite:** autor aprovar política mensurável de quantidade/idade/armazenamento, comportamento de snapshots protegidos e eventual descarte explícito; documentar aviso/recuperação e testar limites sem apagar dados silenciosamente.
- **Prioridade:** P1; decisão de política necessária antes de impor retenção.

## TD-07 — Ausência de autenticação

**Estado atual:** não implementada na `main`; seria bloqueadora caso a proposta de MVP online opção C seja aprovada. P11 permanece pendente, inclusive quanto ao escopo de autenticação/uso online.

- **Descrição:** o aplicativo seleciona uma conta local por e-mail configurável e não autentica pessoas; a limitação é consciente e já documentada como bloqueio a uso público.
- **Evidência:** `README.md:103-105`; proposta P11 em `docs/decisions.md:151-159`.
- **Risco:** sem autenticação e isolamento entre identidades reais, expor a aplicação fora do uso local pode permitir acesso indevido.
- **Critério de aceite:** decisão de integração GitHub e tokens; autenticação, isolamento por usuário em todas as consultas, proteção CSRF, limites, backup e HTTPS; testes cross-account e para visitantes sem login.
- **Prioridade:** bloqueador condicional da proposta de MVP online (opção C), ainda pendente de aprovação.

## TD-08 — POC `poc-preview-6a` ainda entra no build

- **Estado:** decidido em 29/12/2026 (D25): manter o código, sem uso. Permanece desativado enquanto `BOOKMAKER_PREVIEW_POC_6A` não for `true`.
- **Descrição:** a implementação da POC `poc-preview-6a` continua empacotada por rotas/build, embora a Etapa 6C use o preview persistido integrado.
- **Evidência:** `apps/web/src/server/preview-poc-6a.ts`, `apps/web/src/app/poc-preview-6a/`, `apps/web/src/app/api/poc-preview-6a/`.
- **Risco:** superfície operacional duplicada, assets/contratos antigos e confusão sobre qual preview é suportado.
- **Critério de aceite:** não ativar a flag em nenhum ambiente publicado.
- **Prioridade:** P2.

## TD-09 — Falha intermitente de fetch no ciclo E2E

- **Estado:** registrada em 2026-12-15.
- **Descrição:** em uma execução consecutiva de `pnpm test:flows` antes desta revisão da Fase A, o E2E `apps/web/scripts/test-book-flows.ts` terminou com `TypeError: fetch failed` após as asserções anteriores terem passado. O mesmo gate havia passado imediatamente antes nessa sessão.
- **Evidência:** saída do ciclo 1 de `pnpm test:flows` na branch `feat/phase-a-review`; o servidor Next usado pelo fluxo foi iniciado, mas uma requisição posterior falhou sem mensagem HTTP de aplicação.
- **Risco:** instabilidade de rede local/servidor pode interromper o gate mesmo sem regressão funcional.
- **Critério de aceite:** reproduzir a requisição com logs HTTP/tempo e separar falha de processo, porta, servidor e cliente; corrigir a causa raiz ou tornar o setup determinístico sem ocultar falhas ou remover asserções.
- **Prioridade:** P1; acompanhar antes de declarar estabilidade 10/10 desta Fase.

## TD-10 — Redimensionamento recarrega o Viewer na aba Prévia

- **Estado:** registrado durante a Fase B1; sem correção nesta entrega.
- **Descrição:** redimensionar a janela enquanto a aba Prévia está aberta recarrega o Viewer e retorna à página 1.
- **Impacto:** a pessoa perde a posição de leitura durante o ajuste da janela.
- **Critério de aceite:** redimensionar a janela sem recarregar o documento nem perder a página atual; validar em mais de um tamanho de viewport e manter a navegação pelo Viewer.
- **Prioridade:** P2.

## TD-12 — Hifenização ainda sem suporte/política confirmados

- **Estado:** aberto; não tratado na B2.1.
- **Descrição:** suporte da hifenização pelo Vivliostyle e política por idioma ainda não foram confirmados por spike; nenhum controle está exposto.
- **Evidência:** limite registrado na seção Fase B1 do `ROADMAP.md`; a B2.1 não adiciona regras de hifenização.
- **Critério de aceite:** validar suporte no renderer fixado e definir comportamento por idioma antes de expor controle; medir PDF e Viewer com fixtures sem depender de rede.
- **Prioridade:** P2; exige spike separado.

## TD-11 — Seletores de overrides tipográficos não atingem o HTML publicado

- **Estado:** resolvido em B1.1 (2026-12-18).
- **Descrição:** `compileBookToHtml` gera `<main class="book-publication">`, mas `buildBookTypographyOverrideCss` direciona indentação, espaçamento, viúvas/órfãs e parte das propriedades de texto a `html body.book-publication`. O `body` real não recebe essa classe.
- **Evidência:** `packages/publication-engine/scripts/test-book-typography-computed.ts` mede computed styles no Chromium sobre `compileBookToHtml` + `generatePublicationCss` para os três templates. A execução negativa falhou antes da correção (indent 1.25em, espaçamento 0.45em, widows/orphans 2 e cor do tema); a positiva confirmou 2em, 1.25em, 3/3 e `#123456`, preservando exceções temáticas. `pnpm check`, spike e fidelity registrados no ROADMAP após execução desta rodada.
- **Critério de aceite:** atendido localmente. O par existente `classic-novel/A4` com overrides passou: 6 páginas em ambos, dimensões dentro de 0,5 mm e conteúdo/ordem sem divergências; screenshots têm faixa diagnóstica `antialiasing-e-rasterizacao`. O harness não mede text-indent/margin-bottom isoladamente no PDF rasterizado.
- **Prioridade:** resolvido; a B2 depende do contrato de cascata documentado em P20.

## Proposta — job noturno para estabilidade de fluxos

Proposta de workflow futuro, não implementada aqui. Reutilizar do CI existente as versões de Node/pnpm, serviço PostgreSQL e configuração de bancos `_test`; executar dez ciclos sequenciais para registrar falha e número da rodada, sem repetir silenciosamente uma rodada que falhe.

```yaml
# Esboço; não adicionar a .github/workflows nesta tarefa.
on:
  schedule:
    - cron: "23 4 * * *"

jobs:
  flow-stability:
    runs-on: ubuntu-latest
    steps:
      # Reutilizar checkout, Node 24, pnpm e PostgreSQL do CI existente.
      - name: Run ten flow cycles
        shell: bash
        run: |
          for cycle in {1..10}; do
            echo "pnpm test:flows cycle ${cycle}/10"
            pnpm test:flows
          done
```
