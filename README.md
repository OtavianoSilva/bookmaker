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
```

`pnpm test:flows` cria um servidor de produção temporário e executa os fluxos HTTP de livros e estrutura editorial contra o PostgreSQL local. O teste usa um livro temporário e o remove ao final.

O `pnpm-lock.yaml` fixa a árvore de dependências; após alterar dependências, execute `pnpm install` e versione o lock atualizado.

## Estado do produto

A fundação técnica está concluída. A etapa de gerenciamento de livros está em andamento: biblioteca e operações persistentes de livros e elementos editoriais já estão disponíveis; a validação completa dos fluxos principais ainda está pendente. Editor Tiptap, templates e exportação real com Vivliostyle serão implementados nas próximas etapas do [ROADMAP](ROADMAP.md).
