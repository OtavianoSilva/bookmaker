# Backlog de dívida técnica

Registro de problemas confirmados para priorização futura. Os critérios abaixo descrevem aceitação; não autorizam correções nesta tarefa.

## TD-01 — Notas editoriais ancoradas

- **Estado:** FEITO E VERIFICADO — resolvida na Etapa 3.2 em 2026-12-14.
- **Descrição:** o painel de notas mede âncoras com `getBoundingClientRect()` e o painel com coordenadas de viewport, recalcula posições em cada `scroll` e chama `setNotePositions`. Notas fora da janela visível são descartadas; a colisão usa `Math.max(targetTop, nextTop + 120)`.
- **Evidência original:** `apps/web/src/app/books/[id]/ManuscriptEditor.tsx`.
- **Risco:** notas podem se afastar das âncoras, desaparecer durante a rolagem e causar renderizações React a cada evento.
- **Critério de aceite:** renderizar as notas dentro da coluna que rola, posicionadas em relação à âncora; preservar todas as notas, ordem do texto e separação necessária sem atualizar estado React a cada `scroll`. Cobrir rolagem desktop e móvel.
- **Resolução/evidência:** manuscrito e margem compartilham a coluna de rolagem; observers recalculam em mudanças de conteúdo/layout, e o listener móvel altera apenas uma variável CSS. `apps/web/scripts/test-book-flows.ts` cobre duas notas próximas, rolagem desktop/móvel, preservação fora da janela e reflow; `pnpm test:flows` passou.
- **Prioridade:** P0; resolvida na Etapa 3.2.

## TD-02 — Imagens indisponíveis na prévia

- **Descrição:** `assertNoRemoteImages` rejeita qualquer nó `image`, inclusive imagem local. O preview não tem fluxo de upload/armazenamento de mídia identificado. O MIME assume `font/woff2` para todo arquivo que não termine em `.html` ou `.css`. O modelo `Asset` existe, mas não representa por si só um fluxo de ingestão.
- **Evidência:** `apps/web/src/server/previews/preview-service.ts:211,282-290`; `apps/web/prisma/schema.prisma:87-107`; estado do editor por URL em `README.md:87-97`.
- **Risco:** livros com imagens não podem ser pré-visualizados e um recurso não suportado pode receber MIME incorreto.
- **Divergência confirmada:** o editor aceita imagens HTTPS e a exportação as processa, mas a prévia as recusa. Nenhuma solução está aprovada ou implementada; retomar somente após decisão explícita do autor.
- **Opções e riscos para decisão:**
  1. Buscar/proxy no servidor durante a criação do pacote: pode oferecer limites e comportamento controlados, mas cria risco de SSRF por URLs, redirecionamentos e DNS rebinding; exige bloqueio de redes privadas, validação de cada destino, timeout e limites de bytes/tipos.
  2. Carregar a URL HTTPS diretamente no Viewer: menor implementação no servidor, mas expõe requisições e IP do autor a terceiros, permite tracking e conteúdo mutável/indisponível, tornando a prévia não determinística.
  3. Ingerir mídia em armazenamento local gerenciado: maior controle e determinismo, mas amplia o escopo para upload, validação, limites, persistência, limpeza e migração de dados.
- **Critério de aceite:** definir política de imagens locais e seus limites de formato/tamanho/armazenamento; validar recursos durante a criação do pacote; substituir o fallback implícito por mapa explícito extensão→MIME, rejeitando extensões desconhecidas com erro claro. Testar imagem válida, inválida e ausente.
- **Prioridade:** P1; não ampliar o escopo da 6C atual.

## TD-03 — Cobertura de fidelidade Viewer × PDF

- **Descrição:** a comparação executada cobre dois dos doze pares de template/formato. O CI chama `test:fidelity` para `classic-novel/A4` e `classic-horror/A5`; a classificação visual do harness declara o limiar diagnóstico, não um gate pass/fail.
- **Evidência:** `.github/workflows/ci.yml:48-50`; `packages/publication-engine/scripts/test-preview-fidelity.ts:43-106`; `packages/publication-engine/scripts/fidelity-harness.ts:673-675`; registro de execução em `docs/history/ROADMAP-HISTORICO.md:464-465`.
- **Risco:** diferenças em dez pares e em outros ambientes podem permanecer desconhecidas; resultados diagnósticos não significam fidelidade completa.
- **Critério de aceite:** acrescentar os dez pares progressivamente, registrar cada par realmente executado e preservar artifacts/versões. Para cada par, tornar dimensões, páginas, conteúdo/ordem, recursos esperados e ausência de tráfego externo critérios bloqueantes; manter percentuais/diffs visuais informativos até estabilidade multiplataforma e decisão P12 explícita.
- **Prioridade:** P1, em paralelo à 6C e apenas informativa para o aceite da interface.

