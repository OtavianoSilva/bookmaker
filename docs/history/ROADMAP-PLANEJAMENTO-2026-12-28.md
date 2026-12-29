> **Registro arquivado em 29/12/2026.** Plano anterior às decisões do autor; não é a fila vigente. Consulte o [roadmap atual](../../ROADMAP.md).

# Bookmaker — roadmap de produto e engenharia

Este arquivo ordena entregas, dependências e critérios; não é diário de implementação. Requisitos de produto são definidos em [SPEC.md](../../SPEC.md), decisões e estados de ADR em [docs/decisions.md](../decisions.md), dívidas confirmadas em [docs/backlog.md](../backlog.md). O relatório da etapa de auditoria está em [docs/audit.md](../audit.md). O registro anterior foi preservado integralmente em [docs/history/ROADMAP-IMPLEMENTACAO-ATE-2026-12-28.md](ROADMAP-IMPLEMENTACAO-ATE-2026-12-28.md); não tratar seus estados antigos como estado atual.

## Proposta de escopo e estado da referência

**Opção C de MVP — proposta pendente de aprovação explícita:** núcleo de diagramação + GitHub/storage remoto para conta autenticada + disponibilização online com modo local para visitante. O fluxo proposto é Importar → Revisar → Escolher → Personalizar → Visualizar paginado → Exportar. Não foi localizada aprovação explícita do autor para essa opção; ela não constitui escopo vigente nem autorização de implementação. Formatos de importação, significado do storage local online, papel de PostgreSQL, integração GitHub (App/OAuth), resolução de conflitos e fornecedor também seguem pendentes.

**Referência de estado auditada:** `main` em `c3be9550bde759720b3cff695ab2fb7c38be34c1` (28/12/2026). A biblioteca/editor, três templates com IDs fechados, design do livro, Publication Engine, Preview local e fila/PDF estão no código. PRs #15–#18 foram verificados no código e testes existentes na auditoria. Não há importador, auth GitHub ou storage local/GitHub de produto. Testes não foram executados nesta etapa documental; CI atual deve ser confirmado no Pull Request/Actions.

Estados permitidos no roadmap:

- **Existente na main:** código identificado; não afirma execução de testes nesta etapa.
- **Implementada e verificada:** usar apenas com comando, data, banco/ambiente e resultado registrados.
- **Planejada / bloqueada:** entrega futura com gate explícito.
- **Proposta / pendente:** não executar até decisão do autor/ADR.
- **Futuro:** não faz parte do MVP.

## Sequência e dependências

```mermaid
flowchart TD
  A[0. Decisões e contratos mínimos] --> B[1. Documento semântico compatível]
  B --> C[2. Importação e revisão]
  B --> D[3. Pacotes de templates extensíveis]
  C --> E[4. Experiência integrada de diagramação]
  D --> E
  A --> F[5. Storage local + GitHub e autenticação]
  B --> F
  C --> G[6. Preparação para operação online]
  D --> G
  E --> G
  F --> G
  G --> H[7. Gate e publicação do MVP online]
  H --> I[8. Expansão editorial/formats]
```

Paralelismo começa depois de fechar interfaces/fixtures da Fase 0: importação UI e pacote de template podem avançar em paralelo em worktrees diferentes, desde que respeitem os contratos versionados. Implementação de auth/storage e dados não começa antes dos ADRs de Fase 0. A fase 6 não é “deploy”: ela prepara e comprova critérios; Fase 7 inclui lançamento público do MVP somente quando o autor aprovar a operação e os gates passarem.

## Fase 0 — Decisões e contratos bloqueadores

**Objetivo/problema:** fechar os contratos mínimos compartilhados para impedir que importador, templates, autenticação e storage inventem formatos incompatíveis. **Escopo:** ADRs, modelos/fixtures e limites do MVP. **Fora do escopo:** código de auth, provider, storage, parser ou migração; aprovar P1–P7 automaticamente.

**Entregáveis:** contrato versionado de documento/cópia de livro; semântica de versão/conflito; matriz de dados persistentes/temporários; ADR de modo local online, papel PostgreSQL, GitHub App/OAuth, criação de repo, migração/logout/revogação; decisão de formato inicial de import; licença do projeto e processo de inventário; exemplos portáveis e fixtures.

