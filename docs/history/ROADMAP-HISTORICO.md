# Bookmaker — roteiro de desenvolvimento

As regras permanentes estão em [AGENTS.md](../../AGENTS.md), as decisões de arquitetura em [docs/decisions.md](../decisions.md) e o escopo em [SPEC.md](../../SPEC.md).

## Arquitetura proposta

Monólito modular em monorepo pnpm. `apps/web` concentra a interface Next.js, endpoints locais e persistência Prisma; `packages/book-schema` mantém tipos e validação Zod independentes da UI e do banco; `packages/publication-engine` receberá modelos portáveis e coordenará validação, HTML semântico e execução isolada do Vivliostyle; `templates/` manterá manifestos e CSS editoriais sem código executável do usuário. O schema e as migrations ficam em `apps/web/prisma`.

### Módulos e dependências

- Interface e fluxos de livros dependem dos contratos de `book-schema`; páginas e rotas usam Prisma diretamente e centralizam identidade/posse em `server/books/access.ts`.
- As regras reutilizáveis ficam em `apps/web/src/server/books/access.ts`, `snapshot-policy.ts`, `snapshot-store.ts` e `prisma-errors.ts`; `snapshot-store.ts` concentra as transações e a retenção de snapshots. O CRUD restante usa Prisma diretamente nas rotas e páginas; não existe uma abstração genérica de storage.
- Editor Tiptap consome e produz documentos JSON; snapshots e autosave aplicam as regras de negócio nas rotas e em `snapshot-store.ts`.
- Sistema de templates fornece metadados e CSS ao Publication Engine; não conhece o editor nem o banco.
- Publication Engine recebe livro, seções, design e template já carregados; valida os dados, gera HTML/CSS e invoca Vivliostyle com argumentos separados. O web apenas inicia/consulta exportações e serve os artefatos autorizados.

### Decisões e riscos técnicos

- Usar uma única aplicação Next.js e pacotes internos apenas onde há fronteira real; evitar criar workspace packages vazios.
- PostgreSQL local via Docker Compose para desenvolvimento; o app não deve exigir serviço pago nem credenciais externas. Seed deve ser repetível e incluir conteúdo demonstrativo editorialmente útil.
- Tratar o conteúdo JSON do Tiptap como dado não confiável: validar schema e sanitizar/permitir apenas nós e atributos conhecidos ao renderizar HTML. Imagens precisam de armazenamento local e validação de MIME/tamanho.
- Exportações são processos potencialmente longos e caros: persistir estados, limitar concorrência, definir diretório temporário/output controlado, validar caminhos e nunca concatenar input em shell.
- Preview deve reutilizar o pipeline/CSS do PDF; preview paginado depende das capacidades reais do Vivliostyle e será validado após integração.
- Manter versões estáveis e compatíveis com Node.js 24 LTS. Prisma ORM 7.10.1 requer Node.js 20.19+, 22.12+ ou 24+; migrations permanecem versionadas e o banco segue local.
- O ambiente de execução precisa usar Node.js 24.x e PostgreSQL local ativo para concluir migration e seed.

## Etapas

### Etapa 1 — Fundação (concluída)
- [x] Workspace pnpm e aplicação Next.js/TypeScript/Tailwind em português.
- [x] PostgreSQL local via Compose e configuração de ambiente documentada.
- [x] Schema Prisma para usuários, livros, seções, assets, design, snapshots e exportações; migration inicial.
- [x] Contratos Zod e persistência PostgreSQL via Prisma; as rotas e páginas usam Prisma diretamente, sem abstração genérica de storage.
- [x] Seed idempotente com livro de demonstração, três capítulos, diálogo, citação e separador.
- [x] README com instalação, banco, comandos e limitações.
- [x] Node.js 24 LTS configurado em `.node-version` e `engines`; Prisma ORM atualizado para 7.10.1 estável, com `prisma.config.ts`, datasource por configuração e adapter PostgreSQL.
- [x] Dependência duplicada removida e `pnpm-lock.yaml` gerado com pnpm 9.15.9.
- [x] Engines do lockfile conferidas para Node 24: Next e demais dependências aplicáveis aceitam Node 24; Prisma 7 aceita ^20.19, ^22.12 ou >=24. A variante opcional @img/sharp-win32-ia32 só declara ^20.9 e não se aplica ao Node 24 x64. Instalação repetida em Node 24 x64.
- [x] `pnpm install --frozen-lockfile` executado com sucesso em Node v24.23.0; lockfile permaneceu atualizado.
- [x] `pnpm db:generate` executado com sucesso em Node v24.23.0 (Prisma Client 7.10.1 gerado em `apps/web/src/generated/prisma`).
- [x] `pnpm build` executado com sucesso em Node v26.14.0.
- [x] `pnpm db:migrate` executado com sucesso em Node.js 24.23.0; schema em sincronia, sem migrations pendentes.
- [x] `pnpm db:seed` executado com sucesso no PostgreSQL local.
- [x] `pnpm build` executado com sucesso em Node.js 24.23.0.

**Registro de execução (08/12/2026):** Node.js 24.23.0, pnpm 9.15.9 e Docker Compose disponíveis; PostgreSQL 16 local saudável. Instalação congelada, geração do Prisma Client, migration, seed e build concluídos sem erro.

### Etapa 2 — Gerenciamento de livros (concluída)
- [x] Biblioteca e CRUD real de livros (listar, criar, editar metadados e excluir).
- [x] Estrutura editorial configurável e operações de seções (adicionar, renomear e remover elementos).
- [x] Reordenação persistida e testes dos fluxos principais.

**Registro de execução (08/12/2026):** CRUD de livros e elementos editoriais validado contra PostgreSQL usando servidor Next.js de produção. Os 13 fluxos passaram: listar biblioteca, validar e criar livro, recuperar e editar dados, validar/criar/reordenar/renomear/excluir elementos, exibir a página do projeto e excluir o livro. Os testes encontraram e corrigiram colisões de unicidade na reordenação e na compactação de posições. `pnpm test:flows` concluiu também o build de produção sem erros. Próxima etapa: editor Tiptap com autosave e snapshots.

### Etapa 3 — Editor (concluída com ressalvas)
- [x] Editor Tiptap integrado à página de cada livro, com negrito, itálico, sublinhado, títulos, parágrafos, citações, listas com e sem numeração, links, imagens por URL, separadores de cena, notas de rodapé e desfazer/refazer.
- [x] Autosave com debounce de 1,2 s, estado visível, rascunho local, aviso ao sair com alterações pendentes e recuperação do PostgreSQL ao reabrir.
- [x] Snapshots automáticos limitados por intervalo e recuperação transacional; snapshots protegidos antes de exclusão, restauração e conflito.
- [x] Testes integrados no PostgreSQL e Playwright/Edge para debounce, reabertura, queda/retorno de conexão, persistência e recuperação de versão; build de produção aprovado.

**Decisões e limitações da Etapa 3 (08/12/2026):** o conteúdo permanece como JSON do Tiptap na coluna JSON existente de cada seção. O rascunho não sincronizado fica no `localStorage` por seção e é recuperado no mesmo navegador por até sete dias; ele não substitui backup do navegador. Imagens são referenciadas por URL HTTPS; upload/armazenamento local não faz parte desta etapa. Notas de rodapé são marcadores com texto preservado no JSON e tooltip no editor; paginação e composição editorial ficam para etapas posteriores. Não há edição colaborativa ou resolução de conflito entre dispositivos.

**Ressalvas conhecidas:** snapshots protegidos (`MANUAL`, `PRE_DELETE`, `PRE_RESTORE` e `CONFLICT`) não têm limite automático de retenção e cada um copia o livro inteiro; não há autenticação; não há busca por texto nem comparação entre versões.

**Estabilização E2 — histórico e recuperação do editor:** `AUTO` é criado no primeiro salvamento com alteração e no máximo uma vez a cada 10 minutos por livro. `BOOKMAKER_AUTO_SNAPSHOT_RETENTION` define a retenção, padrão de 50 `AUTO` por livro; a limpeza transacional afeta somente esse tipo. `MANUAL`, `PRE_DELETE`, `PRE_RESTORE` e `CONFLICT` nunca são removidos automaticamente. A lista oferece filtro e paginação e não retorna conteúdo. Snapshots continuam completos para ler e restaurar os registros antigos sem mudar o formato do JSON. A migration acrescenta `kind` (padrão `AUTO`) e `label` opcional sem apagar linhas existentes. Restauração permite títulos e posições diferentes, recria seções excluídas com o mesmo ID e preserva as seções adicionadas depois; também permite restaurar uma seção isolada após um resumo da mudança.

- [x] Comparação canônica do JSON evita snapshots para conteúdo idêntico; relógio injetado cobre intervalo e retenção `AUTO`.
- [x] Tipos protegidos, criação manual, lista sem conteúdo com filtro/paginação e bloqueio da exclusão quando `PRE_DELETE` falha.
- [x] Restauração integral e parcial após renomeação, reordenação, exclusão e criação de seções; erros reais retornam 500.
- [x] Seis gravações na mesma revisão resultam em um sucesso e cinco conflitos; dez seções diferentes salvam sem colisão.
- [x] Migration aplicada a banco isolado que já continha snapshot: linha preservada, listada e restaurada pela API.
- [x] `pnpm test:flows` aprovado em dez execuções consecutivas com build, teste de upgrade e fluxos PostgreSQL/Playwright.

**Registro da estabilização E2 (09/12/2026):** 10/10 execuções consecutivas passaram; cada rodada registrou 48 verificações aprovadas, incluindo o upgrade da migration com snapshot anterior às colunas novas. Os fluxos usaram `bookmaker_test` e `bookmaker_upgrade_test`; Edge instalado. Build reportou apenas os avisos de Node.js 26.14.0, enquanto o projeto declara Node.js 24.x.

**Registro de execução (08/12/2026):** `pnpm test:flows` executou build de produção e 18 verificações, incluindo edição no navegador real, salvamento no PostgreSQL, recuperação após reload, draft offline preservado e sincronizado ao reconectar, além de snapshot/restore via API. Todos passaram.