## TD-04 — Causa raiz da instabilidade da fila de exportação

- **Descrição:** houve falha intermitente na asserção de claims concorrentes e uma execução do teste permaneceu mais de 40 minutos sem sinal de PDF pronto. A investigação anterior moveu a asserção do teste para antes da primeira exportação real, mantendo-a, mas não determinou a causa do hang.
- **Evidência:** `apps/web/scripts/test-export-service.ts:91-105`; `docs/history/ROADMAP-HISTORICO.md:402,435,462`.
- **Risco:** corrida entre persistir `SUCCEEDED`, limpar `ExportQueueGate` e terminar o pump; processo Vivliostyle órfão; espera sem timeout efetivo ou observabilidade insuficiente.
- **Critério de aceite:** reproduzir e instrumentar separadamente a fila/gate e o runner; identificar a causa com teste determinístico; validar recuperação, concorrência exclusiva e encerramento/timeout de subprocesso sem deslocar ou enfraquecer asserções.
- **Prioridade:** P1.

## TD-05 — Lifecycle e inicialização de storage do preview

- **Descrição:** limpeza é inicializada no escopo do módulo por `initialize` e `setInterval`; o workspace é derivado de `process.cwd()/../..`; cada operação de criação, leitura, limpeza, renovação e revogação chama `storage.initialize`.
- **Evidência:** `apps/web/src/server/previews/preview-service.ts:59,143,200,228,249,272,315-316`.
- **Risco:** comportamento de inicialização/lifecycle acoplado ao processo e ao diretório corrente, além de trabalho repetido por requisição.
- **Critério de aceite:** definir explicitamente o lifecycle de processo único e a inicialização do storage; resolver diretórios sem depender implicitamente do diretório corrente; inicializar uma vez quando seguro e manter operações idempotentes, concorrência e recuperação de órfãos cobertas por testes.
- **Prioridade:** P2; revisar antes de qualquer suporte multi-instância.

## TD-06 — Crescimento de snapshots protegidos

- **Descrição:** `MANUAL`, `PRE_DELETE`, `PRE_RESTORE` e `CONFLICT` não têm retenção automática e cada registro copia o livro inteiro.
- **Evidência:** `README.md:79-83`; `apps/web/prisma/schema.prisma:34-40,111-130`.
- **Risco:** crescimento ilimitado do banco e custo crescente de backup/restauração.
- **Critério de aceite:** autor aprovar política mensurável de quantidade/idade/armazenamento, comportamento de snapshots protegidos e eventual descarte explícito; documentar aviso/recuperação e testar limites sem apagar dados silenciosamente.
- **Prioridade:** P1; decisão de política necessária antes de impor retenção.

## TD-07 — Ausência de autenticação

- **Descrição:** o aplicativo seleciona uma conta local por e-mail configurável e não autentica pessoas; a limitação é consciente e já documentada como bloqueio a uso público.
- **Evidência:** `README.md:103-105`; proposta P11 em `docs/decisions.md:151-159`.
- **Risco:** sem autenticação e isolamento entre identidades reais, expor a aplicação fora do uso local pode permitir acesso indevido.
- **Critério de aceite:** manter o limite local até P11 ser deliberadamente revisada; antes de uso público, implementar autenticação e isolamento por usuário em todas as consultas, proteção CSRF, limites, backup e HTTPS, com testes entre identidades distintas.
- **Prioridade:** P2 para o escopo local atual; bloqueador absoluto para uso público/multiusuário.

## TD-08 — POC `poc-preview-6a` ainda entra no build

- **Estado:** registro pendente de correção nesta tarefa.
- **Descrição:** a implementação da POC `poc-preview-6a` continua empacotada por rotas/build, embora a Etapa 6C use o preview persistido integrado.
- **Evidência:** `apps/web/src/server/preview-poc-6a.ts`, `apps/web/src/app/poc-preview-6a/`, `apps/web/src/app/api/poc-preview-6a/`.
- **Risco:** superfície operacional duplicada, assets/contratos antigos e confusão sobre qual preview é suportado.
- **Critério de aceite:** decidir remoção explícita, feature flag de build ou preservação documentada; não remover nesta fase sem aprovação. O registro não autoriza correção nesta entrega.
- **Prioridade:** P2.

