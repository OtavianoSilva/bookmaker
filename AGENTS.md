# AGENTS.md — Bookmaker

Projeto: plataforma local para escrever e diagramar livros (monorepo pnpm; Next.js, Prisma 7, PostgreSQL, Zod em packages/book-schema, Tiptap; templates/ com manifestos). Plano em ROADMAP.md; decisões em docs/decisions.md; escopo em SPEC.md. Idioma de código, docs e relatórios: português (mensagens de commit em inglês).

## Regras permanentes
- Node 24.x (.node-version). Se só houver outra versão, declare isso no relatório.
- NUNCA execute migrate, seed, audit:documents ou qualquer escrita contra o banco de desenvolvimento. Testes só em bancos terminados em _test.
- Arquivos em UTF-8; sem texto corrompido (mojibake). Sem caminhos absolutos locais em docs.
- Entrada de usuário é dado não confiável: valide com Zod/allowlist; nunca interpole valores crus em HTML, CSS, shell ou caminhos de arquivo; processos externos com execFile e argumentos separados.
- Sem refatorações fora do escopo da etapa; registre o que encontrar em "Limites e próximos passos".
- Sem pacotes vazios nem código especulativo para etapas futuras.
- Vivliostyle CLI (AGPL-3.0): somente como processo externo, versão fixada, nunca importado no bundle.

## Verificação e honestidade
- Nunca declare "verificado" sem ter executado a verificação na sessão. Use: FEITO E VERIFICADO / FEITO MAS NÃO VERIFICADO / NÃO FEITO.
- Execute `pnpm check` uma vez por PR; inclui typecheck, lint, unitários, build, integração e E2E.
- Execute `pnpm test:flows` em 10 ciclos consecutivos somente para mudanças sensíveis: fila/estados de exportação, persistência/migrations, autosave/snapshots e segurança/sessões do preview. Nas demais mudanças, uma execução limpa basta. Se ocorrer uma falha intermitente conhecida, registre-a em `docs/backlog.md` como dívida técnica e reporte o resultado; não reinicie o contador indefinidamente nem enfraqueça asserções.
- O job noturno de dez ciclos está proposto em `docs/backlog.md`; não está configurado no CI.
- Testes E2E usam data-testid; reconstruir o app antes de rodar.
- Não consegue consultar o CI? Diga isso e peça ao autor para conferir a aba Actions; nunca afirme que passou.

## Git
- Commits pequenos por fase; sem --force; push só com árvore limpa e pnpm check verde; git diff --check antes do commit.
- Marque no ROADMAP somente o que foi verificado e registre data e resultado.

## Relatório final (formato fixo)
1. Resultado (2–3 linhas) + tabela: Item | Estado | Evidência.
2. Auditoria do repositório (estado inicial; comparação com o remoto).
3. Comandos e resultados (versão do Node, execuções, falhas e como foram tratadas).
4. Limites e próximos passos (inclua o que não foi testado).
5. Parecer para iniciar a próxima etapa: SIM / COM RESSALVAS / NÃO, com condições.