### Reorganização da experiência de escrita (concluída em 08/12/2026)
- [x] Separar a página do projeto (metadados e estrutura editorial) do editor dedicado por seção em `/books/[id]/write/[sectionId]`.
- [x] Abrir capítulos pela estrutura, navegar entre elementos dentro do editor e criar capítulos pela navegação persistente.
- [x] Criar ambiente responsivo com navegação lateral rolável, documento central amplo, título editável e barra de ferramentas sticky agrupada; em telas estreitas, capítulos e notas abrem em painéis laterais.
- [x] Preservar comandos Tiptap, autosave/debounce, rascunho local, sincronização, status e snapshots/recuperação já existentes.
- [x] Adicionar notas editoriais persistentes ancoradas à seleção, exibidas na margem direita perto do marcador durante a rolagem, com edição e exclusão; manter notas de rodapé existentes.
- [x] Cobrir abertura/troca de capítulos, criação pela navegação, seleção e ciclo de vida de notas nos fluxos Playwright/PostgreSQL.

**Decisão de persistência:** a inspeção confirmou que a nota de rodapé existente é um nó inline `footnote` com texto no atributo `text`, armazenado no JSON da seção. Não há modelo de nota no Prisma. As notas editoriais novas são marks `editorialNote` com `id` estável e texto nos atributos do documento JSON. O schema Zod existente aceita os atributos JSON, e o endpoint de conteúdo persiste o documento integral; snapshots `AUTO` seguem o intervalo de 10 minutos da estabilização E2. A associação segue o comportamento nativo dos marks do ProseMirror: acompanha edições dentro do trecho marcado, mas pode se dividir/remover quando o autor apaga ou substitui todo o texto âncora.

**Registro de execução (08/12/2026):** `pnpm test:flows` passou com build de produção e 24 verificações, incluindo layout móvel, autosave, queda/retorno de conexão, recuperação de snapshots, navegação lateral, criação de capítulo pela sidebar e CRUD persistente de notas editoriais.

### Etapa E3 — Auditoria e validação estrutural (concluída)
- [x] Adicionar `pnpm audit:documents`, somente leitura, sem exibir texto do manuscrito.
- [x] Validar estritamente os nós, marcas, atributos, URLs, profundidade e tamanho permitidos pelo editor; centralizar limites e comparar o schema com as extensões reais.
- [x] Aplicar leitura tolerante e restauração com preservação de texto legado e relatório das normalizações; conflitos de posição de seção retornam 409.
- [x] Rodar `pnpm test:flows` dez vezes no banco `_test`, incluindo os quatro casos de compatibilidade e rejeição de URLs inseguras.

**Registro da execução E3 (09/12/2026):** commits `5d4d03b`, `af7eda9` e `e88c0ee` enviados ao remoto. `pnpm build` e `test:schema` passaram; `pnpm audit:documents` no banco de desenvolvimento retornou `[]` em leitura. A suíte integrada recusou iniciar porque a conexão configurada não termina em `_test`; não foi redirecionada ao banco de desenvolvimento.

**Registro de retomada E3 + E4 (09/12/2026):** nesta sessão, `pnpm install --frozen-lockfile`, `pnpm db:generate`, `pnpm test:schema`, `pnpm check` (`pnpm test:flows`) e `pnpm audit` foram executados. As migrations de `bookmaker_test` estavam em dia; as dez execuções consecutivas de `pnpm test:flows` passaram, cada uma com typecheck, lint, testes unitários, build, integração e E2E. Os fluxos verificaram documento legado válido, documento legado inválido com caminho do erro e rascunho preservado, snapshot legado com normalização e capítulo de 300 mil caracteres; também rejeitaram links `javascript:`, `JaVaScRiPt:`, `java\nscript:` e `data:`, além de imagens `http:` e `data:`. `pnpm audit` reportou `No known vulnerabilities found`. O ambiente local usou Node.js 26.14.0, não o Node 24 declarado; valide também o workflow no GitHub Actions após o push. O container PostgreSQL já em execução publicou `0.0.0.0:5432`, embora o Compose versionado esteja restrito a `127.0.0.1`; foi recriado para aplicar o binding 127.0.0.1:5432; após uma falha transitória de reserva de porta, iniciou saudável. Os bancos _test_ continuaram presentes e o volume não foi removido.

### Estabilização E4 — qualidade e operação local (concluída)
- [x] Centralizar identidade/posse e preservar `snapshot-store.ts` para política e transações de snapshots; CRUD restante usa Prisma diretamente.
- [x] Fixar bindings locais, checagem de migrations antes de `dev`, scripts de qualidade, ESLint e CI em Node.js 24.
- [x] Documentar setup reproduzível, modelo de usuário local, limites de segurança e ressalvas da Etapa 3.

**Verificação do CI (09/12/2026):** a API do GitHub confirmou o workflow `CI` concluído com sucesso nos commits `8d1776e` (run `48349376340`) e `8cd7b5e` (run `48355012809`), ambos na branch `main` e configurados para Node.js 24.

### Etapa 4 — Templates e formatos
- [x] Catálogo de três templates distintos por manifestos validados por Zod e CSS editorial, incluindo metadados de tipografia e formatos compatíveis.
- [x] Seleção de template e formato A4, A5, 14×21 e 16×23 persistida por livro; livros existentes sem design recebem defaults sem migration.
- [x] Allowlist de IDs, validação de margens, geração segura de CSS e prévia compartilhando dimensões e regras de impressão.
- [x] Testes unitários de manifesto, formatos, CSS e injeção; integração da API e upgrade de livro legado; Playwright de persistência e mudança de dimensão.
- [x] Seed idempotente com design padrão válido.

**Registro da Etapa 4 (09/12/2026):** implementados `classic-novel`, `modern-novel` e `classic-horror` em `templates/`; configuração salva pela API autorizada e exibida no projeto. Sem migration: defaults são aplicados na leitura e o primeiro salvamento cria `BookDesign`. A prévia usa o CSS de impressão e as dimensões da fonte única, mas mostra somente um trecho em uma página; não simula paginação, quebras finais nem cabeçalhos/rodapés do Vivliostyle. `pnpm check` passou em Node.js 24.23.0 e `pnpm test:flows` passou em dez execuções consecutivas (RUN 1/10 a 10/10), nos bancos `_test`. O catálogo informa formatos compatíveis. Nenhuma integração Vivliostyle foi iniciada.

**Revisão de arquitetura e limpeza Fase 0 (09/12/2026):** o código usa serviços de regra de negócio e `snapshot-store.ts`, sem uma camada genérica de armazenamento. O workflow `CI` Node 24 foi confirmado verde em `8d1776e` e `8cd7b5e`. `.codex-write-check.tmp` foi removido do índice e ignorado.

### Etapa 3.1 — Correção do layout do editor

Defeito: em `/books/[id]/write/[sectionId]` não se rola o texto com roda/toque (só pela barra lateral) e a barra de ferramentas e a navegação de capítulos sobem junto.

- [x] A casca do editor ocupa 100dvh; barra de ferramentas e navegação de capítulos fixas; SOMENTE a coluna do documento rola (notas da margem acompanham o texto; painéis móveis preservados).
- [x] Cursor visível ao digitar; ao trocar de capítulo a rolagem volta ao topo; autosave, snapshots e notas inalterados.
- [x] Causa raiz registrada. E2E (desktop e móvel): rolar com a roda altera o scrollTop da coluna do documento e a barra/navegação mantêm a posição.

**Registro da Etapa 3.1 (09/12/2026):** causa raiz: `.writing-shell` tinha apenas `min-height`, sem limitar a altura nem ocultar o overflow; a página externa podia rolar junto com o painel. A casca agora mede `100dvh`, o cabeçalho e painéis ficam dentro do layout sem rolagem, somente `.writing-document` rola, e a troca de capítulo redefine seu `scrollTop`. A varredura do documento e o E2E desktop/móvel verificaram o cursor com cor visível, a posição fixa dos painéis, a volta ao topo e a preservação dos fluxos de autosave, snapshots e notas. `pnpm test:flows`: 10/10 execuções consecutivas aprovadas em Node.js 24.23.0.

### Etapa 3.2 — Notas ancoradas ao texto na margem do editor

Defeito relatado: ao rolar a página, as notas da margem se acumulam num único ponto em vez de ficarem ao lado do trecho que referenciam; notas de rodapé e de fim não aparecem na lateral.

- [ ] Notas da margem posicionadas em relação à âncora dentro da coluna que rola (movem-se junto com o texto); sem sobreposição (empilhar apenas o necessário, mantendo a ordem do texto).
- [ ] Notas de rodapé indicadas na margem junto ao marcador.
- [ ] Notas de fim: PENDENTE de confirmação do autor sobre a semântica (hipótese: tipo novo de nota que o PDF reúne no final do capítulo/livro). Não implementar até a decisão ser registrada em `docs/decisions.md`.
- [ ] E2E (desktop e móvel): ao rolar, cada nota mantém o mesmo deslocamento vertical em relação à sua âncora.

Commit: `Document editor notes anchoring task`.

### Pré-requisitos da Etapa 5 (higiene)

- [ ] CI verde no último commit (autor confirma na aba Actions). Estado do CI de `713eb42`: não consultado; confirmação pendente do autor.
- [x] Varredura de mojibake; `.editorconfig` e `.gitattributes` fixando UTF-8 e finais de linha.
- [x] Sem caminhos absolutos locais nos docs; E2E de template/formato com `data-testid` e app reconstruído antes de rodar.

### Etapa 5 — Motor de publicação

**Correção 5B.1 (10/12/2026):** reprodução em PDF real com CLI 11.6.0 confirmou que COPYRIGHT, DEDICATION, EPIGRAPH e EPILOGUE compartilhavam a página 3, enquanto ACKNOWLEDGMENTS, ABOUT_AUTHOR e APPENDIX compartilhavam a página 4. O CSS agora inicia cada uma dessas sete seções em página nova; SECTION permanece no fluxo. Os 12 PDFs (3 templates × 4 formatos) conferiram página distinta para cada título e reinício da nota fora de capítulo em 1, além da numeração dos capítulos. O sumário continua listando apenas capítulos; decidir se PART, EPILOGUE e APPENDIX devem aparecer nele fica para o autor.
- [x] 5B.1 Paginação: cada seção editorial solicitada começa em página nova, SECTION permanece no fluxo e notas fora de capítulos reiniciam em 1. PDFs reais conferidos nos 3 templates × 4 formatos.

