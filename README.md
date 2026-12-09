# Bookmaker

Plataforma local para escrever, organizar e diagramar livros. O projeto é um monólito modular: Next.js atende a aplicação, Prisma persiste os dados em PostgreSQL e o Publication Engine será integrado nas etapas seguintes.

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

A aplicação ficará disponível em `http://localhost:3000`. Para encerrar o banco local: `docker compose down`. Os dados ficam no volume `bookmaker-postgres`.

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

`pnpm test:flows` cria servidores de produção temporários e executa os fluxos HTTP e Playwright contra bancos PostgreSQL isolados. Defina `DATABASE_URL` para um banco cujo nome termine em `_test`; a suíte recusa iniciar com o banco de desenvolvimento. Ela também cria/usa `bookmaker_upgrade_test` para aplicar a migration E2 sobre um snapshot legado e confirmar que a API o lista e restaura. O Edge instalado é usado por padrão. Se ele não estiver disponível, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE` para o caminho de um Chromium instalado.

`pnpm audit:documents` lê `BookSection` e `ManuscriptSnapshot` e imprime somente identificadores, livro, seção, tipo de problema e caminho estrutural do nó; nunca imprime o texto do manuscrito nem altera dados. A validação estrita é aplicada às gravações. Leituras e restaurações aceitam documentos antigos e normalizam nós desconhecidos preservando seu texto. `pnpm --filter @bookmaker/web test:flows` inclui casos de schema e auditoria que exigem um `DATABASE_URL` terminado em `_test`.

### Histórico e recuperação do manuscrito

- `AUTO` guarda o estado anterior à primeira edição e, depois, no máximo um snapshot por livro a cada 10 minutos. `BOOKMAKER_AUTO_SNAPSHOT_RETENTION` define quantos `AUTO` manter; o padrão é 50 por livro.
- O limite automático remove somente os `AUTO` excedentes. `MANUAL`, `PRE_DELETE`, `PRE_RESTORE` e `CONFLICT` são protegidos da limpeza automática.
- O editor permite criar pontos manuais nomeados; exclusões e restaurações preservam o estado anterior na mesma transação. Restaurações aceitam snapshots antigos, recuperam seções excluídas e preservam capítulos criados depois.
- A lista do histórico não inclui conteúdo e oferece filtro por tipo e paginação. Snapshots continuam armazenando o manuscrito completo para manter simples e compatível a recuperação de estrutura e conteúdo. A migration adiciona `kind` com padrão `AUTO` e `label` opcional; snapshots existentes não são removidos e recebem o tipo padrão.

O `pnpm-lock.yaml` fixa a árvore de dependências; após alterar dependências, execute `pnpm install` e versione o lock atualizado.

## Estado do produto

A fundação, o gerenciamento de livros e o editor Tiptap estão concluídos, incluindo E2 do histórico e E3 da validação estrutural. Templates, formatos e publicação ainda não foram iniciados; acompanhe as etapas seguintes no [ROADMAP](ROADMAP.md).