| ID | Tarefa e aceite | Dono sugerido | Dependências / módulos | Testes/evidência | Paralelo |
|---|---|---|---|---|---|
| `PLAN-001` | Revisar P1–P7/P15 contra direção atual; registrar estado/alternativas sem aprovação implícita; tratar P4/P5 conforme instrução vigente até esclarecimento. | Responsável por arquitetura (nome pendente) | `docs/decisions.md`, SPEC | Revisão de links/estados e aprovação explícita de cada ADR | Serial: precede contrato final |
| `ARCH-001` | Especificar documento mínimo versionado, IDs, metadados, objetos legados, regras de compatibilidade e fixtures que ambos os programadores consumirão. Aceite: exemplos passam validação proposta e conversão legado→candidato é definida, sem apagar nós desconhecidos. | Programador B (nome pendente) + revisão A | `packages/book-schema`, `SectionType`, Tiptap, Publication Engine | Casos de compatibilidade/round-trip escritos antes do código | Pode avançar junto com ADR storage, sem editar mesmos módulos |
| `STORAGE-ADR-001` | Escolher/propor local online (browser, arquivos, servidor, híbrido) e papel PostgreSQL; comparar recuperação, privacidade, dispositivos, quotas e export server-side. | Responsável storage (nome pendente) | `docs/architecture/storage.md`, Prisma, preview/export | ADR com decisão explícita ou alternativas pendentes e gate claro | Bloqueia Fase 5 e perfil público |
| `GITHUB-ADR-001` | Comparar GitHub App e OAuth App, repositórios e permissões mínimas; definir token/callback/refresh/revogação e quais operações exigem user vs installation token. | Responsável storage + Programador A (sugestão) | docs oficiais GitHub, APIs futuras | ADR com links oficiais atuais, scope mínimo e fluxo threat-model revisado | Pode paralelizar com `ARCH-001` |
| `STORAGE-ADR-002` | Definir local→GitHub, cópias, logout, conflito, rede offline, integridade/hash e estados/erros. | Responsável storage | `ARCH-001`, `STORAGE-ADR-001` | Máquinas de estado e falhas parciais cobertas em casos de teste | Depende de contratos base |
| `IMPORT-ADR-001` | Selecionar formatos de MVP a partir de corpus representativo; registrar limites e dependências/licenças. Proposta de avaliação: DOCX primeiro; TXT/Markdown juntos como fontes simples; ODT/PDF separados. | Programador A (sugestão) + B revisão | `ARCH-001`, fixtures | Matriz por formato com preservação/limite, decisão do autor | Pode ocorrer em paralelo com avaliação GitHub |
| `LEGAL-001` | Inventariar licença própria ausente e licenças runtime/build, Vivliostyle, Chromium/browser e assets; apresentar opções e consequências, sem parecer jurídico. | Responsável online (nome pendente) | package manifests/lock, upstream notices | Inventário reproduzível com versão/origem e questão autoral explícita | Pode avançar em paralelo |

**Dependências:** aprovação explícita do escopo de MVP ainda pendente; contratos técnicos também pendentes. **Riscos:** contrato prematuro ou excessivo; mitigar com dados atuais, fixtures e fatia mínima. **Definition of Done:** donos e contratos identificados; decisões pendentes bloqueiam tarefas corretas; nenhum P1–P7 ou opção C marcado aprovado sem confirmação; links e fixtures revisados. **Responsáveis reais:** A/B/storage ainda pendentes do autor.

## Fase 1 — Documento e compatibilidade semântica

**Objetivo proposto:** criar fronteira incremental entre JSON/SectionType existente e um contrato a aprovar, sem reescrever o editor nem quebrar snapshots. **Problema:** os enums atuais e renderers são fixos e sem contrato portável compartilhado. **Escopo condicional:** adapters versionados, leitura tolerante, validação em boundary e catálogo mínimo de objetos caso o escopo do MVP seja aprovado. **Fora:** migração em massa, objetos de usuário, templates de usuário e mudar todo o Prisma sem justificativa.