- [ ] Spike: Vivliostyle CLI (versão estável atual, FIXADA e documentada) gera PDF local e no CI a partir de HTML estático nos 4 formatos (A4, A5, 14×21, 16×23); MediaBox confere com o formato; sumário com `target-counter` testado (ou alternativa documentada); navegador instalado no CI; scripts do documento desativados. **Local verificado em 09/12/2026:** CLI 11.6.0 fixada; PDFs 12/12 (3 templates × 4 formatos), MediaBox e páginas reais do sumário conferidos; CI ainda pendente.
- [x] 5A Compilador (`packages/publication-engine`, função pura): JSON Tiptap -> HTML semântico seguro por allowlist; escape; esquemas de link seguros; `editorialNote` fora da saída; notas de rodapé dentro; imagens só https com política de imagens remotas documentada; folha de rosto e sumário GERADOS; no editor, seções geradas mostram painel "Gerado automaticamente". Testes: nós/marcas permitidos, injeção, documento legado válido e inválido, seções geradas. Verificado em 09/12/2026: unitários, `pnpm check` e `pnpm test:flows` 10/10.
- [x] 5B Montagem: `resolveDesign(template, ajustesDoLivro, ajustesDaSeção)` puro, tipado, com `schemaVersion` (por ora só template+formato; precedência seção > livro > template testada); motor e preview recebem o design resolvido; o livro guarda cópia do design resolvido; CSS gerado só de valores validados (custom properties + `@page`/páginas nomeadas); regras editoriais mínimas (capítulo em página nova, órfãs/viúvas, numeração); fontes empacotadas com licença livre, sem depender do sistema; preview e pacote usam o MESMO gerador; snapshot estável do HTML/CSS nos 3 templates. **Fontes empacotadas verificadas em 09/12/2026:** Cormorant Garamond, Lora e Montserrat OFL 1.1; spike confirmou as famílias embutidas nos PDFs dos 3 templates × 4 formatos, sem substituição por fontes de sistema.

**Registro da Etapa 5B (10/12/2026):** testes de regressão reproduziram a divergência entre `.book-preview` e `.book-publication` e entre os geradores; a prévia e a exportação agora compartilham a renderização de seção e a mesma raiz. A prévia normaliza documentos legados, a exportação continua estrita, `editorialNote` não aparece, diálogo e separador de cena têm tratamento editorial compartilhado. Os temas usam apenas a raiz comum e não definem tipografia; capitular é limitada ao primeiro parágrafo elegível. Design subiu para schemaVersion 2: snapshots v1 re-resolvem o catálogo em memória, sem migration/escrita; nenhum PDF de usuário foi gerado com v1. O spike usa pacote controlado e runner real, confirmou CLI 11.6.0, Vivliostyle.js 2.47.0 e `allowScripts=false`; os 12 PDFs (3 temas × 4 formatos) passaram MediaBox, sumário, fontes, separador, notas na mesma página da chamada, ausência de `editorialNote` e efeito exclusivo do tema. GCPM reinicia numeração por capítulo; a prévia de navegador mostra nota inline. `pnpm check` passou e `pnpm test:flows` passou 10/10 consecutivas nos bancos `_test`. Amostras A5 para revisão: `artifacts/etapa-5b-amostras-jYbTsz/`. CI do GitHub não foi consultado.
- [x] 5C-1 Motor, estados e fila: runner Vivliostyle externo com versão fixada, estados persistidos, uma exportação por vez, timeout, diretórios temporário/saída controlados, recuperação de RUNNING órfão, retenção e logs sem texto do manuscrito.

**Registro da 5C-1 (10/12/2026):** enqueue transacional verifica a posse, congela pacote e design e persiste contentHash; gate do PostgreSQL serializa jobs FIFO com limite configurável. Recuperação, integridade do pacote, estados condicionais, timeout/falha, retenção, limpeza, caminhos e privacidade de erro cobertos por testes. Integração gerou PDF real pela CLI e confirmou que edições após enqueue não mudam a saída. Node.js 24.24.0; pnpm check passou e pnpm test:flows passou 10/10 consecutivas em bookmaker_test. CI remoto não consultado nesta sessão.
- [x] 5C-2 API, UI e E2E: iniciar/consultar exportações, download autorizado com nome seguro e testes de ponta a ponta. **Verificado em 10/12/2026:** rotas de criação, histórico, estado e download; autorização por posse e vínculo job/livro; validação do arquivo; painel com atualização de fila e histórico; teste de integração com serviço real e E2E de exportação/download no navegador. `pnpm check` passou; `pnpm test:flows` passou em 10 execuções consecutivas após reinício da contagem por falha intermitente de `networkidle`, substituído por `domcontentloaded` mais espera de elemento. Bancos de teste `_test`; CI remoto run 48647527446/job 149513634999 passou no commit 5ed9aec.
- [x] 5D Validação do PDF real: páginas > 0, tamanho = formato escolhido, texto dos capítulos presente, fontes embutidas, sumário com páginas corretas, matriz 4 formatos × 3 templates; E2E de exportar e baixar.

**Registro da Etapa 5D (10/12/2026):** `pnpm test:publication-spike` gerou e analisou 12 PDFs reais em sequência com Vivliostyle CLI 11.6.0/Vivliostyle.js 2.47.0. PDF.js confirmou páginas > 0, MediaBox de todas as páginas nos quatro formatos (tolerância 1 pt), conteúdo e ordem dos quatro capítulos, recursos de fontes incorporados sem substituição de sistema, e números do sumário iguais aos fólios impressos nas páginas físicas correspondentes. O E2E exportou pela interface e analisou o arquivo baixado real. `pnpm check` passou e `pnpm test:flows` passou em dez execuções consecutivas, com bancos `_test`; `git diff --check` passou. CI remoto run 48670975989/job check passou no commit 9555a18 (SHA 9555a18622136c820cb1bca997d2cecd67162b2d). A validação usa `pdfjs-dist` já existente; não exige Poppler ou outra ferramenta externa. PDFs e pacotes da matriz são temporários e removidos ao final.

### Etapa 6 — Preview e refinamento (sem mudanças)

- [ ] Preview paginado usando o pipeline de publicação.
- [ ] Conferência visual e correção de paginação/elementos editoriais.
- [ ] Testes de ponta a ponta, acessibilidade básica e revisão de documentação.

### Etapa 7 — Diagramação do livro (configurações e ajustes por capítulo)

- [ ] Na página do projeto fica só um botão "Diagramação", que abre tela/painel próprio de configuração.
- [ ] Configurações gerais: fonte principal (lista curada de fontes empacotadas), tamanho, entrelinha, margens, espaçamento e recuo de parágrafo, capitular (liga/desliga, em quais elementos, altura), numeração de página (posição, alinhamento, página inicial, omitir em aberturas), cabeçalhos/rodapés correntes (conteúdo: título do livro/capítulo; posição; alternância par/ímpar), estilo de abertura de capítulo, glifo do separador de cena.
- [ ] Ajustes por seção/capítulo (herdam do livro e permitem sobrescrever, ex.: cabeçalho diferente em um capítulo), com indicação visual do herdado vs. sobrescrito e botão de restaurar o padrão.
- [ ] Tudo é dado estruturado (schema Zod versionado) com limites; o CSS é gerado, nunca digitado; preview atualiza com as mudanças.
- [ ] Testes: precedência, limites, persistência, PDF real refletindo capitular/numeração/cabeçalho.

### Etapa 8 — Importação de conteúdo

- [ ] Texto colado/Markdown: separar em capítulos por títulos ou marcadores ("Capítulo N"), parágrafos e diálogos; tela de revisão antes de criar/aplicar.
- [ ] Word (`.docx`): converter preservando títulos, ênfases, listas, citações e notas de rodapé quando possível; relatório do que foi normalizado ou descartado.
- [ ] PDF: melhor esforço (estrutura por heurística; PDF escaneado fora do escopo ou OCR opcional), sempre com tela de revisão e limitação declarada na UI.
- [ ] Segurança: limites de tamanho, validação do tipo real do arquivo, proteção contra arquivos compactados maliciosos, nenhum macro executado, timeout; snapshot automático antes de importar para livro existente; resultado passa pela validação estrita da E3.
- [ ] Pipeline em camadas: leitor de formato -> representação intermediária -> detecção de estrutura -> revisão -> persistência.

### Etapa 9 — Templates do usuário

- [ ] Biblioteca: templates nativos (somente leitura) e do usuário (editáveis); duplicar e ajustar pelo painel da Etapa 7; salvar o design de um livro como novo template.
- [ ] Armazenamento: manifesto JSON estruturado (Zod) + fontes empacotadas; CSS gerado e exportável; importar/exportar como pacote (manifesto + CSS + fontes).
- [ ] Versionamento: o livro referencia template + versão e guarda o design resolvido; atualizar para nova versão é ação explícita.
- [ ] CSS escrito à mão: modo avançado FUTURO, atrás de sanitizador (proibir `@import`, `url()` remoto, expressões, seletores fora do escopo do livro), com testes de segurança; não implementar sem decisão do autor.

## Critério de avanço

Ao final de cada etapa: executar as verificações pertinentes, corrigir o que falhar, marcar somente itens verificados e registrar data, resultado e próximo passo. Nenhuma ação visual sem comportamento real será considerada concluída.

## Revisão estratégica — plano proposto (11/12/2026)

Esta seção preserva os registros anteriores acima. A sequência abaixo substitui a ordem antiga das etapas 6–9 para trabalho futuro; não marca nenhuma delas como iniciada ou concluída. O catálogo atual, o schema Prisma e o editor continuam sendo a linha de base. Decisões arquiteturais pendentes estão em `docs/decisions.md`.

### Diagnóstico verificado da implementação atual

