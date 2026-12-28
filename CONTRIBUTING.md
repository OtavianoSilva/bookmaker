# Contribuindo com o Bookmaker

Este guia descreve como preparar alterações humanas e assistidas por agentes. A visão do produto e os requisitos vivem em [SPEC.md](SPEC.md); as entregas em [ROADMAP.md](ROADMAP.md); decisões e ADRs em [docs/decisions.md](docs/decisions.md). Código existente e testes prevalecem sobre descrições históricas até uma correção documental revisada.

## Ambiente

- Node.js 24.x, conforme `.node-version` e `engines`.
- pnpm 9.15.9, conforme `package.json` e lockfile.
- PostgreSQL somente para o ambiente local e bancos de teste separados.
- Siga o setup do [README](README.md). Para testes, configure exclusivamente bancos cujo nome termine em `_test`; nunca execute comandos de teste com `DATABASE_URL` de desenvolvimento.

## Branches e worktrees

- Não trabalhe diretamente na `main`. Abra uma branch curta por tarefa e associe-a a um Pull Request.
- Cada programador e cada agente usa worktree e branch próprios. Não compartilhe uma worktree entre agentes com escrita concorrente.
- Antes de editar, confirme branch e `git status`. Preserve arquivos não relacionados e alterações recebidas.
- Atualize a branch de tarefa a partir da `main` atualizada sem reset destrutivo. Não use `push --force`.
- Faça commits pequenos, com mensagens em inglês, por entrega revisável.

Exemplo de criação e remoção de worktree (substitua os nomes por valores acordados; não reutilize uma pasta já existente):

```powershell
git worktree add ..\bookmaker-import -b feat/import-book origin/main
git -C ..\bookmaker-import status --short --branch
```

Depois que a branch tiver sido integrada e não houver trabalho local nela:

```powershell
git worktree remove ..\bookmaker-import
git branch -d feat/import-book
```

## Contratos e mudanças compartilhadas

Antes de alterar schema do documento, packages compartilhados, registry, Prisma, migrations, Publication Engine, storage contract, autenticação ou preview, verifique a tarefa correspondente no ROADMAP e coordene o responsável único indicado ali. Uma mudança de contrato compartilhado precisa de revisão do responsável e de um PR que descreva consumidores, compatibilidade, migração/rollback e testes.

Não altere uma migration já integrada. Não crie migrations concorrentes para o mesmo modelo. Se houver mudança relacional, combine a ordem com o responsável por Prisma e mantenha cada base de teste isolada.

## Testes e Pull Requests

- Siga todas as regras de `AGENTS.md`, em especial banco `_test`, testes E2E com `data-testid`, reconstrução antes de E2E, `pnpm check` uma vez por PR e o gate de dez ciclos para mudanças sensíveis.
- Não declare que um teste passou sem executá-lo na branch revisada. Diferencie teste existente, execução local e resultado do CI remoto.
- O PR deve declarar objetivo/ID da tarefa, módulos/contratos afetados, dependências, fora de escopo, evidência, riscos e decisões ainda pendentes.
- Peça revisão cruzada de outro programador para contratos compartilhados e segurança. Não faça merge sem revisão e CI obrigatório verde.
- Antes do commit, rode `git diff --check`. Antes de push, confirme árvore limpa e `pnpm check` verde, conforme `AGENTS.md`.

## Isolamento local

Use um PostgreSQL/test database por worktree quando houver execuções paralelas. `DATABASE_URL` e `BOOKMAKER_UPGRADE_TEST_DATABASE_URL` devem apontar somente a bancos terminados em `_test`. Nunca compartilhe um banco de teste mutável entre duas suítes simultâneas. Não use `migrate`, `seed` ou `audit:documents` no banco de desenvolvimento.

O fluxo acima organiza o desenvolvimento atual. O modo de armazenamento de produto para visitante e conta GitHub ainda depende dos ADRs pendentes; não trate o setup local do README como decisão desse produto.