**Entregáveis/tarefas:**

- `DOC-010` mapear 12 `SectionType` e nodes atuais para forma candidata; preservar IDs, posições, texto, marks/attrs recuperáveis e snapshots. Owner sugerido: B; depende de `ARCH-001` e, para registry integral, aprovação específica P2/P7.
- `DOC-011` implementar conversores idempotentes com relatório de atributos/nós não preservados; não escrever automaticamente durante leitura. Owner B; módulos `packages/book-schema`, normalizer, snapshot paths; teste de legados e restore.
- `DOC-012` gate de escrita valida tipo/versão e mantém fixtures compartilhadas para import, editor, snapshots, Viewer e PDF. Owner B com A; testes de round-trip e regressão existentes.

**Aceite:** fixtures antigas abrem/restauram; conversor preserva texto/ID/ordem e repete sem drift; dados inválidos não substituem original; render/export recebe o mesmo contrato. **Risco:** mudança parecer autorização completa de P7; manter escopo textual/compatível e não ampliar sem ADR. **Paralelo:** editor UI pode consumir fixtures estáveis; alterações de schema/Prisma têm um único autor de PR por vez.

## Fase 2 — Importação e revisão

**Objetivo proposto:** primeira importação utilizável no fluxo proposto, se aprovada. **Problema:** nenhuma interface/parser/rota de importação existe. **Escopo condicional:** formatos escolhidos em `IMPORT-ADR-001`, seleção de arquivo, análise em limites, documento candidato, revisão e confirmação explícita. **Fora:** converter tudo, OCR, PDF com fidelidade de layout, salvar antes de revisão, importação de templates.

| ID | Tarefa | Dono sugerido | Aceite / testes | Paralelismo |
|---|---|---|---|---|
| `IMPORT-010` | Upload/seleção local ou passagem do arquivo ao parser conforme ADR; nome/path tratados como não confiáveis, limites de bytes e MIME. | A | Arquivo válido, inválido, grande e path malicioso recusados sem gravar no livro; unitário/API | Parser contract pode estar em branch B; mesma fixture versionada |
| `IMPORT-011` | Parser converte formatos aprovados para documento candidato com capítulos/seções/objetos suportados. | A com B revendo adapter | Corpus versionado; títulos, ordem, texto, notas/assets e warnings verificados; nenhum acesso externo não autorizado | Por formato em worktrees distintos depois de adapter congelado |
| `IMPORT-012` | UI de revisão permite corrigir título/ordem/mapeamento e mostra conteúdo não interpretado antes de persistir. | A | E2E `data-testid`; cancelar deixa livro intacto; confirmar persiste somente candidato aprovado | UI pode ser paralela ao parser com fixtures |
| `IMPORT-013` | Validar ida/volta e compatibilidade com snapshots/export. | B | round-trip/integração em banco `_test`, PDF representativo e relatório de preservação | Depois do parser integrado |

**Dependências:** Fase 0/1 e seleção de formatos pelo autor. **Risco:** estilo visual importado confundido com conteúdo semântico; guardar semântica/mapeamento e não prometer layout idêntico. **Definition of Done:** import tem arquivos representativos, diagnóstico, revisão e persistência transacional definida; formato/limites documentados no SPEC.

## Fase 3 — Templates compatíveis sem lista fechada

**Objetivo:** permitir adicionar pacote declarativo sem editar engine central. **Problema:** `BOOK_TEMPLATE_IDS` e `loadTemplateCatalog` enumeram IDs fechados. **Escopo:** registro/descoberta confiável, manifesto/schema versionado, identidade/revisão, formatos, capacidades, recursos e compatibilidade de renderer. **Fora:** user-created templates, arbitrary code e migração de design não aprovada.