| Capacidade | Estado | Evidência e limite |
|---|---|---|
| Catálogo de templates | IMPLEMENTADO E VERIFICADO | Três pastas oficiais; `template.json` e `theme.css`; loader server-side confere ID de pasta, parse JSON e CSS não vazio. |
| Contrato do manifesto | IMPLEMENTADO PARCIALMENTE | Zod estrito valida ID allowlisted, nome, descrição, formatos, tipografia e margens. Não declara perfil, objetos/capacidades, componentes ou versão própria do template. |
| CSS e segurança do template | IMPLEMENTADO E VERIFICADO | CSS oficial lido como dado; dimensões e variáveis validadas geram regras de impressão. Não há editor/upload de CSS pelo usuário; CSS avançado é só futuro. |
| Design salvo no livro | IMPLEMENTADO PARCIALMENTE | `BookDesign.themeId`, `trimSize` e `customOptions`; seleção salva; snapshot resolvido `schemaVersion: 2`. Sem profileId, versão imutável de template ou snapshot da entrada canônica completa do design original. |
| Isolamento de templates | IMPLEMENTADO PARCIALMENTE | Templates oficiais são arquivos do catálogo e o livro salva design resolvido, evitando mudança silenciosa via catálogo no design armazenado; cópia editável, atualização explícita/versionada não existe. |
| Resolver template → livro → seção | IMPLEMENTADO PARCIALMENTE | `resolveDesign` aplica formato, margens e tipografia; não persiste ou representa herdar/ativar/desativar e seção não tem override salvo. |
| Interface de diagramação | IMPLEMENTADO PARCIALMENTE | Página do projeto mostra seleção de template/formato e preview de trecho numa página; não expõe os demais campos do resolver, estados de herança ou ajustes locais. |
| Estrutura BookSection | IMPLEMENTADO PARCIALMENTE | `SectionType` em Prisma e enum no Zod listam doze tipos fixos; BookSection guarda JSON de conteúdo e posição. Novos tipos exigem mudança central e provável migration. |
| Nós/marcas Tiptap | IMPLEMENTADO PARCIALMENTE | `extensions.ts` registra StarterKit e SceneBreak/Footnote/EditorialNote; allowlist/schema e renderer enumeram nós/atributos/marcas centrais. Nó novo atravessa código central e validação. |
| Migração de conteúdo legado | IMPLEMENTADO PARCIALMENTE | Validação estrita em gravação e normalização tolerante de nó desconhecido preservando texto; não há catálogo semântico nem conversor versionado por perfil. |
| HTML semântico/exportação | IMPLEMENTADO PARCIALMENTE | Renderer allowlisted, escape de texto/atributos, perfil de validação strict/tolerant e Vivliostyle externo 11.6.0; switch do renderer conhece lista fixa de nós/tipos. |
| Preview paginado | PLANEJADO, MAS NÃO IMPLEMENTADO | Preview atual é iframe de página única/trecho; não tem navegação real paginada Vivliostyle. |
| Objetos acadêmicos/técnicos | NÃO CONTEMPLADO | Sem referências estruturadas, tabelas científicas, equações, teoremas, algoritmos, avisos ou procedimentos como objetos de perfil. Código genérico não os implementa. |
| Perfis de publicação e compatibilidade | NÃO CONTEMPLADO | Sem entidade/perfil, matriz de capacidades, validação de adequação ou metadados independentes do template. |
| Page Masters e fólio independente | PLANEJADO, MAS NÃO IMPLEMENTADO | Há regras CSS gerais/páginas nomeadas; sem modelo de mestre ou distinção de domínio entre contador, visibilidade, reinício e página física. |
| Importação | PLANEJADO, MAS NÃO IMPLEMENTADO | Pipeline de revisão está em decisão/roadmap, sem experiência e conversores de texto/Markdown/DOCX/PDF inspecionados nesta auditoria. |
| Templates do usuário | PLANEJADO, MAS NÃO IMPLEMENTADO | Duplicar, editar, empacotar, versionar/distribuir e atualização explícita ainda não existem. |
| Organização da página do projeto | IMPLEMENTADO PARCIALMENTE | Editor separado em rota própria. Página do projeto ainda combina metadados, diagramação/preview, exportações, estrutura e formulário de criação; estrutura e ações editoriais dividem uma página longa. |
| Bibliografia, mídia gerenciada e preflight | NÃO CONTEMPLADO | `Asset` existe no Prisma, mas fluxo de upload/biblioteca/processamento local não foi identificado; bibliografia e preflight sem implementação. |

#### Personalização disponível hoje

O resolver permite formato, margens e tipografia (família, tamanho, entrelinha, alinhamento) no nível do livro/seção em chamada pura. Aplicação real da interface/API salva só template e formato. Capitular é CSS condicional do template `classic-novel`, não escolha por seção. Numeração, cabeçalho/rodapé e aberturas são regras CSS estáticas; não há controle de autor, alinhamento geral não está no seletor atual, e exceção de quebra/abertura por seção ou objeto não é exposta. Não confundir regra estática do CSS com configuração editável.

#### Auditoria de interface

Atuais: projeto mostra formulário de metadados, seletor e preview, histórico de PDF e estrutura com formulário de inclusão; editor fica em `/write/[sectionId]`. A página mistura gestão de metadados, diagramação, manuscrito e publicação; ações frequentes de abrir/continuar manuscrito ficam na lista estrutural, enquanto a prévia é só de um trecho. Recomendação: Visão geral, Manuscrito, Diagramação, Prévia e publicação (mesma área com navegação para ambas) e Detalhes do projeto. Histórico/validação agrupam-se com Prévia e publicação; não criar uma seção de navegação para cada botão. Editor permanece dedicado à escrita.

### Priorização por entrega

Escala: P0 bloqueia fundação/fluxo central; P1 alto valor próximo; P2 valor após dependências; P3 exploratório. Complexidade refere-se à entrega mínima descrita.

#### Etapa 6 — Preview paginado fiel

- **Prioridade/valor:** P0; conferir o livro com composição real antes de exportar.
- **Dependências:** Etapa 5 existente; mesmo HTML/CSS/pacote congelado que a exportação; ambiente seguro para Viewer.
- **Complexidade:** média/alta. **Riscos:** compatibilidade Viewer/CLI, processo/browser, isolamento, ciclo de atualização e diferenças entre viewport e PDF.
- **MVP e aceite:** viewer paginado real do pipeline; navegação, zoom/fit e recarga depois de salvar design/manuscrito; conteúdo/páginas correspondem ao PDF da mesma entrada; scripts externos desativados; teste E2E e PDF real em formatos/tipos de seção de regressão; tratar erro/tempo de geração.
- **Fora:** anotação/revisão colaborativa, viewer mobile avançado, pré-impressão industrial.

#### Etapa 7 — Estúdio de diagramação e experiência do projeto

**7A Navegação do projeto.** P1; reduz carga cognitiva e caminhos. Depende do mapa atual e rotas. Complexidade média; risco de regressão em E2E/URLs. MVP: Visão geral/Manuscrito/Diagramação/Prévia e publicação/Detalhes; manter edição dedicada; acesso a fluxo frequente em até dois passos desde overview; sem duplicar painel. Fora: redesign global do dashboard.

**7B Configuração geral e overrides locais tipados.** P1; controle do resultado por autor. Depende do resolver/schema v2 e Etapa 6 para revisão visual. Complexidade alta; risco de explosão de opções e outputs não suportados. MVP: propriedades curadas, herança template→livro→seção, estados inherit/override-enabled/override-disabled e restaurar padrão; iniciar por capitular, cabeçalho/folio, alinhamento/espaçamento de título e quebra/abertura. Testar resolver, persistência API, UI e PDF real. Fora: tamanho físico local, CSS livre, override por qualquer nó.

**7C Page Masters e numeração.** P1 após 7B; melhora paginação editorial. Complexidade alta; risco de semântica ímpar/par e divergência de engine. MVP: mestre comum, abertura de capítulo e página de rosto; separar fólio visível, contador lógico, reinício permitido e página física; testes de sequência PDF, páginas ocultas e páginas em branco. Expandir parte/referências/anexos depois. Fora: impressão com sangria/lombada.

#### Etapa 8 — Perfis de publicação e objetos semânticos

Dividir em gates para não entregar “extensibilidade” em bloco:

- **8A Modelo versionado e compatibilidade do template — P0.** Valor: separar semântica de aparência. Dependências: Etapas 6 e desenho aprovado. Complexidade alta. Riscos: schema amplo demais, acoplamento e migração destrutiva. MVP: entidades conceituais independentes (profileId/version e templateId/version), capacidades declarativas, matriz com estados verificados e relatório de compatibilidade. Aceite: troca de template mantém conteúdo/IDs/hash semântico; combinação incompatível bloqueada antes de preview/export; nenhum código executável no manifesto. Fora: editor de perfil pelo usuário.
- **8B Registry e legado — P0.** Valor: adicionar tipos sem enum/migration por tipo e preservar documentos. Depende de 8A. Complexidade alta. MVP: registry confiável da aplicação, schemas Zod versionados, registry de renderers semânticos/extensions Tiptap, mecanismo de capability por profile; adaptadores dos doze `SectionType` e nós legados, conversão idempotente, relatório e snapshots restauráveis. Aceite: round-trip JSON/editor/HTML/PDF e fixtures de legado; renderer desconhecido nunca some silenciosamente; inclusão de tipo de catálogo não exige mudança em enum de banco. Fora: definições JS/HTML do usuário.
- **8C Perfil ficção — P0.** Complexidade média. Migrar comportamento atual como primeiro perfil sem regressão de três templates, doze formatos-testes aplicáveis e snapshots. Fora: perfis adicionais.
- **8D Relatório técnico — P1; depois manual técnico P1.** MVP relatório: seções, procedimento/aviso, código, tabela básica; manual adiciona passos/checklist/diagramas. Dependências: 8B, preview, renderer de tabela/código. Complexidade média/alta; riscos de semântica/a11y e paginação. Aceite: preflight/capacidades e PDF sem perda. Fora: normas industriais certificadas.
- **8E Artigo científico — P1, fatias; livro acadêmico/didático P2; tese/dissertação P2/P3.** Começar por metadados e objetos requeridos após bibliografia/mídia. Complexidade alta. Aceite e MVP específico aprovados em decisão de escopo antes de cada fatia; sem declarar conformidade universal. Fora: catálogo completo de fórmulas/normas no primeiro perfil.

#### Etapa 9 — Importação orientada pelo perfil