## TD-09 — Falha intermitente de fetch no ciclo E2E

- **Estado:** registrada em 2026-12-15.
- **Descrição:** em uma execução consecutiva de `pnpm test:flows` antes desta revisão da Fase A, o E2E `apps/web/scripts/test-book-flows.ts` terminou com `TypeError: fetch failed` após as asserções anteriores terem passado. O mesmo gate havia passado imediatamente antes nessa sessão.
- **Evidência:** saída do ciclo 1 de `pnpm test:flows` na branch `feat/phase-a-review`; o servidor Next usado pelo fluxo foi iniciado, mas uma requisição posterior falhou sem mensagem HTTP de aplicação.
- **Risco:** instabilidade de rede local/servidor pode interromper o gate mesmo sem regressão funcional.
- **Critério de aceite:** reproduzir a requisição com logs HTTP/tempo e separar falha de processo, porta, servidor e cliente; corrigir a causa raiz ou tornar o setup determinístico sem ocultar falhas ou remover asserções.
- **Prioridade:** P1; acompanhar antes de declarar estabilidade 10/10 desta Fase.

## TD-10 — Redimensionamento recarrega o Viewer na aba Prévia

- **Estado:** registrado durante a Fase B1; sem correção nesta entrega.
- **Descrição:** redimensionar a janela enquanto a aba Prévia está aberta recarrega o Viewer e retorna à página 1.
- **Impacto:** a pessoa perde a posição de leitura durante o ajuste da janela.
- **Critério de aceite:** redimensionar a janela sem recarregar o documento nem perder a página atual; validar em mais de um tamanho de viewport e manter a navegação pelo Viewer.
- **Prioridade:** P2.

## TD-12 — Hifenização ainda sem suporte/política confirmados

- **Estado:** aberto; não tratado na B2.1.
- **Descrição:** suporte da hifenização pelo Vivliostyle e política por idioma ainda não foram confirmados por spike; nenhum controle está exposto.
- **Evidência:** limite registrado na seção Fase B1 do `ROADMAP.md`; a B2.1 não adiciona regras de hifenização.
- **Critério de aceite:** validar suporte no renderer fixado e definir comportamento por idioma antes de expor controle; medir PDF e Viewer com fixtures sem depender de rede.
- **Prioridade:** P2; exige spike separado.

## TD-11 — Seletores de overrides tipográficos não atingem o HTML publicado

- **Estado:** resolvido em B1.1 (2026-12-18).
- **Descrição:** `compileBookToHtml` gera `<main class="book-publication">`, mas `buildBookTypographyOverrideCss` direciona indentação, espaçamento, viúvas/órfãs e parte das propriedades de texto a `html body.book-publication`. O `body` real não recebe essa classe.
- **Evidência:** `packages/publication-engine/scripts/test-book-typography-computed.ts` mede computed styles no Chromium sobre `compileBookToHtml` + `generatePublicationCss` para os três templates. A execução negativa falhou antes da correção (indent 1.25em, espaçamento 0.45em, widows/orphans 2 e cor do tema); a positiva confirmou 2em, 1.25em, 3/3 e `#123456`, preservando exceções temáticas. `pnpm check`, spike e fidelity registrados no ROADMAP após execução desta rodada.
- **Critério de aceite:** atendido localmente. O par existente `classic-novel/A4` com overrides passou: 6 páginas em ambos, dimensões dentro de 0,5 mm e conteúdo/ordem sem divergências; screenshots têm faixa diagnóstica `antialiasing-e-rasterizacao`. O harness não mede text-indent/margin-bottom isoladamente no PDF rasterizado.
- **Prioridade:** resolvido; a B2 depende do contrato de cascata documentado em P20.

## Proposta — job noturno para estabilidade de fluxos

Proposta de workflow futuro, não implementada aqui. Reutilizar do CI existente as versões de Node/pnpm, serviço PostgreSQL e configuração de bancos `_test`; executar dez ciclos sequenciais para registrar falha e número da rodada, sem repetir silenciosamente uma rodada que falhe.

```yaml
# Esboço; não adicionar a .github/workflows nesta tarefa.
on:
  schedule:
    - cron: "23 4 * * *"

jobs:
  flow-stability:
    runs-on: ubuntu-latest
    steps:
      # Reutilizar checkout, Node 24, pnpm e PostgreSQL do CI existente.
      - name: Run ten flow cycles
        shell: bash
        run: |
          for cycle in {1..10}; do
            echo "pnpm test:flows cycle ${cycle}/10"
            pnpm test:flows
          done
```