- `TMPL-010` contrato do manifesto com identidade, versão/schema, perfil(s) quando aprovados, objetos/capacidades, formatos, defaults/opções permitidas, page masters, recursos, fonts e licenças. Owner B; depende de `ARCH-001` e ADRs P1/P3 correspondentes. Se ADR não for aprovada, manter extensão limitada ao requisito explícito de pacotes confiáveis sem alegar perfil formal.
- `TMPL-011` registry/catalog valida pacote a partir de diretório/registro e rejeita duplicatas, traversal, schema desconhecido e recursos não allowlisted; adicionar fixture third template de teste sem editar central ID enum. Owner B.
- `TMPL-012` compatibilidade declara “verificada/incompatível/não verificada” e requer fixture/renders; atualização explícita preserva snapshot existente. Owner B + A para UX.
- `TMPL-013` template security/license/package test matrix; sem execução arbitrária do pacote. Owner B.

**Aceite:** pacote fixture novo entra sem modificação de core; erros são localizados; CSS/assets/fontes permitidos e atribuídos; templates atuais mantêm resultado sem override; snapshot restaura estado anterior. **Testes:** schemas, negative fixtures, engine snapshots, Viewer/PDF em pares selecionados e E2E. **Paralelo:** Fase 2 após `ARCH-001`; não editar schema compartilhado em paralelo sem coordenação.

## Fase 4 — UX integrado de personalização/publicação

**Objetivo:** concluir fluxo simples com configuração contextual. **Escopo:** galeria/miniaturas reais; comparação de capacidades; opções básicas/avançadas; herança/customização; reset; review/preflight; progress/falha/export. **Fora:** exposição de CSS livre e capacidade suportada não comprovada.

- `UX-010` mapa de telas e protótipo acessível do fluxo, rótulos/testIDs e estados de erro/offline/conflict (A).
- `UX-011` galeria de template com miniatura vinculada a mesmo perfil/formato/manifesto (A com B) depende de `TMPL-010`.
- `UX-012` controles progressivos de design, “herdado/personalizado”, restore e preview (A+B) reutilizam resolver existente; teste de regressão dos PRs #15/#18 e estado de refresh.
- `UX-013` preflight editorial inicial com localização e ação, sem bloquear por recomendações opcionais (B engine; A UI).
- `UX-014` export progress/failure/retry/download com estado do job e mensagens sem texto/path/token (A+B).

**Aceite:** usuário de teste representativo conclui fluxo sem alterar CSS; teclado e mensagens acessíveis; mudanças atuais de design não quebram; PDF real permanece da mesma composição. **Risco:** editor técnico; entregar defaults e esconder avançado progressivamente. **Paralelo:** componente de galeria após manifesto; engine preflight e UI podem evoluir sobre contrato de diagnóstico congelado.

## Fase 5 — Storage local, conta GitHub e sincronização

**Objetivo proposto:** cumprir os dois modos de persistência da opção C, caso ela seja aprovada. **Problema:** PostgreSQL/FS local e usuário sintético atuais não equivalem aos modos propostos. **Escopo condicional:** implementação escolhida pelos ADRs, integração comum, account linking, versão/conflito, migração local→GitHub, logout/revogação. **Fora:** escolha de provedor hosting e templates de usuário.

- `STORAGE-010` implementar contract e contract fixtures sem dependência de Prisma/GitHub nos use cases (responsável storage único).
- `STORAGE-011` implementar modo local da decisão (browser/arquivos/server/híbrido) incluindo quota, recovery, portability e lifecycle de assets.
- `GITHUB-010` autenticação/callback/session e autorização. Avaliação atual sugere GitHub App por granularidade/escopo/tokens, mas aprovação fica pendente no ADR; usar escopos mínimos e tratar expiração/revogação.
- `GITHUB-011` GitHub storage de repo privado escolhido/criado, schema/asset version e conditional writes; não assumir API multi-file transacional.
- `STORAGE-012` migrar livro local, validar hash/versão, confirmação, retry/idempotência e origem preservada até verificação completa.
- `STORAGE-013` logout, uninstall/revocation, falha de rede, rate limit e conflito sem falso sucesso nem exclusão da única cópia.
- `STORAGE-014` decidir e implementar papel de PostgreSQL, separar cache/cópias/jobs e retenção; alterar schema/migration somente após arquitetura aprovada e plano de compatibilidade.

