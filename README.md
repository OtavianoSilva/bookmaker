# Bookmaker

Bookmaker é um diagramador de livros para pessoas sem experiência em editoração eletrônica. A proposta de fluxo é **Importar → Revisar → Escolher template → Personalizar → Visualizar paginado → Exportar**. A opção C de MVP — núcleo de diagramação, GitHub para contas autenticadas e disponibilização online com modo local para visitantes — continua pendente de aprovação explícita do autor. Os detalhes e alternativas estão em [SPEC.md](SPEC.md), [docs/architecture/storage.md](docs/architecture/storage.md) e [ROADMAP.md](ROADMAP.md).

O código atual é uma aplicação Next.js local com PostgreSQL, templates empacotados, editor Tiptap, Publication Engine, Viewer e exportação PDF via Vivliostyle. Importação, autenticação GitHub e os dois modos de storage de produto ainda não estão implementados. O planejamento descreve entregas futuras; não as trate como funcionalidades existentes.

## Requisitos

- Node.js 24 LTS (versão 24.x; Prisma ORM 7 requer Node.js 24.0.0 ou superior).
- pnpm 9.15.9, habilitado pelo Corepack ou instalado globalmente.
- Docker Desktop com Compose, ou PostgreSQL 15+ instalado localmente.

## Preparação

```powershell
corepack enable
corepack prepare pnpm@9.15.9 --activate
pnpm install
Copy-Item .env.example .env
docker compose up -d postgres
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

A aplicação ficará disponível em `http://127.0.0.1:3000`. `next dev`, `next start` e o PostgreSQL do Compose escutam somente em loopback por padrão. Para encerrar o banco local: `docker compose down`. Os dados ficam no volume `bookmaker-postgres`.

O setup acima é somente para desenvolvimento local e usa loopback. Não exponha Next.js ou PostgreSQL numa rede pública: autenticação, isolamento multiusuário, controles contra CSRF/abuso, operação distribuída e política de dados ainda são trabalho planejado.

## Banco de dados e Prisma

O schema está em `apps/web/prisma/schema.prisma`; migrations são versionadas ao lado. A URL de conexão é lida de `DATABASE_URL` em `prisma.config.ts`; o Prisma Client 7 é gerado em `apps/web/src/generated/prisma` e usa o adapter PostgreSQL `@prisma/adapter-pg`. A seed pode ser executada novamente sem duplicar o usuário, o livro nem os três capítulos de demonstração.

Comandos disponíveis:

```powershell
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm build
pnpm test:flows
pnpm audit:documents
```

Os testes integrados usam `apps/web/.env.test` (crie-o copiando `apps/web/.env.test.example`) ou a variável `DATABASE_URL` do processo, que tem prioridade. Nunca leem o `.env` de desenvolvimento para escolher o banco de teste. Ambos os bancos configurados precisam terminar em `_test`; a suíte recusa nomes diferentes. Crie e prepare os bancos assim:

```powershell
docker compose exec -T postgres psql -U bookmaker -d postgres -c "CREATE DATABASE bookmaker_test"
docker compose exec -T postgres psql -U bookmaker -d postgres -c "CREATE DATABASE bookmaker_upgrade_test"
Copy-Item apps/web/.env.test.example apps/web/.env.test
```

`pnpm test:flows` cria/usa `bookmaker_upgrade_test` para aplicar a migration E2 sobre um snapshot legado e confirmar que a API o lista e restaura. Aplique as migrations de desenvolvimento ou de teste explicitamente com `DATABASE_URL` apontando ao banco desejado; para o banco de teste:

```powershell
$env:DATABASE_URL = "postgresql://bookmaker:bookmaker@127.0.0.1:5432/bookmaker_test?schema=public"
pnpm --filter @bookmaker/web prisma migrate deploy
Remove-Item Env:DATABASE_URL
```