- **Prioridade/valor:** P1; aproveitar manuscritos sem perder semântica.
- **Dependências:** representação intermediária/registry 8B e revisão/confirmar perfil 8A.
- **Complexidade:** alta, dividida por formato. **Riscos:** parsers hostis, heurística incorreta, perda silenciosa.
- **MVP em subentregas:** texto/Markdown; DOCX; PDF textual depois de medição de viabilidade. Cada uma valida magic/type, tamanho/zip bomb, timeout, converte para IR e mostra mapeamentos/descartes antes de gravar; snapshot anterior e validação do perfil. Aceite: fixtures adversariais e round-trip/revisão confirmada; nenhuma escrita antes de confirmação.
- **Fora:** OCR, layout PDF perfeito, macros.

#### Etapa 10 — Templates personalizados e distribuição

- **Prioridade/valor:** P1 após contrato estável de perfil/objetos e ajustes.
- **Dependências:** 8A/8B, 7B, formatos/preview e pacote portátil.
- **Complexidade:** alta. **Riscos:** CSS/ativos maliciosos, licenças, atualização que altera livro.
- **MVP:** duplicar oficial, editar parâmetros permitidos, salvar design corrente, versionar, importar/exportar pacote com manifesto/capacidades/fontes licenciadas/checksum; oficiais read-only; pin de versão e snapshot por livro; atualização explícita com comparação e rollback. Aceite: template importado passa schema/compatibilidade, mudança não altera livro existente, template não executa código.
- **Fora:** CSS arbitrário, marketplace, sincronização remota.

#### Etapas posteriores — entregas separadas por dependência

- **Bibliografia/CSL — P1 acadêmico:** gerenciador estruturado e vínculos primeiro; depois importar BibTeX/RIS e avaliar CSL/citeproc-js. Complexidade alta; depende de perfil/artigo; aceite citações e referências determinísticas no Viewer/PDF. Fora: todas as normas em uma entrega.
- **Mídia local — P1:** biblioteca, validação, alt, miniatura, reuso, processamento seguro. Complexidade média/alta; depende de storage local portátil; aceite mídia em pacote offline e PDF. Fora: cloud pago.
- **Tabela/equação/teorema/algoritmo — P1 acadêmico/P2 geral:** protótipos isolados, schemas e HTML semântico; avaliar KaTeX/MathJax em Viewer e PDF. Alta; aceite numeração/âncoras/refs e testes reais. Fora: execução de algoritmo.
- **Preflight — P1:** erros/avisos/recomendações e localização; depende de objetos/profile e sinais do paginador; complexidade média/alta. MVP com conteúdo vazio, hierarquia, referência, alt/legenda, compatibilidade e overflow detectável. Fora: correção automática silenciosa.
- **Backup/portabilidade — P1:** pacote restaurável após modelo 8; complexidade média; aceite import/export com IDs, perfil, assets, design e snapshots e relatório de versão. Fora: Git sync.
- **Busca global/comandos/atalhos — P2:** medir corpus e UX; sem depender de auth multiusuário.
- **Comparação de snapshots/marcos — P2:** após estabilizar modelo semântico; conservar recuperação atual.
- **EPUB 3/intercâmbio — P2:** spike de compatibilidade e acessibilidade após renderer comum e mídia; verificar leitores reais.
- **Colaboração, Git sync, plugins e IA — P3 candidatos:** sem etapa comprometida; autenticação, propriedade, permissões, conflitos, sandbox e opt-in precisam de decisões próprias.

### Ordem e justificativa

Recomendação: 6 → 7A → 7B/7C em fatias → 8A/8B/8C → 8D/8E por demanda → 9 por formato → 10. A proposta do autor acerta ao antecipar perfis antes da importação; a principal alteração é fazer primeiro os contratos de compatibilidade e migração 8A/8B e iniciar com ficção, mantendo artigo científico após bibliografia, mídia e renderização de objetos necessários. Templates de usuário ficam depois dos contratos e da experiência de ajustes para não versionar um formato que ainda muda. Etapa 7 começa com navegação e resolve dependência de descoberta antes de crescer controles. Preview paginado permanece primeiro, pois todas as regras de design/profile precisam de validação de saída real.

### Gates globais e estado

Nenhum item futuro pode ser marcado completo apenas por schema/modelo conceitual ou preview em tela. Requer critérios próprios, testes solicitados/previstos no gate de implementação, PDF real para composição, compatibilidade e legado; registrar Node, resultado e data segundo AGENTS.md. CI remoto não foi consultado nesta revisão; os registros históricos permanecem acima e não certificam o estado atual do remoto.

## Etapa 6B — Serviço de Preview (plano aprovado; execução incremental)

**Estado:** arquitetura P8–P10 aprovada em 11/12/2026; 6B.1 implementada localmente, mas ainda não aceita integralmente. A POC 6A demonstrou Viewer 2.47.0, CLI 11.6.0, Core 2.47.2, dois pares template/formato, assets locais, navegação e nenhuma requisição externa na matriz executada. Ela não comprovou geometria, paridade de paginação com PDF, expiração por tempo real, limpeza ociosa, identidade multiusuário ou a matriz completa. Arquivos da POC são evidência experimental e não especificação executável.

### Implantação observada e proposta

O projeto executa Next.js local em `127.0.0.1`; Docker Compose fornece PostgreSQL local com volume persistente. Exportação grava pacote e PDF em filesystem configurável (`BOOKMAKER_EXPORT_STORAGE_DIR`), e sua fila combina tabelas PostgreSQL, gate no banco e agendamento em memória. Não há Dockerfile/deployment serverless/storage compartilhado identificado. Portanto, o modelo atual suportado é uma instalação local de uma instância, com banco e filesystem persistentes no mesmo ambiente; múltiplas instâncias, serverless e disponibilidade distribuída não são garantidas. O agendador local de exportação também limita inferências sobre alta disponibilidade.

| Opção | Adequação observada | Proposta |
|---|---|---|
| Sessões em memória + filesystem temporário local | Simples para instalação local de processo único; reinício perde sessões e limpeza depende do processo. | Usar no primeiro serviço local, com metadados em memória apenas como índice, TTL verificado em toda leitura e sweep/lazy cleanup; nunca timers como controle de validade. |
| Sessões persistidas + temporário local | Metadados sobrevivem reinício, mas outra instância não consegue ler os artefatos locais. | Não adotar por si só; pode ser evolução de nó único se recuperação após restart for requisito, com estado `UNAVAILABLE` quando artefato faltar. |
| Artefatos compartilhados + sessões centralizadas | Necessário para instâncias intercambiáveis e escalabilidade horizontal; requer storage compartilhado e coordenação transacional/expiração central. | Fora da implantação atual. Se compartilhamento for aprovado, avaliar storage compartilhado já operável e persistência central; não introduzir Redis/S3/serviço pago sem requisito comprovado. |

**Recomendação:** primeira implementação local usa serviço no monólito Next, pacote editorial imutável em diretório temporário local e registro de sessão em memória, com limites, sweep periódico oportunista e validação de TTL em cada acesso. Documentar indisponibilidade após restart e recriação do preview. Para deployment compartilhado, isso não basta: exigir autenticação real, armazenamento compartilhado e estado centralizado de sessão/leases antes de anunciar múltiplas instâncias. ExportJob não participa do preview.

### Contrato e identidade editorial propostos

`POST /api/books/{bookId}/previews` recebe schema estrito `{}` (o preview usa design persistido; não aceita template/formato arbitrário). Exige autorização de livro e gera pacote a partir da revisão persistida no banco. Retorna `201 { sessionId, documentUrl, viewerUrl, expiresAt, revisionIdentity }`; `documentUrl` é mesma origem local e bearer token opaco, enquanto `viewerUrl` aponta somente para Viewer local allowlisted. Não retornar caminho de filesystem nem token em logs.

Respostas padronizadas: `400 INVALID_REQUEST`, `401 UNAUTHENTICATED` quando houver autenticação, `404 BOOK_NOT_FOUND` para inexistente/não autorizado sem revelar IDOR, `409 PREVIEW_LIMIT`, `422 INVALID_DOCUMENT`/`DESIGN_UNAVAILABLE`, `503 PREVIEW_UNAVAILABLE` e `500 INTERNAL_ERROR` com `requestId`. Assets: `404` uniforme para sessão ausente, expirada, revogada, asset ausente ou fora do escopo; `403 ORIGIN_NOT_ALLOWED` pode ser usado apenas como defesa adicional, sem substituir autorização. Estados internos: `CREATING → ACTIVE → EXPIRED | REVOKED | UNAVAILABLE`; falha de criação limpa diretório parcial e não deixa sessão ativa.

A identidade imutável deve conter `bookId`, identidade/hash do conteúdo persistido, versão/revisão de seção ou snapshot persistido, design resolvido (template e formato), versão do Publication Engine e digest SHA-256 determinístico de todos os arquivos servidos. A captura deve ler conteúdo/design de modo consistente; hash de entrada e pacote permitem auditar a mesma origem. Preview não inclui estado Tiptap não salvo. Atualização de manuscrito/design cria nova revisão de preview; sessão ativa nunca é reescrita.

### Segurança, sessões e retenção