**Aceite:** contract suite comum passa para implementações; dados e assets íntegros em round-trip; contas isoladas; stale write vira conflito; revoke bloqueia acesso remoto; cópia local mantida segundo decisão; retry recuperável. Testes de banco usam `_test`; testes GitHub usam doubles/fixtures e sandbox autorizada, nunca credencial real em CI. **Dependências:** Fase 0/1 e auth ADR; Fase 5 bloqueada até autores decidirem modo local/Postgres. **Risco:** cópias em múltiplos stores; mostrar estado/origem e registrar versão. **Paralelo:** A UX offline/choose local, B document serialization, storage owner contract/adapter; shared interfaces frozen.

## Fase 6 — Preparação para operação online

**Objetivo:** remover riscos de exposição pública e comprovar operação em ambientes multiusuário/multiinstância. **Isso não é o deploy.** **Owner principal:** responsável de storage/online (nome pendente); segurança/engine recebem owners sugeridos.

| ID / grupo | Entrega observável | Dependência e responsável sugerido | Critérios de aceite e testes |
|---|---|---|---|
| `SEC-010` identidade/tenant | Auth real, autorização por book/asset/snapshot/preview/export, visitante isolado; A + owner storage | testes cross-account e anonymous, IDOR em cada rota, callbacks e sessão; todos negam acesso indevido |
| `SEC-011` browser/security | CSRF/origin, cookies Secure/HttpOnly/SameSite, TLS policy, secrets/rotation, CORS/CSP; owner storage + A | testes positivos/negativos de origin/CSRF/session, scanner/config review e logs sem segredo |
| `SEC-012` quotas | limites de body/import/upload/document, rate limits, quota por identidade/visitante e download; A + owner | limites inclusive concorrentes, respostas previsíveis e sem consumo acima da reserva |
| `DATA-010` lifecycle | backup, restore ensaiado, retention, exclusão, logs e observabilidade; owner storage | restore em ambiente isolado comparado por hashes; deletion/retention testada; alerta simulado e sem manuscrito em log |
| `PROC-010` export | worker/queue com lease/recovery/idempotência e concorrência segura; B + owner | múltiplos workers e crash no claim/render/commit; nada fica falso RUNNING ou perde output; retry idempotente |
| `PROC-011` preview | storage/registry compartilhado ou estratégia equivalente, lifecycle distribuído e tokens isolados; B + owner | criar em instância A, ler/revogar em B; restart/crash/cleanup sem remover sessões vivas |
| `PROC-012` renderer | Chromium/Vivliostyle imagem/runtime fixos, isolamento, timeout/CPU/mem/disk quotas; B | smoke e load bounds por ambiente/OS suportado; runner falha limpo, limpa temp e registra métricas |
| `INFRA-010` environments | dev/test/staging/prod, secrets/config, health/readiness, networking, Postgres/artifacts; owner | configuração validada por environment; DB/test separation; não expor Postgres público |
| `DEPLOY-010` schema/release | migration forward/backward compatibility, rollout, rollback e recuperação; owner+B | ensaio de upgrade/rollback em cópia isolada, backups antes de migração e playbook acionável |
| `OBS-010` CI/CD | proteção main, checks obrigatórios, artifact retention, logs/metrics/traces e alertas; A+B+owner | PR gate consistente; deploy pipeline testado em staging e rollback ensaiado antes de lançamento |
| `LICENSE-010` licença | decisão licença Bookmaker e bundle notices/SBOM de runtime/build/browser | inventário reproducível; author decision; gates de publicação documentados; sem afirmação jurídica automática |

**Fora:** selecionar hosting antes de critérios/custo/ameaças; deploy nesta etapa documental. **Riscos:** sessões em memória e filesystem atual não suportam réplicas, e startup recovery de fila tem escopo global; validar nova estratégia em testes multi-process. **Definition of Done:** todos os grupos críticos têm decisão, implementação futura e testes de aceite; restore, aislamiento, worker e preview passam em staging; incident/rollback playbooks foram exercitados.

## Fase 7 — Gate e lançamento MVP online

