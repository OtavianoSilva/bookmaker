# Bookmaker — roadmap de produto e engenharia

Este arquivo ordena entregas, dependências e critérios. Requisitos estão em [SPEC.md](SPEC.md), decisões em [docs/decisions.md](docs/decisions.md) e dívidas em [docs/backlog.md](docs/backlog.md). O plano anterior foi preservado em [docs/history/ROADMAP-PLANEJAMENTO-2026-12-28.md](docs/history/ROADMAP-PLANEJAMENTO-2026-12-28.md), e o registro de implementação em [docs/history/ROADMAP-IMPLEMENTACAO-ATE-2026-12-28.md](docs/history/ROADMAP-IMPLEMENTACAO-ATE-2026-12-28.md).

## Escopo do MVP (decidido em 29/12/2026)

Sistema online, focado em ficção, com o fluxo **Importar ou colar → Revisar → Escolher template → Personalizar → Visualizar paginado → Exportar PDF**. Sem login, o livro fica no navegador; com GitHub, no repositório escolhido. Inclui importação de templates em CSS e loja gratuita de templates.

## Estado atual

Na referência `35d5329` existem biblioteca, editor, três templates fixos, ajustes de design, prévia local e exportação PDF. Nenhuma das fases abaixo foi implementada.

## Equipe

- **A — Otaviano Silva:** interface, importação, revisão, armazenamento, autenticação e banco (Prisma e migrations).
- **B — Lucas Nogueira:** formato do livro, templates e Publication Engine.

Cada tarefa usa branch própria e Pull Request com revisão do outro.

## Sequência

```mermaid
flowchart TD
  F0[0. Contratos] --> F1[1. Documento HTML]
  F0 --> F5[5. Armazenamento no navegador]
  F1 --> F2[2. Templates CSS]
  F1 --> F3[3. Importar e colar]
  F2 --> F4[4. Editor]
  F3 --> F4
  F1 --> F5
  F5 --> F6[6. GitHub]
  F2 --> F7[7. Loja de templates]
  F6 --> F7
  F4 --> F8[8. Preparação online]
  F7 --> F8
  F8 --> F9[9. Lançamento]
```

## Fase 0 — Contratos

| ID | Entrega | Dono | Aceite |
|---|---|---|---|
| ARCH-001 | Formato do livro: HTML por allowlist, `data-object`, identificadores, versão e exemplos | B, revisão A | Exemplos válidos e inválidos versionados |
| TMPL-010 | Formato do template: CSS, catálogo de objetos, fontes e versão | B, revisão A | Um template atual reescrito no formato como exemplo |
| STORE-001 | Contrato de armazenamento comum a navegador e GitHub, com versão e conflito | A, revisão B | Casos de falha e conflito descritos |
| LEGAL-001 | Inventário de licenças (o arquivo `LICENSE` já existe) | A | Inventário reproduzível a partir do lockfile |

ARCH-001 e TMPL-010 vêm antes de qualquer código das fases 1 a 3.

## Fase 1 — Documento HTML (B)

- `DOC-010`: converter JSON do Tiptap e `SectionType` para o novo formato, em livros e snapshots.
- `DOC-011`: adaptar editor, validação, snapshots e Publication Engine.
- `DOC-012`: remover os tipos fixos somente depois da conversão verificada.

**Aceite:** livros antigos abrem e restauram sem perda de texto, ordem ou identificadores; converter duas vezes não altera o resultado.

## Fase 2 — Templates em CSS (B)

- `TMPL-011`: descobrir templates sem lista fixa de IDs e converter os três atuais.
- `TMPL-012`: objetos definidos pelo catálogo; objeto não definido usa o estilo de parágrafo padrão, preservando conteúdo e marcação.
- `TMPL-013`: validar CSS e pacote, bloqueando `@import`, endereços externos e caminhos fora do pacote.
- `TMPL-014`: hifenização em português, com teste prévio no renderizador.
- `TMPL-015`: sumário conforme o template.
- `TMPL-016`: teste técnico de páginas mestras (`@page`) antes de liberar o recurso.

**Aceite:** um template novo entra sem alterar o motor; ajustes do usuário continuam prevalecendo sobre o CSS.

## Fase 3 — Importar e colar (A, revisão B)

- `IMPORT-010`: colar texto.
- `IMPORT-011`: DOCX; depois TXT e Markdown.
- `IMPORT-012`: tela de revisão antes de salvar.
- `MEDIA-010`: upload de imagens e aviso abaixo de 300 pontos por polegada no tamanho impresso.

**Aceite:** nada é salvo sem revisão; conteúdo não reconhecido é mostrado; arquivos inválidos ou grandes são recusados.

## Fase 4 — Editor (A e B)

- `EDITOR-010`: criar e editar notas na coluna lateral.
- `EDITOR-011`: alinhamento local por parágrafo.
- `EDITOR-012`: notas de fim de capítulo ou de livro, com padrão do template e escolha do livro.
- `EDITOR-013`: inserir os objetos disponíveis no template.

## Fase 5 — Armazenamento no navegador (A)

- `STORE-010`: livros e imagens em IndexedDB, com versões.
- `STORE-011`: baixar e reabrir uma cópia do livro.
- `STORE-012`: trazer para o navegador os livros que hoje estão no PostgreSQL.
- `STORE-013`: retenção de versões (D24).

## Fase 6 — GitHub (A)

- `GITHUB-010`: protótipo e login por GitHub App.
- `GITHUB-011`: um repositório escolhido pelo usuário, uma pasta por livro.
- `GITHUB-012`: cópia após login, logout, falha de sincronização e conflito (D22).

## Fase 7 — Loja de templates (A e B)

- `SHOP-010`: publicar, encontrar e instalar templates gratuitamente, sob AGPL-3.0.
- `SHOP-011`: avaliação antes de publicar (`TMPL-013`) e teste de que o template gera PDF.
- `SHOP-012`: retirada de um template publicado.

## Fase 8 — Preparação online

- Autorização e isolamento entre contas e visitantes; CSRF, cookies seguros e TLS.
- Limites de upload, PDF, prévia e publicação de templates.
- PDF e prévia no servidor, em instância única, com exclusão de temporários.
- Backup e restauração testados, logs sem texto de manuscrito e alertas.
- Gate de fidelidade: tamanho, número de páginas e texto por página.
- Link para o código-fonte na interface, conforme a seção 13 da AGPL-3.0.

## Fase 9 — Lançamento

Exige as fases 0 a 8, teste completo como visitante e com duas contas, e aprovação do autor.

## Depois do MVP

Matemática, ODT, matriz de compatibilidade, múltiplas instâncias e, conforme o teste técnico, páginas mestras.

## A especificar

- Publicar na loja exige login? Proposta: sim; navegar e instalar não exigem.
- Templates importados podem trazer fontes próprias? Proposta: no início, somente as fontes empacotadas.
- Limites de tamanho e prazos de exclusão.

## Definition of Done

1. Critério de aceite observável e ligado a um ID.
2. Testes em banco terminado em `_test`; `pnpm check` uma vez por PR; dez ciclos de `test:flows` nas áreas sensíveis do [AGENTS.md](AGENTS.md).
3. Documentação atualizada, sem declarar o planejado como implementado.
4. Revisão cruzada, CI consultado e `git diff --check` limpo.