- Token bearer: mínimo de 256 bits criptográficos, codificação URL-safe, segredo mostrado somente na resposta de criação; persistir hash SHA-256 do token quando aplicável e comparar em tempo constante. Token nunca é autorização de origem nem identificador de livro. Rotas exigem token + estado/escopo válidos; criação sempre reautoriza o usuário autenticado futuro pelo guard central existente, sem identidade paralela.
- Hoje `getCurrentUser()` resolve uma única conta por `BOOKMAKER_LOCAL_USER_EMAIL` (fallback `autora@bookmaker.local`); `requireOwnedBook()` filtra `Book.id` e `ownerId`. Isso garante o filtro de propriedade dentro da conta local selecionada, mas não autenticação, sessão de usuário, distinção de usuários reais ou isolamento multiusuário verificável. Não afirmar tal isolamento até autenticação com usuários distintos e testes correspondentes.
- Escopo fixo em livro, identidade de conteúdo e design; revogação explícita e ao apagar livro; TTL padrão proposto de 5 minutos sem renovação na 6B. Recriar preview para renovar. Limite inicial proposto: 3 sessões ativas por livro e 10 por usuário autenticado/instalação, sujeito à aprovação e configuração validada. Limites do pacote: 100 MiB por sessão, 1 GiB total temporário e rejeição antes de servir ao exceder; confirmar por medição na implementação.
- Limpeza: varredura lazy antes de criação/acesso mais sweep periódico limitado, ambos baseados em relógio injetável e `expiresAt`; startup remove diretórios abandonados com prefixo exclusivo após validar raiz e idade. Não confiar em timer para expiração. Restart invalida sessões em memória e remove órfãos; cliente recebe indisponibilidade e cria sessão nova. Falta de arquivo dentro de sessão ativa é `UNAVAILABLE`, nunca fallback a caminho arbitrário.
- Cada rota usa allowlist fechada de nomes/árvores geradas pelo Publication Engine, resolve `realpath` da raiz e arquivo, confere contenção, tipo regular e rejeita symlink/links fora da raiz; não aceitar caminho absoluto, URL, query de origem do asset, `..`, separadores alternativos ou nomes fornecidos pelo usuário. HTML/CSS não carregam URLs externas. CORS é somente política de navegador, não autorização. Validar `Origin` na criação e no asset quando presente; não confiar em `Referer` (ausente, controlável e potencial vazamento). Mitigar tokens em access logs, erros, analytics, traces, history e mensagens; `Referrer-Policy: no-referrer`, URLs sem token em logs e redaction explícita.
- Cabeçalhos: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; CSP estrita por origem/recurso, sem scripts no documento editorial, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, fontes/imagens/styles self e frame policy compatível apenas com Viewer local. Definir `frame-ancestors` para aplicação local allowlisted; não usar `X-Frame-Options` que impeça o iframe legítimo. CORS explícito apenas para Viewer local e `Vary: Origin`.

### Fidelidade, matemática e licenciamento

Validar Viewer e PDF a partir do mesmo digest de pacote: dimensões físicas medidas em CSS px/mm e PDF, número/ordem de páginas, texto por página, fontes carregadas, imagens, sumário, folios e quebras. Usar fixtures e infraestrutura 5D, registrar versão de engines e screenshots/relatório. Matriz progressiva: Classic Novel/A4 e A5; Modern Novel/A4 e A5; Classic Horror/A4 e A5; depois os doze pares template × A4, A5, 14 × 21 cm, 16 × 23 cm. Não inferir a matriz completa da POC.

Tolerâncias propostas: dimensões físicas até 0,5 mm; contagem e sequência de conteúdo/folios exatas quando engines recebem os mesmos recursos; fontes e imagens esperadas carregadas; comparação visual por alinhamento/perceptual diff com limiar documentado, sem igualdade pixel a pixel. Qualquer diferença de paginação é falha de fidelidade a investigar por CSS paginado, métricas de fonte, versionamento de Core/Viewer/CLI e regras de layout; registrar caso mínimo, páginas afetadas e decisão de tolerância, sem esconder a divergência.

MathJax não entra na 6B. Para documentos matemáticos futuros, avaliar MathJax empacotado e servido localmente (componentes/saídas/fontes completos e licença) contra MathML nativo consumido por Viewer e CLI; bloquear tráfego de rede em testes. Nenhum dado privado deve ir a serviço externo.

Viewer e componentes Vivliostyle são AGPL-3.0. Antes de distribuir, inventariar binários/arquivos e avisos, preservar LICENSE/NOTICE e versões, revisar alterações feitas e obrigações de disponibilizar código-fonte correspondente sob condições aplicáveis. Separação em processo e comunicação por URL são fatos de arquitetura, não garantia de conformidade; iframe também não. Revisão jurídica antes da comercialização/distribuição aplicável.

### Entregas propostas

| Entrega | Objetivo, módulos e dependências | Riscos e testes | Aceite e fora de escopo |
|---|---|---|---|
| 6B.0 — contrato, threat model e storage | Documentar contratos, limites e decisão de single-process; revisar `apps/web/src/server/books/access.ts`, serviço de exportação e Publication Engine. Sem dependência nova. | IDOR e tokens em URL/log; revisão dos fluxos e casos de ameaça, sem código de serviço. | Proposta aprovada pelo autor; deployment local versus compartilhado explicitado. Fora: autenticação e implementação. |
| 6B.1 — serviço e pacote temporário | Novo módulo de preview junto a `apps/web/src/server/exports/` ou `server/previews/`, reutilizando `createPublicationPackage`, `readResolvedBookDesign` e engine; rotas API dedicadas. Não criar ExportJob. | Snapshot inconsistente, pacote parcial, limite de tamanho, URL externa; testes de digest e assert de zero ExportJob. | Mesmo renderer/schema CSS e pacote-base da exportação; pacote imutável atrelado a revisão; erros tipados. Fora: autosave e UI final. |
| 6B.2 — autorização, sessão e lifecycle | Guard central, token hash, estados, revogação, TTL/clock, limites, sweep e limpeza de órfãos; mídia servida pela allowlist do pacote. | IDOR, replay, traversal/symlink, restart, concorrência e espaço em disco; testes obrigatórios desta especificação. | Expiração em toda leitura, cleanup determinístico e cabeçalhos; ausência de isolamento multiusuário alegado. Fora: storage distribuído. |
| 6B.3 — geometria, fidelidade e CI | Instrumentação Viewer e comparação com PDF 5D; matriz progressiva e teste sem saída externa; CI reproduzível. | Diferenças de engine/fontes, custo/tempo CI, flakiness; tolerâncias e artifacts versionados. | Relatório de pares efetivamente testados, critérios de tolerância aprovados, gates verdes na matriz planejada. Fora: implementação matemática e etapa 6C. |

### Testes obrigatórios para a implementação

Cobrir sessão válida; inexistente/não proprietário (mesma resposta 404); expirada, revogada e token inválido; asset ausente; traversal codificado e separadores; origem recusada e ausência de CORS indevido; concorrência/limites; pacote ausente, symlink e arquivo não regular; limpeza lazy/periódica e restart; relógio controlável para TTL; tráfego externo zero; zero ExportJob; hashes e revisão imutável; duas revisões do mesmo livro geram identidades diferentes. Não usar espera real de cinco minutos. Testes de usuário distinto ficam pendentes até existir autenticação real. Validar sempre em banco `_test`, conforme AGENTS.md.

**Limites e próximo passo:** a retomada da 6B.2 confirmou localmente os gates da 6B.1 com `pnpm check`; o CI visível até o commit `ca03f00` passou, mas não foi possível confirmar execução para o commit-base atual `1262071`. A nova sequência de dez flows da branch e o CI da entrega 6B.2 serão registrados no fechamento desta etapa. 6B não inclui autosave (6C), preview de conteúdo não salvo, colaboração, autenticação completa, matemática ou etapas 7/8/10. Nenhuma proposta arquitetural P1–P7 de `docs/decisions.md` é resolvida por este plano.

### Registro de execução 6B.1 — 11/12/2026

**Estado: IMPLEMENTADA LOCALMENTE; ENTREGA INTEGRAL PENDENTE.** Decisões P8–P10 foram aprovadas pelo autor; P1–P7 e P11–P13 permanecem pendentes. O serviço captura livro/seções/design em transação `RepeatableRead`, usa `readResolvedBookDesign` e `createPublicationPackage`, grava em diretório isolado e calcula hashes SHA-256 canônicos para revisão/design/pacote. `POST /api/books/{id}/previews` e GET de assets servem a integração básica. Sessões locais usam token bearer aleatório com hash em memória, TTL verificado por requisição e limite de três por livro. A fila ExportJob não foi alterada.

| Critério 6B.1 | Estado | Evidência/limite |
|---|---|---|
| Publication Engine e pacote compartilhados | FEITO E VERIFICADO | Teste de integração gera `index.html`, `publication.css` e fontes pelo builder real; ExportJob não muda. |
| Revisão/design identificáveis e pacote preservado | FEITO E VERIFICADO | Hashes testados; uma nova gravação gera pacote novo e o primeiro permanece igual. |
| Limite de tamanho e prazo | FEITO E VERIFICADO | Testes cobrem rejeição acima do limite e timeout cooperativo; geração síncrona de HTML não pode ser interrompida no meio do JavaScript, mas o limite de entrada/pacote e timeout de operações assíncronas são aplicados. |
| Propriedade, token, diretório e assets | FEITO E VERIFICADO | Testes cobrem livro ausente/alheio, token de 256 bits, hash, contenção de caminho, isolamento e expiração independente do sweep. Identidade continua sendo usuário local por e-mail; sem alegação de multiusuário. |
| Teste específico e `pnpm check` | FEITO E VERIFICADO | `test:preview` passou; um ciclo completo `pnpm check` passou. Em execução repetida, teste preexistente `test-export-service.ts:129` falhou intermitentemente ao observar zero `RUNNING`; não foi modificado fora do escopo. |
| Dez `pnpm test:flows` consecutivos | FEITO E VERIFICADO | Na branch, duas tentativas foram interrompidas em `test-export-service.ts:129` (execuções 7 e 9); após reiniciar a contagem, uma sequência passou 10/10. Em worktree limpa de `origin/main`, passou 10/10 sem reproduzir essa falha. Teste e fila não foram alterados. |
| CI remoto | NÃO VERIFICADO | Sem commit/push e sem execução remota disponível nesta branch. A entrega não está integralmente aceita até CI verde. |

**Arquivos da implementação:** `apps/web/src/server/previews/` (configuração, storage, sessões e serviço); rotas de criação e leitura em `apps/web/src/app/api/`; `packages/publication-engine/src/publication-package.ts` com cancelamento cooperativo/limite de pacote e versão do engine; `apps/web/scripts/test-preview-service.ts`; script de integração atualizado.

**Limites:** imagens editoriais remotas são recusadas no preview porque ainda não existe storage local de mídia; URLs externas arbitrárias nunca são buscadas. O Viewer e UI final não foram integrados. Renovação explícita, revogação, limpeza abrangente após restart e gestão completa permanecem para 6B.2. A 6B.1 não está marcada concluída enquanto sequência local exigida e CI remoto estiverem pendentes.

### Verificações adicionais de fechamento — 11/12/2026