**Objetivo proposto:** se a opção C for aprovada, preparar e disponibilizar essa versão somente após todos os gates. **Entregas condicionais:** onboarding/auth GitHub; modo local decidido; fluxo Import→PDF; suporte e política de privacidade; produção configurada, backup inicial, monitoração/alertas, rollback e runbook. **Dependências:** aprovação explícita do escopo, fases 0–6 e decisão de lançamento do autor. **Aceite proposto:** check verde; E2E completo de visitante e duas contas; armazenamento remoto e conflito/revogação; import dos formatos aprovados; PDF; restore testado; security review; licensing decision; operação observável. **Fora:** alegação de suporte a formatos/pares não testados e templates de usuário. **Owners:** A produto, B renderer, storage owner; nomes pendentes. **Paralelo:** smoke editorial e segurança podem ocorrer em paralelo após RC; integração e publicação são serializadas.

## Fase 8 — Expansão editorial após MVP

**Objetivo:** ampliar perfis/objetos e formatos conforme demanda. **Candidatos:** relatório/manual técnico, conto/romance refinado, referências/bibliografia, tabelas/figuras/media local, ODT/PDF extraction, EPUB, templates criados pelo usuário. **Todos são futuros/pendentes**, sem inclusão automática. Cada um precisa de decisão P1–P7 aplicável, custo/licença, corpus, acessibilidade, capacidade de template e critérios Viewer/PDF antes do código.

## Trabalho paralelo e contratos

| Área compartilhada | Responsável único sugerido | Alterações que exigem coordenação/revisão de arquitetura |
|---|---|---|
| Schema do documento, normalizer e fixtures | Programador B | versão/IDs, conversores, semântica de unknowns, snapshots e formato import |
| Template manifest/catalog/registry | Programador B | novos IDs/capabilities, compatibilidade, assets, fontes, schema e engine interface |
| Prisma/migrations | Responsável storage | tabelas/JSON, índices, version/concurrency, queue ownership; um PR de migration ativo |
| Storage contract/adapters/auth | Responsável storage | operações, token/session, conflict, sync state e retenção |
| Publication Engine/Viewer/PDF | Programador B | renderer input, resolved design, package identity, preview contract, queue/worker |
| UI/import/review/design | Programador A | chamadas de contrato, estados UX, accessibility/testids; pode trabalhar em fixtures isoladas |
| CI/test infra | ambos, coordenação storage | DB URL, browser/runtime, permissions, migrations e environment |

Cada pessoa/agent recebe worktree+branch exclusivo. Antes de abrir tarefa compartilhada, escreva ID/contrato congelado, módulos exatos, fixture version, dependência e reviewer. Merge é via PR com review cruzada; ninguém integra diretamente na main. Paralelismo não significa concorrência no mesmo arquivo ou migration.

## Definition of Done comum

1. Critério de aceite observável e associado a ID do SPEC.
2. Diferença restrita ao escopo; mudanças de contrato listam consumidores e compatibilidade.
3. Testes adequados executados em ambiente isolado (`_test` para DB); status diferencia existentes de executados.
4. `pnpm check` executado uma vez por PR; dez ciclos de `test:flows` apenas para áreas sensíveis segundo AGENTS.
5. CI consultado para PR; falhas investigadas e reportadas sem enfraquecer asserções.
6. Links/docs/backlog/ADRs atualizados, sem declarar o planejado como implementado.
7. `git diff --check` limpo, revisão cruzada e árvore limpa antes de push.

## Registro de estado do planejamento

| Item | Estado em 28/12/2026 | Evidência |
|---|---|---|
| Margens por livro (B3) | Implementado na main; teste correspondente identificado | `PublicationDesigner.tsx`, design API/resolver e `test-book-flows.ts`; PR #15 |
| Separador do editor | Implementado na main; teste computed identificado | `ManuscriptEditor.tsx`, `globals.css`, E2E; PR #16 |
| Export queue claim/pump | Implementado na main; teste concorrente identificado | `export-service.ts`, `test-export-service.ts`; PR #17 |
| Confirmação após refresh | Implementado na main; teste normal de fluxo identificado | `PublicationDesigner.tsx`, `test-book-flows.ts`; PR #18 |
| Importação/auth/storage GitHub/online | Planejados e não implementados | Auditoria estática em `docs/audit.md` |
| Testes/CI desta reestruturação | Não executados/confirmados neste registro | Só atualizar após rodar nesta branch/PR |
