# Bookmaker — roteiro de desenvolvimento

As regras permanentes estão em [AGENTS.md](AGENTS.md), as decisões de arquitetura em [docs/decisions.md](docs/decisions.md) e o escopo em [SPEC.md](SPEC.md).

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