- `pnpm --filter @bookmaker/web typecheck`, `pnpm lint`, `pnpm build` e `pnpm --filter @bookmaker/web test:preview`: cada comando passou em dez execuções consecutivas.
- `pnpm --filter @bookmaker/web test:preview:runtime`: passou com `next build` e `next start`; criação POST real, GET de HTML/CSS/WOFF2, token inválido e expiração após TTL de 60 segundos foram verificados. O TTL reduzido é configuração exclusiva do smoke test; o padrão permanece 15 minutos.
- Uma execução completa de `pnpm check` passou. `pnpm test:flows` em worktree isolada de `origin/main` passou em dez execuções consecutivas e não reproduziu a falha de `apps/web/scripts/test-export-service.ts:129`. Na branch, a primeira sequência falhou na execução 7 no mesmo teste preexistente; a sequência consecutiva foi reiniciada e seu resultado deve ser atualizado antes de marcar a etapa como concluída.
- Limite de três sessões por livro: implementado e testado. Sweep periódico de cinco minutos: implementado como limpeza oportunista; TTL é aplicado em toda leitura. Limite agregado global de armazenamento temporário: não implementado; permanece para 6B.2, junto com a recuperação completa de órfãos após restart.
- O CI remoto deve ser consultado após o push autorizado. Até CI verde e dez `pnpm test:flows` consecutivos na branch, a aceitação integral permanece pendente.

**Atualização do resultado local:** a primeira sequência da branch falhou na execução 7 e a sequência reiniciada falhou na execução 9, ambas em `test-export-service.ts:129`. Após novo reinício, `pnpm test:flows` passou em 10/10. Esta atualização substitui o estado pendente acima para o gate local; o gate de CI ainda depende do push.

### Registro de execução 6B.2 — 12/12/2026

**Estado durante a implementação:** código e testes de renovação autorizada, revogação, quota agregada e recuperação no startup foram retomados de alterações não commitadas já presentes em `feat/preview-sessions-6b2`. A branch estava no commit-base `1262071`, igual a `main` e `origin/main`; nenhum conteúdo parcial foi descartado. A worktree detached em `ca03f00` foi preservada.

**Implementação:** renovação exige propriedade atual pelo guard `requireOwnedBook`, aceita apenas sessão ativa e rotaciona o token, sem recriar nem alterar o pacote/revisão. Revogação invalida primeiro o token no registry e depois remove o diretório; repetição retorna 404. Falha de remoção não reativa acesso, e os bytes restantes continuam entrando na medição da quota. A quota `BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES` usa padrão de 1 GiB (1.073.741.824 bytes), intervalo validado de 1 MiB a 10 GiB e medição dos arquivos reais sob a raiz configurada. O registry reserva espaço sincronamente, com margem de materialização, preservando o limite de 100.000.000 bytes por pacote. Na inicialização, só diretórios reais `session-{uuid}` da raiz dedicada são removidos; symlinks e nomes externos ao padrão não são seguidos/removidos. Validade continua sendo conferida a cada leitura, independente de timer.

| Critério 6B.2 | Estado | Evidência/limite |
|---|---|---|
| Renovação autorizada, TTL e pacote imutável | FEITO E VERIFICADO | `test:preview` e runtime verificam expiração nova, rotação do token, propriedade atual, token inválido/expirado/revogado e hash/revisão preservados. |
| Revogação e inacessibilidade dos assets | FEITO E VERIFICADO | Runtime confirma 204, chamadas repetidas 404, renovação posterior 404 e asset inacessível; teste de falha de remoção confirma invalidação antes da limpeza. |
| Quota agregada e concorrência | FEITO E VERIFICADO | Config inválida, padrão 1 GiB, medição de arquivo não registrado, reserva atômica e liberação após remoção cobertos em `test:preview`. |
| Limpeza segura no startup | FEITO E VERIFICADO | Teste cobre órfão aninhado, sessão ativa, prefixo desconhecido, junction para diretório externo, repetição e raiz inválida; falhas mantêm rotas fechadas. |
| Regressão 6B.1, hashes e ExportJob | FEITO E VERIFICADO | `pnpm check` executado nesta sessão, incluindo `test:preview`, `test:preview:runtime`, unitários, build, integração e E2E, em bancos `_test`. |
| `pnpm test:flows` 10 vezes consecutivas | FEITO E VERIFICADO | Em 13/12/2026, dez ciclos completos consecutivos passaram na branch `feat/preview-sessions-6b2`, commit `7e28c9b`, com Node.js 24.24.0 e pnpm 9.15.9; cada ciclo executou typecheck, lint, unitários, build, integração e E2E. |
| CI remoto da entrega | NÃO VERIFICADO | Nenhum PR ou run de CI foi associado ao commit `7e28c9b`; o Draft PR ainda precisa ser aberto. A autenticação GitHub não estava disponível nesta sessão (`gh` ausente e conector desconectado). |

**Limites:** identidade segue sendo a conta local selecionada por e-mail, sem autenticação completa ou isolamento entre usuários reais. A aplicação continua single-process, com filesystem local e registry volátil. UI final/Viewer, fidelidade geométrica, assets remotos e etapas posteriores permanecem fora da 6B.2.

**Atualização de fechamento local (13/12/2026):** commit `7e28c9bbe2e3351de49d8d2cc96de59d4965ec22`, filho de `1262071a067d3d59f32d0cac88150c4be536d9b4`. `pnpm --filter @bookmaker/web test:preview`, `test:preview:runtime`, `pnpm check` e `git diff --check` passaram nesta sessão; todas as suítes de banco usaram `.env.test` e os bancos `_test`. Dez ciclos consecutivos de `pnpm test:flows` passaram após reinício da contagem. Uma tentativa anterior ficou ativa por mais de 40 minutos no teste de exportação, antes do sinal de PDF pronto, e foi interrompida. A reprodução isolada passou tanto nesta branch como na worktree de `main` em `ca03f00`; o serviço e o teste de exportação são idênticos à base. A causa exata do hang não foi determinada, portanto isso permanece como limitação operacional observada, não como regressão demonstrada.

**CI e estado histórico:** GitHub Actions mostra CI#17 concluído com sucesso no commit `1262071` de `main` (run público associado ao merge do PR #1). Esse resultado serve como evidência da base/fechamento 6B.1, mas não é CI da 6B.2. O workflow da entrega ainda depende de abrir o PR Draft para `7e28c9b`; até haver run associado ao commit e resultado verde, a 6B.2 permanece **implementada e verificada localmente, mas não aceita integralmente**.

**Preparação 6B.3 (sem implementação):** após integrar e fechar a 6B.2, criar `feat/preview-fidelity-6b3` a partir de `main` atualizado. Instrumentar métricas do Viewer e comparar contra PDFs reais do pipeline 5D, começando por Classic Novel/A4, Classic Novel/A5, Classic Horror/A4 e Classic Horror/A5; ampliar progressivamente conforme a matriz existente, declarando somente pares efetivamente executados. O relatório reproduzível deve registrar dimensões físicas (tolerância proposta de 0,5 mm), total/sequência de páginas, ordem e conteúdo editorial, fontes/imagens, sumário/folios, screenshots alinhados e limiar visual mensurável. Bloquear tráfego externo e publicar relatórios/artifacts de cada par no CI. Preservar os critérios atuais; alterações exigem decisão arquitetural. 6C e UI final continuam fora do escopo.

### Registro de execução 6B.3 — início

**Estado: EM IMPLEMENTAÇÃO; fidelidade Viewer/PDF NÃO VERIFICADA nesta entrega parcial.** A branch `feat/preview-fidelity-6b3` parte de `origin/main` em `59954a0b`; o proprietário confirmou que o PR #2 e o CI foram aprovados. Essa confirmação é registrada como evidência do proprietário; a consulta independente dos checks não foi feita nesta sessão. A worktree detached `ca03f00` foi preservada. Node.js `v24.24.0` e pnpm `9.15.9` estão ativos.

**Diagnóstico confirmado:** o Viewer observado na POC 6A é o Vivliostyle Viewer 2.47.0, carregando HTML/CSS do pacote editorial servido localmente no iframe; o pacote inclui fontes do template. O PDF é produzido por `createPublicationPackage` compartilhado e pelo processo externo Vivliostyle CLI 11.6.0, executado com argumentos separados no runner. `test-vivliostyle-spike.ts` renderiza PDFs reais para os 12 pares e `pdf-validation.ts` já verifica MediaBox, texto, fontes incorporadas, sumário, ordem de capítulos e fólio. A POC anterior mediu navegação, caixas DOM, fontes/imagens e requests locais para Classic Novel/A4 e Classic Horror/A5, com screenshots, mas não comparou Viewer e PDF do mesmo fixture. Não há ainda uma interface Viewer integrada ao serviço 6B; a UI final está fora da etapa.

**Matriz de evidência prévia (não representa execução nesta branch):** todos os templates declaram A4, A5, 14×21 cm e 16×23 cm. O spike 5D reportou 12/12 PDFs validados; a POC Viewer 6A observou somente os dois pares abaixo. As dez combinações restantes não têm evidência de Viewer. Imagens editoriais HTTPS não são incluídas no serviço atual; a POC usou fixture local. O teste da POC registrou requests e rejeitou qualquer host fora de `127.0.0.1:3000` e `127.0.0.1:4173`.

| Template/formato | PDF 5D (histórico) | Viewer 6A (histórico) | Comparação Viewer/PDF 6B.3 |
|---|---|---|---|
| classic-novel/A4 | validado | observado | pendente |
| classic-novel/A5 | validado | não observado | pendente |
| classic-novel/14x21cm | validado | não observado | pendente |
| classic-novel/16x23cm | validado | não observado | pendente |
| modern-novel/A4 | validado | não observado | pendente |
| modern-novel/A5 | validado | não observado | pendente |
| modern-novel/14x21cm | validado | não observado | pendente |
| modern-novel/16x23cm | validado | não observado | pendente |
| classic-horror/A4 | validado | não observado | pendente |
| classic-horror/A5 | validado | observado | pendente |
| classic-horror/14x21cm | validado | não observado | pendente |
| classic-horror/16x23cm | validado | não observado | pendente |

**Primeiro componente implementado:** `packages/publication-engine/src/fidelity.ts` define observações explícitas por renderer/template/formato e compara dimensões por página (limite 0,5 mm), quantidade, texto em ordem, fontes observadas e imagens identificadas como carregadas. `scripts/test-fidelity.ts` cobre limite físico, divergência textual, quebra de página, substituição tipográfica e identidade do par; foi incluído em `test:unit`. Esse comparador ainda não recebe a saída medida do Viewer nem agrega screenshots, posição de elementos, margens, sumário/folios ou artifacts do PDF; não é um gate end-to-end e não declara fidelidade. Próxima ação: implementar captura de métricas/artifacts em fixture local sem banco nem tráfego externo antes de ligar um par representativo ao CI.

