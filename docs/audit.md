# Auditoria técnica e documental do Bookmaker

> **Nota de 29/12/2026:** registro histórico da auditoria. As perguntas e pendências abaixo foram tratadas em [decisions.md](decisions.md#registro-de-decisões-de-29122026).

**Etapa 1 — auditoria.** Este documento registra o estado observado na `main` e recomenda decisões e próximos passos. Não altera a arquitetura nem aprova propostas pendentes. README, SPEC, ROADMAP, AGENTS e demais documentos continuam como estavam durante a auditoria.

### Resultado executivo

A `main` auditada inclui os comportamentos dos PRs #15–#18; o estado atual ainda é uma aplicação local com PostgreSQL e arquivos no servidor, sem importação, autenticação GitHub ou storage GitHub. A arquitetura tem lacunas para modo local online, extensibilidade de templates e múltiplas instâncias, e o MVP e responsáveis ainda precisam de decisão do autor.

| Item | Estado | Evidência |
|---|---|---|
| Referência oficial | FEITO E VERIFICADO | Clone limpo; `main`/`origin/main` em `c3be9550bde759720b3cff695ab2fb7c38be34c1`. |
| PR #15 — margens por livro | FEITO E VERIFICADO POR INSPEÇÃO | Schema/resolvedor/UI e persistência/testes citados na seção 2. Teste não executado nesta sessão. |
| PR #16 — separador sincronizado | FEITO E VERIFICADO POR INSPEÇÃO | Editor/CSS e teste computado citados na seção 2. Teste não executado nesta sessão. |
| PR #17 — fila de exportação | FEITO E VERIFICADO POR INSPEÇÃO | Claim transacional/pump e teste concorrente citados na seção 2. Teste não executado nesta sessão. |
| PR #18 — refresh antes da confirmação | FEITO E VERIFICADO POR INSPEÇÃO; teste temporal indireto | Estado de transição e teste de fluxo citados na seção 2; não há simulação explícita de refresh lento. |
| Estado dos testes nesta sessão | NÃO EXECUTADO | Nenhum teste, `pnpm check` ou `pnpm test:flows` foi rodado. |
| CI do commit auditado | NÃO CONFIRMADO | A página pública acessível não apresentou run atual de `c3be955`; verificar a aba Actions. |
| Etapa 2 | NÃO INICIADA | Requer aprovação explícita desta auditoria e respostas/registro das ressalvas. |

## 1. Referência, método e limites

- Repositório: [OtavianoSilva/bookmaker](https://github.com/OtavianoSilva/bookmaker).
- Referência: `main`, commit `c3be9550bde759720b3cff695ab2fb7c38be34c1`, commit de merge “Merge pull request #18 from LucasNog21/fix/preview-summary-refresh”, datado de 2026-12-28.
- O trabalho começou em clone limpo, obtido diretamente da branch `main`; a árvore estava limpa e igual a `origin/main`. A branch `docs/replanning` foi criada nesse commit. Nenhuma referência do clone anterior foi usada como base.
- O histórico first-parent da `main` inclui os merges dos PRs #15, #16, #17 e #18. A presença das implementações foi confirmada no código e nos testes abaixo, sem confiar somente nas mensagens dos merges.
- Foram examinados os documentos e módulos citados, além dos modelos Prisma, rotas, editor, pacote/publicação, preview, exportação, configurações do workspace, workflow de CI e backlog. As referências de arquivos são relativas à raiz do repositório auditado.
- **Testes não foram executados.** A auditoria é leitura de fonte e teste existente; não foi executado `pnpm check`, `pnpm test:flows`, migration, seed ou comando de auditoria de dados. Portanto, “teste presente” não significa “teste executado nesta sessão”.
- A página pública do GitHub Actions consultada não mostrou execução recente associada ao commit atual; a lista acessível terminava na execução CI #23, de 2026-12-14. O status de CI de `c3be955` permanece **não confirmado**; conferir Actions antes de tratá-lo como aprovado.

## 2. Verificação obrigatória dos PRs #15–#18

| PR | Resultado no código da `main` | Evidência de teste | Estado da auditoria |
|---|---|---|---|
| #15 — B3, margens por livro | **Presente.** Margens são overrides por livro em `BookDesign.customOptions`; schema valida os quatro lados entre 8 e 40 mm, o resolvedor combina overrides com defaults do manifesto e o CSS usa os valores resolvidos. Não foi criada coluna ou migration específica para margens. | `apps/web/scripts/test-book-flows.ts:298-299` cobre limites; `:470-484` salva e verifica os quatro lados persistidos; `packages/book-schema/src/templates.ts:16-20,82-105` valida e aplica margens. | Implementação e teste confirmados por inspeção. Não executados nesta sessão. |
| #16 — sincronização do separador no editor | **Presente.** `ManuscriptEditor` obtém o símbolo efetivo salvo, mostra o símbolo na toolbar e expõe `data-scene-symbol` na página. `globals.css` aplica o símbolo ao pseudo-elemento do node sem alterar o node semântico persistido. | `apps/web/scripts/test-book-flows.ts:791-798` verifica botão, inserção e glifo computado; `:817` verifica persistência de `sceneBreak`. | Implementação e teste confirmados por inspeção. Não executados nesta sessão. |
| #17 — correção da fila de exportação | **Presente.** `claimNextExportJob` usa advisory lock transacional, garante a linha de gate antes de ler a fila e faz claim condicional; `pumpRequested` preserva wakeups concorrentes durante execução do pump. | `apps/web/scripts/test-export-service.ts:92-110` concorre três claims e exige exatamente um job RUNNING; o script ainda cobre recuperação e PDF real. | Implementação e teste confirmados por inspeção. Não executados nesta sessão. |
| #18 — esperar `router.refresh()` antes de confirmar o save | **Presente no fluxo de UI.** O designer chama `router.refresh()` dentro de `startRefreshTransition`, marca `awaitingRefresh` e só publica “Configurações salvas.” quando a transição não está mais pendente. O botão segue desabilitado durante o refresh. | `apps/web/scripts/test-book-flows.ts:526-530` espera a resposta PUT e, depois, a mensagem de status. Não encontrei um teste que simule um refresh deliberadamente lento e comprove o intervalo sem confirmação; a cobertura existente verifica a sequência observável normal. | Implementação confirmada; teste de fluxo presente, mas a condição temporal específica tem cobertura indireta. Não executado nesta sessão. |

O commit atual satisfaz a referência-base pedida. A cobertura específica do PR #18 poderia ser fortalecida com teste de refresh atrasado numa etapa futura, mas a inspeção não indicou ausência do comportamento obrigatório.

## 3. Estado real da arquitetura

### 3.1 Aplicação, dados e módulos

- Monorepo pnpm com Next.js em `apps/web`, schema compartilhado em `packages/book-schema` e motor editorial em `packages/publication-engine`; templates de código confiável ficam em `templates/`. Veja `pnpm-workspace.yaml`, `package.json` e a árvore `apps/`, `packages/`, `templates/`.
- PostgreSQL é acessado por Prisma 7. `apps/web/prisma/schema.prisma` define `User`, `Book`, `BookSection`, `Asset`, `BookDesign`, `ManuscriptSnapshot`, `ExportJob` e `ExportQueueGate`. O manuscrito é conteúdo JSON de seções enumeradas; design e snapshot de design usam JSON em `BookDesign.customOptions`/`ExportJob.resolvedDesign`.
- A identidade atual é local e sintética: `apps/web/src/server/books/access.ts` seleciona `BOOKMAKER_LOCAL_USER_EMAIL` (padrão `autora@bookmaker.local`). `requireOwnedBook` verifica o proprietário em consultas, mas não há fluxo de autenticação de pessoas, sessão OAuth ou isolamento entre contas reais.
- O editor Tiptap, biblioteca, estrutura, design e rotas de API existem em `apps/web/src/app/` e `apps/web/src/app/api/`. O schema/editor reconhece tipos e nós fixos; não há Publication Profile nem registry extensível como entidades/contratos implementados.
- O motor em `packages/publication-engine/src/index.ts` valida documento, resolve overrides, gera HTML/CSS semântico e compartilha pacote editorial entre viewer e exportação. O runner `vivliostyle-runner.ts` invoca a CLI como processo externo, com caminho e argumentos controlados.
- Há serviço de preview integrado à UI, pacote imutável e sessões com TTL, renovação e revogação. O serviço de PDF persiste estado da fila no PostgreSQL, mas executa o pump no processo da aplicação e mantém arquivos em filesystem configurado.

### 3.2 Modelos editoriais e paginação

O código separa parcialmente conteúdo da apresentação: seções/conteúdo JSON são persistidos em `Book`/`BookSection`; seleção e overrides ficam em `BookDesign`; manifests e CSS descrevem os templates; Publication Engine gera publicação paginada. O produto ainda mistura alguns conceitos no contrato corrente: `BookDesignSelection` contém `templateId` e `formatId`, sem `profileId`; `SectionType` e nós Tiptap são allowlists fixas; não há registry que exponha capacidades editoriais independentes dos templates.

Páginas físicas não são objetos do manuscrito. A paginação é resultado de HTML/CSS e do renderer. Os formatos, margins e page CSS são tratados em `packages/book-schema/src/templates.ts` e `packages/publication-engine/src/index.ts`.

### 3.3 Funcionalidades — matriz resumida

| Área | Estado | Evidência e limites |
|---|---|---|
| Biblioteca, criação e edição de livro | Implementado; testes existentes | `apps/web/src/app/BookLibrary.tsx`, `books/[id]`, rotas `/api/books`; teste de fluxo em `apps/web/scripts/test-book-flows.ts`. Testes não executados nesta sessão. |
| Editor e autosave | Implementado; testes e snapshots existentes | `ManuscriptEditor.tsx`, `/api/books/[id]/content`, `snapshot-store.ts`, `snapshot-policy.ts`; cobertura em `test-book-flows.ts`, `test-snapshot-policy.ts` e scripts relacionados. |
| Design por livro e margens B3 | Implementado; teste existente | `PublicationDesigner.tsx`, `api/books/[id]/design/route.ts`, `resolved-design.ts`, schema em `packages/book-schema/src/index.ts`; persistência em JSON de design, sem migration específica. |
| Importar manuscrito | Não implementado | Não foi encontrada rota, serviço, interface ou dependência de importação; o fluxo atual cria/edita seções no editor. Os tipos existentes podem servir de destino futuro, mas não provam suporte a importação. |
| Perfil de publicação | Planejado/necessita decisão de contrato | SPEC seção 3 e propostas P1/P3; inexistente na seleção/resolved design atual. |
| Registry semântico extensível | Planejado; propostas pendentes | `SectionType`, schemas e `EDITOR_NODE_NAMES`/renderers continuam fixos. P2/P7 em `docs/decisions.md` seguem pendentes. |
| Catálogo de templates da aplicação | Implementado, fechado a três IDs | Manifestos JSON e CSS validados; `BOOK_TEMPLATE_IDS` é enum fechado e `loadTemplateCatalog()` lê apenas os IDs enumerados. |
| Templates instaláveis sem mudar motor | Não atendido ainda | Adicionar pasta/manifesto exige editar lista fechada em `packages/book-schema/src/templates.ts`; é uma lacuna arquitetural explícita. |
| Templates criados/importados/compartilhados por usuários | Adiado e não aprovado | P15 e P6; não confundir com extensibilidade de templates de código confiável. P1–P7 continuam pendentes conforme instrução atual. |
| Publication Engine e PDF | Implementado; suíte e artifacts históricos | Engine e runner em `packages/publication-engine/`; `docs/publication.md` detalha spike de 12 combinações, PDF real e fidelidade em 2 pares. Não executado nesta sessão. |
| Preview paginado | Integrado localmente; limitações operacionais | `preview-service.ts`, `preview-sessions.ts`, `preview-storage.ts`, `viewer-server.ts`, UI `books/[id]/preview/`. Sessões em memória por processo. |
| Export queue | Implementada e corrigida pelo PR #17; testes existentes | `export-service.ts`, `ExportJob`, `ExportQueueGate` e testes concorrentes. Não é ainda worker distribuído persistente. |
| Autenticação GitHub | Não implementada | Sem OAuth/App, tokens, sessão de conta ou callbacks. `User` local não representa conta autenticada. |
| Armazenamento local e GitHub | Necessita decisão arquitetural e implementação | Hoje livros residem no PostgreSQL local da instalação; arquivos de preview/PDF no filesystem do servidor. Não há modo de armazenamento do navegador nem repositório GitHub por livro. |
| Preparação para uso público | Parcialmente planejada; não pronta | README alerta que aplicação não é segura para internet; não há auth real, rate limit geral, backup operacional, observabilidade ou infraestrutura de produção. |

## 4. Divergências entre documentação, código, testes e histórico

1. **ROADMAP está desatualizado em relação à `main`.** O início ainda chama `EDITOR-SCENE-01` e TD-04 de próximos itens e B3 de pendente (`ROADMAP.md:5,13,31,37`), embora os PRs #15–#18 estejam integrados. A matriz de estado e a fila priorizada precisam ser reconstruídas com evidência da `main`, não corrigidas pontualmente sem reorganizar a fonte de verdade.
2. **Registros históricos da B2.2 se contradizem.** `ROADMAP.md:52` afirma que o glifo visível do node continua fixo; backlog registra a correção local de 26/12 (`docs/backlog.md:5,18,25`); código atual e E2E confirmam o glifo sincronizado. Distinguir registro verdadeiro no tempo de estado atual.
3. **B3 tem rastreamento parcial e repetido.** O roadmap registra B3 como concluída em `ROADMAP.md:7,31`, mas conteúdos mais antigos ainda dizem que margens não foram iniciadas, o que é histórico e não estado atual. PR #15 resolveu a funcionalidade sem transformar margens em coluna Prisma: seguem em `customOptions` JSON.
4. **O README descreve templates como IDs permitidos pelo schema** (`README.md:87`), o que confirma a limitação, enquanto a direção de produto agora exige evolução sem alterar o motor central. O mecanismo atual valida bem os três pacotes conhecidos, mas não é extensível por descoberta/registro de pacote.
5. **“Local-first” não especifica o modo local decidido pelo autor.** `SPEC.md:23` afirma núcleo local-first; o código é uma aplicação local conectada a PostgreSQL/FS do servidor. A decisão nova do autor define local para não autenticados e GitHub para autenticados, mas ainda não diz se “local” online significa navegador, arquivo do usuário ou servidor. É necessário ADR; não reinterpretar PostgreSQL local atual como decisão final de armazenamento de produto.
6. **P15 conflita com o fluxo de produto atual em pontos precisos.** P15 condicionou importação e templates de usuário à demanda e aprovação P1–P7. A visão atual estabelece importação como parte do fluxo do produto e extensibilidade de templates como requisito arquitetural, mas explicitamente mantém P1–P7 pendentes e não aprova templates criados pelo usuário. Na Etapa 2, substituir a prioridade/condição de P15 apenas para importação de livros e extensibilidade de pacotes oficiais/confiáveis; preservar o adiamento de criação, edição, importação e compartilhamento de templates por usuários até decisão separada. P1–P7 seguem pendentes; esta auditoria não os aprova.
7. **Há divergência explícita no estado de P4/P5.** `docs/decisions.md:93-114,275-283` registra P4 como aprovada via P19 e P5 como aprovada condicionalmente; a instrução mais recente do autor diz que as propostas P1–P7 continuam pendentes. Para autoridade atual, tratar P1–P7 como **pendentes**, preservar os registros de P4/P5 como histórico e explicitar a substituição/pendência no registro atualizado, sem inferir aprovação nova. Se o autor quiser manter P4/P5 como decisões aprovadas, precisa confirmar isso explicitamente.
8. **A antiga frase de que Git/sincronização não entraria no próximo ciclo perdeu autoridade para a decisão nova.** O armazenamento GitHub autenticado é agora requisito de produto, mas sua implementação, cronograma e contrato continuam dependentes do MVP e de ADRs. Não inferir que já existe sync.
9. **Documentação técnica do preview é mais precisa do que o resumo do produto e deve ser preservada.** O contrato da seção 12 de `SPEC.md` tem estado histórico detalhado e threat model. Reorganização futura não deve substituir esse contrato por uma descrição genérica; pode haver uma fonte técnica complementar, mas referências e invariantes precisam continuar acessíveis.
10. **CI atual não está demonstrado pelos registros acessíveis.** O workflow `.github/workflows/ci.yml` roda migrations, seed e testes em Postgres nomeado `_test` e executa `pnpm check`; isso descreve configuração, não resultado. A lista pública consultada não expôs execução do commit atual. Não registrar CI verde para `c3be955`.
11. **README mistura guia de desenvolvimento, detalhes técnicos e estado de produto.** As instruções locais são úteis, mas o estado de etapas e decisões muda frequentemente e duplica ROADMAP. Na Etapa 2, manter README introdutório/operacional e apontar para fontes canônicas de requisitos, estado e publicação.

## 5. Auditoria do armazenamento e identidade

### 5.1 O que existe

- `apps/web/prisma/schema.prisma`: livros, seções, design, snapshots, assets e exports relacionam-se a `User`; Postgres é a persistência dos dados da aplicação atual.
- `apps/web/src/server/books/access.ts`: um e-mail local configurável seleciona o usuário de desenvolvimento; não há autenticação real. As rotas chamam `requireOwnedBook`, portanto há uma fronteira de propriedade lógica, mas todos usam a identidade local configurada.
- `apps/web/src/server/exports/export-service.ts`: pacote intermediário e PDF usam caminhos abaixo de `BOOKMAKER_EXPORT_STORAGE_DIR`/`storage/exports`; `ExportJob` guarda keys e estado no banco. O filesystem e DB não formam uma transação única; há staged rename, hash, recuperação e retenção, mas a operação exige cuidar de arquivos órfãos e disponibilidade do volume.
- `apps/web/src/server/previews/preview-storage.ts` e `preview-service.ts`: cada sessão materializa pacote em diretório local sob raiz temporária configurada, com validação de path, quota, TTL, sweep e limpeza. A camada `PreviewStorage` é injetável para testes; implementação de produção examinada é `LocalPreviewStorage`.
- `apps/web/src/server/previews/preview-sessions.ts`: registry global em `Map`, com token bearer aleatório e hash no registro; estado é da memória do processo, não PostgreSQL.
- `Asset` existe no Prisma, mas o backlog registra que ele não é um fluxo de ingestão/upload. O editor aceita URL HTTPS para imagem e Preview recusa imagens; `docs/backlog.md:50-60` detalha a divergência.

### 5.2 Decisões obrigatórias ainda abertas

A decisão do autor (anônimo → armazenamento local; autenticado via GitHub → GitHub) é **aprovada**. As implementações e detalhes abaixo são **questões em aberto**, não respostas implícitas:

| Questão para ADR/autoria | Alternativas a avaliar, sem decisão nesta auditoria | Consequência que o contrato precisa cobrir |
|---|---|---|
| O que é local numa aplicação online? | IndexedDB; arquivos exportáveis/importáveis no dispositivo; armazenamento de sessão/servidor com limites; composição de opções. | Disponibilidade offline, perda do dispositivo, backup, conteúdo que chega ao servidor e experiência entre dispositivos. |
| Papel de PostgreSQL para conta GitHub? | Cópia de trabalho/cache; índice e dados auxiliares; fila/metadados sem manuscrito persistente; nenhum dado de livro persistente. | Segredos, retenção, recuperação, consistência, dados duplicados e impacto do comprometimento da aplicação. |
| Como promover livro local para GitHub no login? | Importação explícita; escolher/mesclar repositórios; fluxo assistido por diff. | Idempotência, cópia parcial, colisão de nomes/IDs, consentimento e possibilidade de desfazer. |
| Logout e revogação? | Limpar cópia/cache local; manter cópia explicitamente escolhida; modo offline limitado. | O que permanece em dispositivo/servidor e como revogação invalida sessões/tokens e downloads. |
| Falha temporária/limites do GitHub? | Leitura/gravação bloqueada; cache de leitura; outbox local e retry explícito. | Indicação de estado, conflitos entre retries, limite de API e risco de anunciar gravação ainda não confirmada. |
| Conflitos e versões? | Controle otimista por SHA/ETag; branches/commits por livro; resolução via diff de documento semântico. | Prevenção de overwrite e merge seguro de conteúdo, metadata e assets. |
| Integridade? | Manifesto com hash, commits do Git, validação de schema e pacote transacional local. | Corrupção, versão antiga, conteúdo parcialmente sincronizado e recuperação. |
| Conteúdo anônimo no exportador? | Enviar documento validado para geração server-side; export local no cliente se viável; serviço de exportação isolado/temporário. | Limites de corpo, abuso, privacidade, quotas, isolamento e exclusão. |
| Retenção de anonimato/artefatos? | TTL e sweep; limpeza imediata após download/expiração; retenção explícita no dispositivo. | Limpeza de sessão, PDF, pacotes e dados de falha sem apagar livros persistidos indevidamente. |

**Contrato comum recomendado como proposta:** casos de uso dependem de operações semânticas sobre livro (criar/listar/ler/atualizar/excluir, revisar versão, resolver conflito e consultar capacidade/estado), com resultados e erros explícitos de versão, indisponibilidade, autorização e quota. Local e GitHub podem implementar internamente persistência e sincronização diferentes. O contrato não deve fingir atomicidade remota nem ocultar cópias/caches. Antes de Import e GitHub avançarem em paralelo, congelar ao menos identidade do documento, versão/revisão, operações e semântica de conflito/erro; publicar fixtures compartilhadas.

## 6. Preparação para operação online

O README afirma explicitamente que o sistema é para uso local e não seguro para exposição pública (`README.md:103-105`). O Compose publica PostgreSQL apenas em loopback (`docker-compose.yml`), mas isso é configuração de desenvolvimento, não proteção de produção.

| Área | Estado observado e consequência | Lacunas para planejamento online |
|---|---|---|
| Identidade/autorização | Usuário local sintético; rotas usam `requireOwnedBook`; sem autenticação GitHub. | Identidade confiável, sessões/cookies, OAuth/App, proteção de callback, escopo mínimo, autorização de todos os recursos/exports/previews e testes entre contas. |
| Isolamento | Consultas relacionadas ao livro passam por proprietário; propriedade atual não significa isolamento real multiusuário. Preview token dá acesso bearer e associa sessão ao bookId no processo local. | Rever acesso de recursos, export downloads, assets, snapshots e token; evitar IDOR, vazamento de IDs/arquivos e reutilização entre tenants. |
| CSRF/origem | `request-origin.ts` e rotas preview verificam Origin de mutações específicas; `Origin` ausente é permitido pelo helper. Não há mecanismo global de CSRF/sessão autenticada. | Política coerente de origens, cookies SameSite/HttpOnly/Secure, tokens/CSRF para mutations, CORS mínimo e comportamento para clientes sem Origin. |
| Limites/abuso | Há quotas específicas de preview e limite da fila; schema valida dados. Não encontrei rate limit geral, quota por pessoa/tenant ou controle de armazenamento de livros. | Requisições, upload, tamanho de documento, tempo/custo de Chromium, filas, exportações, armazenamento e limites de GitHub. |
| TLS/segredos | Endpoints e app local; configuração por variáveis ambiente; nenhum deploy online configurado. | HTTPS, segredo OAuth/token, rotação, armazenamento de secrets, configuração por ambiente e revisão de logs para não expor tokens/IDs sensíveis. |
| Dados/retensão | Export tem retenção de número de PDFs; preview tem TTL/quota/cleanup. Snapshots protegidos podem crescer sem limite conforme README/backlog. | Política de retenção/exclusão por usuário, exportação/portabilidade, backup, restore testado, retenção de logs e exclusão de temporários em falhas. |
| Logs/monitoramento | Há logs de erro do runner com trecho limitado de stderr; estados de ExportJob persistem. Não há sistema de métricas/alertas ou observabilidade de filas documentado. | Logs estruturados sem manuscrito/token, métricas por fase/latência/falha, correlação, alertas, health/readiness e trilha de auditoria administrativa. |
| Preview multi-instância | `previewSessions` é Map em memória e `LocalPreviewStorage` guarda pacotes localmente. Outra instância não conhece o token; se filesystem for compartilhado, limpeza/inicialização de uma instância pode divergir da memória das outras. | Registry compartilhado/durável ou roteamento sticky explicitamente justificado; storage compartilhado/objeto; lifecycle distribuído e teste de restart/múltiplas réplicas. Hoje não se pode afirmar que a preview funcione entre réplicas. |
| Fila multi-instância | Gate e claim transacional são compartilhados via Postgres, mas pump/intervalo são por processo e pacote/PDF ficam no filesystem local. Locks evitam dois claims simultâneos; não resolvem arquivo indisponível em outro nó, dispatch, lease/heartbeat nem worker durável. `recoverAndRunExports()` marca todos os RUNNING como falhos na inicialização; duas instâncias iniciando podem interferir numa tarefa ativa de outra. | Separar API/worker ou definir leader/lease; compartilhar artifact store; idempotência, retry, recuperação/lease e shutdown; eliminar recuperação global que invalide tarefa viva; teste de processo e réplica. |
| Chromium/Vivliostyle | CLI fixada em 11.6.0 e executada via `execFile`/processo externo com `allowScripts=false`; caminho do navegador configurável (`BOOKMAKER_BROWSER_PATH`). O renderer exige Node, Chromium e recursos CPU/memória/disco; hoje roda junto ao app/pump. | Imagem/ambiente reprodutível por OS/arquitetura; pacote Chromium e patches atualizados; sandbox/isolamento de processo; timeout/CPU/memória/disk quota; concorrência controlada; smoke tests por ambiente. |
| Ambientes/deploy | CI Linux com PostgreSQL 16, cria bancos `_test`, roda migrations/seed de teste, instala Chromium e `pnpm check`. Compose local só sobe Postgres. Nenhum staging/produção, deploy ou rollback definidos. | Ambientes separados, migrações controladas/compatíveis, rollout/rollback, configuração/segredos, readiness, recuperação e ensaio de restore. Não escolher fornecedor sem critérios e ADR. |
| Licenças | Não existe arquivo `LICENSE` do repositório (`Test-Path LICENSE` deu falso). CLI Vivliostyle está pinada em `package.json`; fonte de `docs/publication.md` declara AGPL-3.0. Viewer também é Vivliostyle. Fontes próprias do template têm OFL em `templates/fonts/*/OFL.txt` e `templates/fonts/LICENSES.md`. | Decidir licença do Bookmaker antes de publicar; gerar inventário de runtime/build/transitivas e notices; registrar licenças do navegador e browsers distribuídos; revisar condições com pessoa competente antes de distribuição, sem esta auditoria emitir conclusão jurídica. |

**Fontes oficiais consultadas para licenças:** [Vivliostyle CLI no npm](https://www.npmjs.com/package/%40vivliostyle/cli) declara AGPL Version 3; o [repositório Vivliostyle.js](https://github.com/vivliostyle/vivliostyle.js) identifica AGPL-3.0; o [FAQ oficial do Vivliostyle](https://vivliostyle.org/faq/) distingue CLI/Viewer e descreve cenários de execução independente; [Playwright LICENSE](https://github.com/microsoft/playwright/blob/main/LICENSE) declara Apache-2.0. Isso identifica as declarações de upstream, sem concluir como a licença se aplica juridicamente à combinação do Bookmaker. A cadeia Chromium/browser do ambiente de produção ainda precisa de inventário versionado e notices da distribuição concreta; instalar Chromium para CI não é, por si, especificação de browser de produção.

## 7. Templates e extensibilidade

- `packages/book-schema/src/templates.ts:3,13,42-60,63-66` declara `BOOK_TEMPLATE_IDS = ["classic-novel", "modern-novel", "classic-horror"]` e usa `z.enum` em manifesto e seleção.
- `apps/web/src/server/templates/catalog.ts:8-30` deriva o diretório de templates da lista e carrega apenas os IDs definidos. Os pacotes atuais têm `template.json` e `theme.css` em `templates/{id}`.
- A adição de um novo pacote compatível hoje exige alterar o enum/lista compartilhada e catálogo. Assim, o motor não aceita registro independente, apesar de validar os manifests conhecidos.
- **Extensibilidade arquitetural necessária:** pacote de template confiável e declarativo com manifesto/versão, schema extensível, identidade, perfis/objetos/capacidades, formatos, page masters, opções, recursos/fontes/assets e compatibilidade/versionamento; carga e validação sem modificar engine central. Não equivale a permitir JS, HTML arbitrário ou código de terceiros no manifesto.
- **Funcionalidade de produto separada e não aprovada:** criar, editar, importar, exportar e compartilhar templates diretamente por usuários. P6/P15 e P1–P7 permanecem em aberto; não implementar por inferência.

## 8. Importação e modelo semântico — ordem recomendada

**Estratégia A, incremental:** importar para os tipos de seção que existem, com conversor/normalizador isolado. Dá valor cedo e permite protótipo, mas os tipos de destino e objetos reconhecidos são enums fixos; sem fronteira de conversão, formatos, documentos e novos objetos ficam acoplados ao modelo atual. Requer compatibilidade retroativa e testes de preservação.

**Estratégia B, contratos primeiro:** estabilizar a forma versionada do documento, identidade de objetos, regras mínimas de perfil/registry e compatibilidade antes do importador. Reduz inconsistência entre equipes e retrabalho, mas pode atrasar valor e correr o risco de desenhar abstração excessiva antes de fixtures reais; P1–P3/P7 seguem pendentes.

**Recomendação para a Etapa 2 (proposta, não decisão aprovada): combinação B → A.** Primeiro definir contrato mínimo do documento e conversores para os 12 `SectionType`/nós já existentes, sem exigir implementar agora toda a visão de registry nem aprovar P1–P7. Em seguida entregar um primeiro importador vertical usando esse boundary e os tipos existentes como destino compatível. Depois ampliar perfil/registry conforme necessidade comprovada. O contrato de documento e o contrato de storage precisam ser publicados com fixtures e testes de compatibilidade antes de equipes trabalharem em importação e GitHub em paralelo. Isso preserva valor incremental sem fazer o importador fixar a arquitetura no enum atual.

Formatos e fidelidade precisam ser definidos na fase de importação. DOCX, TXT e Markdown são candidatos para avaliação; ODT e PDF devem ser trabalhos distintos. Não prometer reproduzir paginação/diagramação original de PDF.

## 9. Decisões anteriores e sua situação

- **P1 Perfil separado de template:** pendente. A visão atual reafirma a separação como direção do produto/planejamento, mas não aprova o contrato P1 por completo nem seus IDs/versionamento.
- **P2 Registry extensível:** pendente. Objetos semânticos independentes da aparência são requisito de arquitetura a planejar; a implementação proposta em P2 permanece sem aprovação.
- **P3 Compatibilidade verificável:** pendente. Planejar critérios; não anunciar compatibilidade editorial dos templates existentes sem fixtures/provas.
- **P4 Cascata/customização:** `docs/decisions.md` registra aprovação como P19 e o código já faz template → livro em capacidades implementadas; contudo, a orientação atual do autor declara P1–P7 pendentes. Preservar o registro histórico e tratar a autorização de P4 como pendente até esclarecimento explícito; não ampliar override para seção/objeto por inferência.
- **P5 Page Masters:** o arquivo registra aprovação condicional a spike, mas a orientação atual declara P1–P7 pendentes. Preservar a entrada histórica; considerar autorização atual pendente e confirmar condição/spike antes de qualquer planejamento de implementação.
- **P6 templates do usuário/versionamento:** pendente; P15 adiou templates criados por usuário. A exigência nova de extensibilidade de pacotes oficiais não aprova edição/compartilhamento por usuários.
- **P7 migração semântica:** pendente. `SectionType` permanece enum fixo; conversores do planejamento não devem ser interpretados como aprovação integral da migração P7.
- **P15:** preservar integralmente como decisão histórica de 14/12. Substituição parcial: a ordem de prioridade antiga e a condição de demanda + P1–P7 para iniciar qualquer importação entram em conflito com o fluxo de produto explícito e devem ser substituídas para importação de livros. Extensibilidade do sistema de templates também deixa de depender dessa aprovação. O adiamento de templates criados por usuários permanece; não aprovar P1–P7.
- **Local-first e sem sync próxima:** preservados como histórico; não prevalecem sobre os dois modos de armazenamento definidos agora. O significado técnico continua a exigir ADR.

## 10. Riscos e dívidas técnicas prioritários

1. **Bloqueador para seleção de MVP e frentes paralelas:** sem significado de armazenamento local online, autoridade de versões e limite de persistência PostgreSQL, GitHub e importador podem definir documentos e cópias incompatíveis.
2. **Bloqueador para publicar na internet:** identidade sintética, falta de autenticação/isolamento multiusuário real, CSRF geral e limites gerais. README proíbe exposição pública.
3. **Bloqueador para múltiplas instâncias:** sessões do preview em memória, armazenamento local de pacotes e lifecycle por processo; fila usa state/pump local e filesystem local, além de startup recovery com escopo global.
4. **Extensibilidade de templates:** IDs fechados contradizem a necessidade de instalar novos pacotes sem alterar motor central.
5. **Importação:** ainda inexistente; sem contrato semântico versionado; requisitos de formatos e preservação ainda precisam ser selecionados.
6. **Licença do produto:** repositório sem licença própria; dependência AGPL de renderização precisa de decisão informada antes de publicar/distribuir.
7. **Retenção e recuperação:** snapshots protegidos crescem sem limite (`docs/backlog.md:87-93`); política de exportação/arquivos temporários é local e ainda sem operação distribuída.
8. **Mídia:** editor permite URL HTTPS, Preview recusa imagens e não há ingestão local de assets (`docs/backlog.md:50-60`).
9. **Observabilidade do renderer/fila:** estados básicos existem, mas não há métricas/alertas operacionais nem estratégia de worker.
10. **Backlog/documentação de estado:** TD-04 e EDITOR-SCENE-01 têm estado antigo em partes do roadmap, apesar das correções estarem na `main`. TD-10, TD-12, TD-14 e demais registros precisam de triagem contra estado atual antes de serem promovidos como tarefas.

## 11. Mapa documental preliminar para a Etapa 2

Nenhum arquivo será movido ou apagado nesta auditoria. Recomendações abaixo são para a etapa autorizada; links devem ser revisados então.

| Documento | Recomendação | Motivo e preservação |
|---|---|---|
| `README.md` | Atualizar | Restringir a visão/resumo e setup local; corrigir estado defasado, informar o produto decidido e apontar para SPEC, ROADMAP e publicação canônicos, sem duplicar arquitetura. |
| `SPEC.md` | Atualizar e manter como fonte de requisitos | Integrar fluxo, storage local/GitHub, segurança e IDs estáveis. Manter seção 12 e seu contrato técnico de preview (execução, limites, token, autorização, lifecycle, testes e registros); criar referência para a fonte complementar se dividida, sem apagar/encurtar o contrato. |
| `ROADMAP.md` | Reestruturar e atualizar | Separar MVP, fases posteriores, bloqueios, dívida e decisões. Reconstruir status na `main`; remover apenas duplicação editorial, preservando fatos históricos em referência. |
| `AGENTS.md` | Manter e atualizar só o necessário | Regras de segurança, banco, testes e formato obrigatório de relatório são vigentes. Não remover. |
| `docs/decisions.md` | Atualizar mantendo histórico | Preservar P1–P7 pendentes e P15; adicionar ADRs de storage/autenticação/operação/licença com estado (proposta/pendente/aprovada) e registrar substituição parcial de P15 sem apagar texto. |
| `docs/publication.md` | Manter e atualizar | Referência técnica de engine, execução CLI, PDF e preview. Atualizar fila/versões atuais e ligar ao SPEC e roadmap. |
| `docs/design-options.md` | Atualizar | Inventário observável de opções; distinguir controles existentes de capacidade futura, registrar margens B3 e estado atual da sincronização do separador. |
| `docs/phase-b2-plan.md` | Arquivar (conteúdo preservado) | Plano de fase já concluída; marcar como registro histórico e apontar para inventário/decisões atuais. Se movido para `docs/history/`, atualizar links de entrada/saída, incluindo ocorrências em ROADMAP e em qualquer link relativo interno. Preferir conservar nome/local se mover não trouxer ganho claro. |
| `docs/history/` | Manter | Evidência histórica não é fonte do estado atual. Preservar integralmente; colocar aviso/referência ao plano vigente onde necessário, sem reescrever registros históricos como se fossem estado atual. |
| `docs/evidence/` | Manter | Capturas são evidência histórica. Não sobrescrever/remover; associar aos itens/commits correspondentes. |
| Seção 12 de `SPEC.md` — serviço de preview | Manter e atualizar referências, não substituir | Contém contrato e threat model detalhados; deve continuar recuperável e explicitamente citado em documentação nova de arquitetura. Qualquer extração deve deixar link claro e conservar conteúdo/âncoras. |

## 12. Decisões e respostas que faltam

### 12.1 Definição do MVP (campos do autor ainda vazios)

Não selecionar escopo nesta auditoria. Opções coerentes:

| Opção | Escopo possível | Benefícios | Custos/dependências | Consequências |
|---|---|---|---|---|
| **A — Núcleo local** | Importar, revisar, escolher template, personalizar, paginar e exportar PDF num modo local; sem GitHub e sem publicação online no MVP. | Menor superfície de identidade/operação; permite validar o fluxo editorial. | Ainda precisa decidir/implementar “local” como browser, arquivos ou serviço local e garantir que o exportador sirva a esse modelo; GitHub fica fase posterior. | Usuários sem login usam local; conta GitHub não entra no MVP, embora permaneça decisão de produto para versão futura. |
| **B — Núcleo + GitHub** | Fluxo editorial e modo GitHub com autenticação/armazenamento; publicação online pode continuar fora do MVP, por exemplo execução local assistida. | Valida cedo a regra conta GitHub → GitHub e versionamento remoto. | OAuth/App, tokens, contrato de storage, conflitos, promoção de livros locais e experiência de falha; executar OAuth localmente exige desenho próprio. | Não confundir integração com GitHub com deploy público; modo anônimo/local ainda requer ADR. |
| **C — MVP online** | Fluxo editorial, modo local para visitantes, autenticação GitHub e storage remoto, com serviço acessível pela internet e preparação operacional mínima. | Entrega ponta a ponta online com os dois modos de armazenamento. | Maior custo: tenancy, sessões, CSRF, limites, isolamento, fila/preview distribuídos, backups, observabilidade, retenção, TLS, migrations e licença. | Deploy e operação tornam-se parte do aceite do MVP, não etapa posterior; requer critérios e owner operacional. |

**Perguntas ao autor:**

1. Qual opção (A/B/C) representa o MVP desejado, ou qual composição prefere?
2. GitHub e armazenamento remoto fazem parte do MVP? **SIM / NÃO / EM ABERTO**.
3. Publicação online faz parte do MVP? **SIM / NÃO / EM ABERTO**.
4. Que formatos e limites de importação devem fazer parte do MVP? Se ainda não souber, pode deixar para decisão após proposta de contratos.

As três decisões são separáveis: núcleo de diagramação, GitHub e publicação online não precisam pertencer à mesma versão.

### 12.2 Questões arquiteturais bloqueadoras

Antes de equipes implementarem storage/import em paralelo, o autor precisa orientar (ou aceitar que a Etapa 2 registre como ADR pendente com bloqueio explícito):

1. O que significa modo local quando o sistema estiver online (IndexedDB, arquivos no dispositivo, servidor ou outra alternativa)?
2. Que dados de livros, se algum, podem permanecer em PostgreSQL para contas GitHub? E por quanto tempo?
3. Como o login oferece migrar/promover um livro local para GitHub? O que fica como cópia local?
4. O que logout e revogação do GitHub fazem com tokens, caches e cópias locais/remotas?
5. Como usuários trabalham offline, lidam com indisponibilidade/limites do GitHub e resolvem conflitos de versão?
6. Qual integridade/versão do documento e política de atomicidade serão exigidas ao sincronizar assets e conteúdo?
7. Conteúdo anônimo pode ir ao servidor para gerar PDF? Quais limites, retenção e exclusão se aplicam a pacote, PDF e sessões?
8. Qual é a decisão ou processo para licença do projeto antes de qualquer distribuição/publicação?

Não é necessário decidir fornecedores nesta etapa; critérios, alternativas e trade-offs devem preceder a seleção.

### 12.3 Equipe (pendente)

- Programador A — nome: **PENDENTE DO AUTOR**.
- Programador B — nome: **PENDENTE DO AUTOR**.
- Responsável por armazenamento e preparação para operação online: **PENDENTE DO AUTOR**.
- Não foi inferido nome ou papel a partir de commits/colaboradores. O planejamento deve poder atribuir a responsabilidade de storage a A ou B, mantendo um único dono dos contratos compartilhados.

## 13. Recomendações priorizadas para a Etapa 2

1. Fixar decisões do MVP e identificar os campos de equipe pendentes; registrar explicitamente se GitHub e online são entregas do MVP ou posteriores.
2. Escrever ADRs para o modo local online, papel do PostgreSQL, contrato de armazenamento comum, promoção local→GitHub, logout/revogação, offline/conflitos, arquivos temporários e licença do projeto. Alternativas devem ser avaliadas; não marcar propostas como aprovadas até resposta explícita.
3. Definir contratos mínimos versionados de documento e storage, com fixtures compartilhadas e sem exigir aprovação automática de P1–P7. Coordenar alterações de schema/registry/migrations por responsável único e revisão arquitetural.
4. Corrigir a fonte de verdade de status do ROADMAP; separar “implementado no código”, “validado localmente”, “CI confirmado” e “planejado”. Registrar os quatro PRs já integrados.
5. Planejar Import após contratos mínimos semânticos e storage. Recomendação técnica é contratos primeiro e depois fatia incremental; limitar a primeira etapa a formatos/transformações definidos, com preservação, revisão antes da persistência e compatibilidade testada.
6. Criar tarefa arquitetural explícita para substituir IDs fixos por registro/validação de pacotes confiáveis de templates. Manter totalmente separada a criação/importação de templates por usuários, sujeita a P1–P7/P15.
7. Criar fase independente de preparação online com aceitação por autenticação/isolamento, segurança, backup/restore, retenção, observabilidade, fila/preview multi-instância, dependências Chromium/Vivliostyle, migrations/deploy/rollback e licenças. Sem selecionar fornecedor ou fazer deploy por antecipação.
8. Preservar documentação técnica e histórica conforme tabela acima. SPEC deve ser requisitos; ROADMAP, sequência; ADRs, decisões; publication/preview docs, contratos detalhados. Atualizar links ao reorganizar e deixar seção 12 de SPEC explícita.
9. Organizar trabalho paralelo só após contratos estáveis: um responsável pelos contratos de documento, template registry, Prisma/migrations, storage/auth e preview; branches/worktrees independentes, bancos `_test` isolados, revisão cruzada e CI obrigatório.
10. Avaliar CODEOWNERS e templates de Issue/PR na Etapa 2 em função da equipe real e volume; não criar governança sem necessidade demonstrada.

## 14. Estado da execução e próximos passos

- **Estado:** auditoria escrita; etapa 2 não iniciada.
- **Verificações feitas:** clone limpo da `main`; commit e primeiro-parent confirmados; inspeção de implementação e arquivos de teste dos PRs #15–#18; leitura de documentação/código; consulta pública a Actions e fontes oficiais de licença upstream.
- **Verificações não feitas:** testes automatizados, `pnpm check`, `pnpm test:flows`, banco, execução de CI local/remota contemporânea, teste real de múltiplas instâncias e análise jurídica. O status de Actions para o commit atual não pôde ser confirmado.
- **Resultado obrigatório dos PRs:** os quatro comportamentos foram encontrados; PR #18 tem teste de UI que espera a confirmação, mas não uma simulação explicitamente lenta da transição.
- **Próximo passo:** o autor deve revisar `docs/audit.md`, responder MVP/armazenamento e atribuições de equipe, e aprovar explicitamente esta auditoria. Só então começar Etapa 2. Não abrir PR final nem mesclar automaticamente nesta fase.

### Auditoria do repositório e comandos (formato AGENTS.md)

- **Estado inicial:** o diretório temporário escolhido não existia; `git clone --branch main --single-branch` criou clone limpo. Nenhum arquivo preexistente foi sobrescrito.
- **Comparação com remoto:** clone mostrou `## main...origin/main`; `git rev-parse HEAD` e `git rev-parse origin/main` retornaram ambos `c3be9550bde759720b3cff695ab2fb7c38be34c1`. Depois, `docs/replanning` foi criada nesse commit e só `docs/audit.md` aparece como arquivo não rastreado.
- **Node/pnpm:** `node --version` → `v24.24.0`; `pnpm --version` → `9.15.9`.
- **Comandos relevantes:** `git clone --branch main --single-branch ...`; `git status --short --branch`; `git rev-parse HEAD`; `git log --first-parent`; consultas `rg` a implementação e testes; `git diff --check` (sem saída de erro; arquivo novo também conferido com modo `--no-index`). Não houve execução de teste nem escrita em banco.
- **Falhas:** nenhuma falha de implementação observada na inspeção. A cobertura temporal específica de #18 é indireta; CI corrente não foi confirmado. A consulta pública ao GitHub Actions retornou histórico acessível só até CI #23 de 14/12/2026.
- **Limites e próximos passos:** inspeção estática não prova execução atual nem funcionamento em produção/múltiplas instâncias. Testes não executados; confirmar CI na aba Actions. Os arquivos técnicos e históricos devem ser mantidos conforme seção 11.
- **Parecer para iniciar a próxima etapa:** **COM RESSALVAS** — aprovação explícita do autor e definição do MVP (ou autorização explícita para mantê-lo aberto com opções documentadas); ADRs de storage/licença podem permanecer pendentes, mas suas dependências devem bloquear implementação concorrente incompatível.

## 15. Parecer de avanço

**Etapa 2: COM RESSALVAS.** O estado de código e as lacunas já permitem planejar incrementalmente. A reestruturação só deve começar após aprovação explícita desta auditoria e definição do MVP (ou decisão expressa do autor de manter o MVP aberto, caso em que a documentação deve apresentar opções e bloqueios, sem escolher por conta própria). As escolhas sobre armazenamento local, persistência de livros autenticados, sincronização/conflitos e licença devem permanecer como ADRs pendentes se não forem decididas antes; não bloquear a documentação dessas alternativas, mas bloquear implementação paralela que dependa de contratos incompatíveis.