O comando não usa nem modifica o banco de desenvolvimento. O Edge instalado é usado por padrão. Se ele não estiver disponível, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE` para o caminho de um Chromium instalado.

Em uma máquina limpa, depois de criar `bookmaker_test` e `bookmaker_upgrade_test`, prepare o banco de fluxo e seus dados de demonstração. Estes comandos apontam explicitamente para o banco de teste:

```powershell
$env:DATABASE_URL = "postgresql://bookmaker:bookmaker@127.0.0.1:5432/bookmaker_test?schema=public"
pnpm --filter @bookmaker/web prisma migrate deploy
pnpm db:seed
Remove-Item Env:DATABASE_URL
```

Instale o Chromium do Playwright quando o Edge não estiver instalado: `pnpm --filter @bookmaker/web playwright:install`. `pnpm test:unit` executa schema, política de snapshots, normalizador, erros Prisma e verificações de arquitetura/configuração sem banco. `pnpm test:integration` valida migration e recuperação via HTTP em banco `_test`; `pnpm test:e2e` roda os fluxos de navegador e API em `bookmaker_test`. `pnpm check` executa typecheck, lint, testes unitários, build, integração e E2E nessa ordem. `pnpm test:flows` permanece como atalho para `check`. Antes de `pnpm dev`, o `predev` consulta `prisma migrate status` e interrompe com instrução se houver migrations pendentes.

O workflow do GitHub Actions executa o mesmo `pnpm check` em Node.js 24, com PostgreSQL, migrations e Chromium. O projeto usa `.node-version` e `engines` para selecionar Node.js 24. O CI concluiu com sucesso nos commits `8d1776e` e `8cd7b5e`; consulte a aba **Actions** para os registros das execuções.

`pnpm audit:documents` lê `BookSection` e `ManuscriptSnapshot` e imprime somente identificadores, livro, seção, tipo de problema e caminho estrutural do nó; nunca imprime o texto do manuscrito nem altera dados. A validação estrita é aplicada às gravações. Leituras e restaurações aceitam documentos antigos e normalizam nós desconhecidos preservando seu texto. `pnpm --filter @bookmaker/web test:flows` inclui casos de schema e auditoria que exigem um `DATABASE_URL` terminado em `_test`.

### Histórico e recuperação do manuscrito

- `AUTO` guarda o estado anterior à primeira edição e, depois, no máximo um snapshot por livro a cada 10 minutos. `BOOKMAKER_AUTO_SNAPSHOT_RETENTION` define quantos `AUTO` manter; o padrão é 50 por livro.
- O limite automático remove somente os `AUTO` excedentes. `MANUAL`, `PRE_DELETE`, `PRE_RESTORE` e `CONFLICT` são protegidos da limpeza automática.
- O editor permite criar pontos manuais nomeados; exclusões e restaurações preservam o estado anterior na mesma transação. Restaurações aceitam snapshots antigos, recuperam seções excluídas e preservam capítulos criados depois.
- A lista do histórico não inclui conteúdo e oferece filtro por tipo e paginação. Snapshots continuam armazenando o manuscrito completo para manter simples e compatível a recuperação de estrutura e conteúdo. A migration adiciona `kind` com padrão `AUTO` e `label` opcional; snapshots existentes não são removidos e recebem o tipo padrão.
- Snapshots `MANUAL`, `PRE_DELETE`, `PRE_RESTORE` e `CONFLICT` são protegidos e não têm retenção automática; cada snapshot copia o livro inteiro. Eles podem crescer sem limite. Ainda não há busca por texto nem comparação entre versões.

### Templates, formatos e prévia

Os manifestos e CSS editoriais ficam em `templates/`; o schema Zod de `packages/book-schema` valida IDs, tipografia, formatos compatíveis e margens. Para adicionar um template, crie uma pasta com ID permitido no schema, `template.json` e `theme.css`, cobrindo os elementos do editor; o catálogo falha claramente se o manifesto não corresponder ao ID da pasta ou se o CSS estiver vazio. As dimensões A4, A5, 14 × 21 cm e 16 × 23 cm têm uma única tabela de referência, usada para validar configurações e gerar CSS de impressão. O seletor da página do projeto persiste template e formato no design do livro; livros legados sem registro recebem o padrão clássico/A5 ao ler e criam o registro ao salvar. Não foi necessária migration.

Os três templates atuais empacotam fontes WOFF2 OFL 1.1 em `templates/fonts/`; `templates/fonts/LICENSES.md` registra famílias e licenças. Hoje, adicionar um quarto template exige alterar `BOOK_TEMPLATE_IDS` e o catálogo: essa lista fechada é uma lacuna conhecida, não a arquitetura futura desejada. O ROADMAP planeja registro validado de pacotes declarativos sem código executável e sem alterar o motor central. Criar/compartilhar templates diretamente como usuário é uma decisão separada e ainda pendente.

O runner Vivliostyle aceita `BOOKMAKER_BROWSER_PATH` para selecionar o executável Chromium/Chrome instalado. Sem essa variável, o Vivliostyle usa o navegador disponível em seu ambiente/cache. A CLI é invocada como processo externo com versão fixada em 11.6.0. `pnpm test:publication-spike` gera 12 PDFs reais e valida páginas, MediaBox, fontes incorporadas, texto, ordem dos capítulos e páginas do sumário; não requer ferramentas externas de PDF. O E2E em `pnpm check` também analisa o PDF baixado pela interface. Consulte [docs/publication.md](docs/publication.md) para os detalhes.

A prévia usa a mesma raiz e HTML de seção do compilador, mas não pagina o manuscrito. Ela mostra notas de rodapé junto ao texto como alternativa legível; na publicação paginada, elas ficam no pé da página. A prévia não promete quebras finais nem simula cabeçalhos ou rodapés do Vivliostyle.

O `pnpm-lock.yaml` fixa a árvore de dependências; após alterar dependências, execute `pnpm install` e versione o lock atualizado.

`pnpm audit` verifica avisos conhecidos nas dependências. Zod está atualizado para 4.6.7. Prisma ORM 7.10.1 ainda depende de `effect` 3.20.0, então o workspace fixa a versão compatível corrigida 3.22.1 via `pnpm.overrides`; o audit atual não aponta vulnerabilidades. `apps/web/next-env.d.ts` é gerado pelo Next.js e foi removido do Git e ignorado para evitar alterações automáticas no controle de versão.

## Estado do produto

Na referência `main` auditada (`c3be955`, 28/12/2026), biblioteca/editor, três templates, personalização tipográfica e de margens, Viewer local e fila/exportação PDF estão no código. PRs #15–#18 estão integrados; testes correspondentes existem, mas esta lista de funcionalidades não afirma que foram executados nesta sessão. Não há importador, autenticação GitHub ou storage local/GitHub do produto. A cobertura real de fidelidade Viewer/PDF inclui dois pares de doze. Snapshots protegidos não têm limite automático. Consulte o [estado planejado e critérios](ROADMAP.md), [requisitos](SPEC.md) e [histórico preservado](docs/history/ROADMAP-HISTORICO.md).

## Acesso local e segurança antes de uso público

O modelo atual usa um usuário local sintético, identificado por `BOOKMAKER_LOCAL_USER_EMAIL` (padrão `autora@bookmaker.local`), sem autenticar pessoas. A aplicação não está pronta para internet. Se a opção C de MVP for aprovada, será necessário decidir e implementar autenticação/autorização, modo local para visitantes, proteção CSRF/sessões, quotas, storage e export distribuíveis, backup/restore, observabilidade, TLS e política de retenção. Veja os requisitos e propostas `STORAGE-*`, `GITHUB-*`, `ONLINE-*` e `SECURITY-*` em [SPEC.md](SPEC.md); não use esta instância local como serviço público.