**Atualização de verificação (13/12/2026):** `pnpm check` passou em Node.js 24.24.0 após a inclusão do teste: typecheck, lint, unitários (incluindo `test-fidelity.ts`), build, integração e E2E. Os testes de runtime e E2E usaram os bancos configurados para teste. `git diff --check` passou. Esta evidência valida o comparador isolado e a regressão do repositório; não altera as pendências de captura Viewer/PDF, comparação visual, artifacts e CI específico da 6B.3.

**Repetição exigida de `pnpm test:flows`: PENDENTE.** A primeira tentativa falhou na rodada 1 e a contagem foi reiniciada. Na segunda sequência, as rodadas 1 e 2 passaram; a rodada 3 falhou em `apps/web/scripts/test-export-service.ts:129`, asserção concorrente preexistente (`claims.filter(Boolean).length`, esperado 1, observado 0). A contagem deve ser reiniciada; o teste/fila não foram alterados porque estão fora da 6B.3. Nenhuma sequência 10/10 foi obtida.

### Atualização de execução 6B.3 — comparação real incremental

**Estado:** a captura Viewer/PDF real foi executada para `classic-novel/A4` usando um pacote editorial determinístico e imutável, sem banco. O fixture gera uma única publicação com folha de rosto, sumário, dois capítulos, títulos, parágrafos, quebra de cena, nota de rodapé e imagem PNG local; `createPublicationPackage` cria o pacote e o runner 5D gera o PDF a partir do mesmo `index.html`, CSS, fontes e imagem. SHA-256 do pacote de entrada é verificado antes/depois de ambos os renderers; o relatório também contém hashes individuais dos arquivos, revisão canônica, ID da publicação, hash do PDF, configuração e versões do engine, Viewer, Core, CLI e Chromium.

**Resultado do primeiro par:** Preview e PDF produziram cinco páginas cada. O formato físico A4 foi comparado em milímetros com tolerância de 0,5 mm; dimensões Viewer observadas: 210,079 × 297,127 mm, PDF: 210,000 × 297,000 mm. Conteúdo e ordem por página passaram após normalização estritamente tipográfica: whitespace, líderes do sumário, número ordinal gerado pela lista do TOC e prefixo numérico gerado para a nota. A normalização preserva caixa, acentos, pontuação editorial e números no texto. Lora foi observada carregada no Viewer e incorporada/referenciada no PDF; `fixture.png` foi decodificada no Viewer e confirmada por operador de pintura de imagem no PDF. O validador 5D também registrou ordem dos capítulos, entrada do sumário e fólios impressos.

| Template | Formato | Viewer | PDF 5D | Comparação | Visual |
|---|---|---|---|---|---|
| classic-novel | A4 | Capturado; 5 páginas | Capturado; 5 páginas | **PASS**; mesma identidade/hash, sumário e fólios coerentes | Capturas e diff gerados; 5/5 páginas em `antialiasing-e-rasterizacao` (diagnóstico calibrado) |
| classic-novel | A5 | Pendente | Pendente | Pendente | Pendente |
| classic-novel | 14x21cm | Pendente | Pendente | Pendente | Pendente |
| classic-novel | 16x23cm | Pendente | Pendente | Pendente | Pendente |
| modern-novel | A4 | Pendente | Pendente | Pendente | Pendente |
| modern-novel | A5 | Pendente | Pendente | Pendente | Pendente |
| modern-novel | 14x21cm | Pendente | Pendente | Pendente | Pendente |
| modern-novel | 16x23cm | Pendente | Pendente | Pendente | Pendente |
| classic-horror | A4 | Pendente | Pendente | Pendente | Pendente |
| classic-horror | A5 | Capturado; 7 páginas | Capturado; 7 páginas | **PASS**; mesma identidade/hash, epígrafe, sumário e fólios coerentes | Capturas e diff gerados; 7/7 páginas em `antialiasing-e-rasterizacao` (diagnóstico calibrado) |
| classic-horror | 14x21cm | Pendente | Pendente | Pendente | Pendente |
| classic-horror | 16x23cm | Pendente | Pendente | Pendente | Pendente |

**Captura visual e calibração baseada em evidências:** cada página do Viewer é capturada separadamente após `document.fonts.ready`, decodificação de imagens e estabilização de quadros (`requestAnimationFrame`); o PDF.js local rasteriza o PDF real nas dimensões correspondentes. `pnpm --filter @bookmaker/publication-engine test:fidelity:calibrate` executou 3× Viewer e 3× PDF sobre o mesmo pacote (`classic-novel/A4`), confirmando variância intra-renderer nula (`changedPixelRatio = 0`, `dilatedForegroundMinRecallR2 = 1` após sincronização de fontes/quadros). Na comparação Viewer × PDF em todas as 12 páginas reais (`classic-novel/A4` + `classic-horror/A5`), o ruído de antialiasing/rasterização apresentou `significantChangedRatio` (`Δ RGB > 32`) ≤ 0,0485%, `MAE` ≤ 0,1559 e `dilatedForegroundMinRecallR2` (raio 2 px, `lum < 245`) = 1,0000; perturbações controladas na página 3 mostraram separação clara para quebra de linha (`significantChangedRatio = 0,490%`, `MAE = 0,6441`, `dilatedR2 = 0,9719`) e falhas estruturais como imagem ausente, margem +2 mm, substituição de fonte e páginas trocadas (`significantChangedRatio = 7,08%–10,23%`, `MAE = 8,73–13,28`, `dilatedR2 = 0,3845–0,5962`). As faixas (`antialiasing-e-rasterizacao`, `alerta-composicao-ou-quebra`, `divergencia-estrutural`) permanecem como **diagnóstico calibrado** sem bloqueio por percentual bruto de pixels até validação em execução multiplataforma no CI. Screenshots, PDFs, `summary.json`, `summary.md` e relatórios individuais vão para `artifacts/preview-fidelity/`, ignorado pelo Git e publicado no workflow por 14 dias (inclusive em falhas).

**Isolamento:** as fixtures usam somente assets locais, o Viewer/CLI/PDF.js ficam em versões fixadas, a navegação da execução bloqueia qualquer host fora do loopback e os requests externos são assertados como lista vazia. O pipeline não consulta o banco de desenvolvimento.

**Investigação de claim:** `test-export-service.ts` isolado passou uma vez nesta branch e falhou com zero claims na worktree preservada de main (`ca03f00`), reproduzindo a intermitência também na base. A sequência concorrente era executada após observar `SUCCEEDED`, estado persistido antes do `finally` do worker limpar o gate e o pump terminar. O teste foi movido para antes da primeira exportação real, quando nenhum pump foi iniciado; a asserção de exclusividade foi mantida e falhas agora imprimem os IDs retornados, jobs em execução/fila e ocupante do gate. A semântica de produção não foi alterada.

**Continuidade 6B.3 — calibração visual, segundo par e observabilidade (13/12/2026):** `classic-horror/A5` foi adicionado ao `test:fidelity` com epígrafe, três capítulos, diálogo, citação, lista, quebra de cena, nota de rodapé, imagem com `filter: grayscale(1)`, fonte `Cormorant Garamond` e títulos em caixa alta; `compareFidelity` passou a verificar também `sumário e fólios` entre Viewer e PDF, e `normalizeFidelityText` foi generalizada para marcadores parametrizados de sumário e rodapé sem apagar números do texto editorial. Os restantes dez pares da matriz 3 × 4 continuam pendentes para rodadas incrementais futuras; não iniciar 6C nem declarar fidelidade geral da matriz completa.

**Consolidação e fechamento local da 6B.3 (14/12/2026):** árvore recebida limpa em `feat/preview-fidelity-6b3` (`0bc0446`, igual ao remoto). Auditoria técnica dos módulos de fidelidade confirmou pacote imutável compartilhado, preservação de identidade/digest, espera por `document.fonts.ready`/`decode()`/`requestAnimationFrame`, pipeline 5D real, normalização sem ocultação de texto editorial, detecção de imagem/sumário/fólios e ausência de tráfego externo. Em Node.js `v24.24.0` e `pnpm 9.15.9`, passaram `test:fidelity` (`classic-novel/A4` 5/5 páginas e `classic-horror/A5` 7/7 páginas), `test:fidelity:calibrate` (variância intra-renderer zero e separação das 5 perturbações, mantendo classificação diagnóstica), `test:publication-spike` (12/12 PDFs), `pnpm check` e `pnpm test:flows` 10/10 consecutivas em `bookmaker_test` e `bookmaker_upgrade_test`. Consulta à API pública do GitHub confirmou ausência de PR aberto e de execução de CI para `feat/preview-fidelity-6b3` (`.github/workflows/ci.yml` dispara em `pull_request` e `push` para `main`); aceitação integral permanece pendente de abertura do PR e confirmação do CI remoto.

### Etapa 3.2 — notas editoriais e notas de rodapé (14/12/2026)

**Estado:** concluída e verificada na branch `feat/editorial-notes-3-2`, baseada em `main` (`5875b389`).

**Implementação:** manuscrito e margem de notas editoriais compartilham a coluna de rolagem; `MutationObserver`/`ResizeObserver` agendam o posicionamento relativo às âncoras após alterações de conteúdo e layout. A rolagem nativa mantém os elementos alinhados sem estado React por evento, e notas próximas usam alturas medidas para evitar sobreposição. Notas de rodapé mantêm nó/atributo JSON e oferecem consulta contextual acessível por NodeView.

**Verificação:** Node.js `v24.24.0`; `pnpm test:flows` executou `pnpm check` uma vez e passou (typecheck, lint, unitários, build, integração e E2E). O E2E cobriu criação/edição/remoção, associação e posicionamento desktop/móvel, preservação de notas fora da janela, separação após reflow, persistência/reabertura de nota de rodapé, autosave e snapshots em banco de teste. `git diff --check` passou. TD-01 foi encerrada com essas evidências; P16 permanece pendente e notas de fim não foram implementadas.
