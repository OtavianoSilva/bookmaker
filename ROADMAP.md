# Bookmaker — plano vigente

Este arquivo contém a única ordem de trabalho vigente. O conteúdo integral do roteiro anterior, inclusive registros e etapas adiadas, foi preservado sem edição em [docs/history/ROADMAP-HISTORICO.md](docs/history/ROADMAP-HISTORICO.md). Decisões e propostas estão em [docs/decisions.md](docs/decisions.md); dívida técnica está em [docs/backlog.md](docs/backlog.md).

## Próximo passo

**P0-1 — Etapa 3.2: corrigir notas editoriais ancoradas ao texto e exibir notas de rodapé na margem.** Notas de fim não entram nesta entrega até a decisão do autor estar registrada em `docs/decisions.md`.

## Estado por etapa

| Etapa | Estado | Histórico |
|---|---|---|
| 1–3 | Concluídas; Etapa 3 mantém ressalvas registradas | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 3.1 | Concluída e verificada | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 3.2 | Pendente; próximo passo | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 4 | Concluída e verificada | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 5 | Concluída; publicação real validada | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 6A | POC concluída; não é a UI do produto | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 6B.1–6B.3 | Integradas na `main`; comparação Viewer/PDF cobre 2 de 12 pares | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 6C | Implementação em branch separada; não integrada à base `main` desta revisão | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 7 | Pendente; começar por 7B, com 7A apenas se necessário | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 8 | Adiada conforme gatilho abaixo | [Histórico](docs/history/ROADMAP-HISTORICO.md) |
| 9–10 | Adiadas conforme gatilho abaixo | [Histórico](docs/history/ROADMAP-HISTORICO.md) |

## Fila priorizada

1. **P0-1 — Etapa 3.2:** notas da margem ancoradas ao texto e notas de rodapé junto ao marcador. Notas de fim aguardam decisão explícita.
2. **P0-2 — Etapa 6C:** integrar o Viewer na página do projeto, aba “Prévia”, com tratamento de erros e tempo/expiração. Executar os dez pares restantes de fidelidade em paralelo apenas como informação diagnóstica, sem bloquear a interface.
3. **P0-3 — Etapa 7B:** diagramação começando por capitular, cabeçalho e numeração de páginas; fazer 7A somente no que 7B exigir.
4. **P1 — Bugs relatados pelo autor:** lista não fornecida; permanece pendente de registro.
5. **P1 — TD-04:** determinar a causa raiz da instabilidade da fila de exportação; ver [backlog](docs/backlog.md#td-04-fila-de-exportação).

## Backlog adiado

Etapas 8A–8E, importação (Etapa 9) e templates do usuário (Etapa 10) ficam adiados até haver **demanda real por livros técnicos/acadêmicos e aprovação explícita das propostas P1–P7**. P1–P7 continuam pendentes; não são aprovação implícita. Outros candidatos futuros permanecem no histórico, sem prioridade comprometida.

## Critério de avanço

Seguir somente a fila acima, sem uma ordem paralela. Iniciar cada item quando seus pré-requisitos e decisões estiverem registrados; aceitar apenas com os critérios específicos da etapa e evidências verificáveis. Não declarar CI verde sem consultar a execução correspondente. Aplicar o ritual de verificação de `AGENTS.md`; nenhuma mudança de escopo aprova decisões pendentes automaticamente.

## Mapeamento da numeração

| Numeração antiga | Numeração vigente | Correspondência |
|---|---|---|
| 6 — Preview e refinamento | 6 — Preview paginado | 6A POC, 6B serviço/fidelidade e 6C interface são subetapas distintas. |
| 7 — Diagramação por capítulo | 7 — Diagramação e experiência do projeto | 7B começa antes; 7A só se 7B exigir; 7C fica posterior. |
| 8 — Importação de conteúdo | 9 — Importação orientada pelo perfil | Adiada; depende das etapas 8A/8B e do gatilho de demanda/aprovação. |
| 9 — Templates do usuário | 10 — Templates personalizados e distribuição | Adiada; depende de contratos estáveis e do mesmo gatilho. |
| Sem equivalente | 8 — Perfis de publicação e objetos semânticos | Nova etapa inserida antes da importação; 8A–8E estão adiadas. |
