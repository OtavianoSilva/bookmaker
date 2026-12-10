# Decisões de arquitetura

## 1. Templates como dados estruturados

**Contexto:** CSS bruto fornecido pelo usuário permite riscos de segurança, como `@import` e `url()` remotos, e impede oferecer um painel de configuração seguro.

**Decisão:** templates são dados estruturados em manifestos JSON validados por Zod, dos quais o sistema gera CSS. O CSS gerado pode ser exportado. Templates são compartilhados como pacote com manifesto, CSS e fontes. Um modo CSS avançado, sanitizado, fica para o futuro.

**Motivo:** manter configurações validáveis e limitar a entrada executável, sem impedir a portabilidade dos templates.

## 2. Design resolvido em camadas

**Contexto:** um livro pode partir de um template e receber ajustes gerais e específicos por seção.

**Decisão:** a precedência é template < ajustes do livro < ajustes da seção. Motor e preview recebem o design resolvido por `resolveDesign`. O livro guarda uma cópia do design resolvido.

**Motivo:** manter motor e preview consistentes e evitar que a edição de um template reformate livros existentes sem ação explícita.

## 3. Folha de rosto e sumário gerados

**Contexto:** folha de rosto e sumário dependem de metadados e da estrutura final do livro.

**Decisão:** o compilador gera a folha de rosto a partir de título, subtítulo e autor, e o sumário a partir dos títulos de capítulo. Essas seções permanecem na estrutura para permitir ligar, desligar e reordenar.

**Motivo:** o conteúdo gerado acompanha os dados atuais do livro e não é confundido com texto escrito pelo autor.

## 4. Vivliostyle CLI externo

**Contexto:** Vivliostyle CLI é distribuído sob AGPL-3.0.

**Decisão:** executar a CLI apenas como processo externo, sem modificações, com versão fixada; não importá-la no bundle.

**Motivo:** manter uma fronteira clara entre o produto e a ferramenta de publicação.

## 5. Notas no PDF

**Contexto:** notas editoriais e notas de rodapé têm finalidades diferentes.

**Decisão:** notas editoriais (`editorialNote`) ficam fora do PDF; notas de rodapé são incluídas.

**Motivo:** comentários de trabalho não fazem parte da publicação, enquanto notas de rodapé integram o texto editorial.

## 6. Importação de conteúdo

**Contexto:** texto, Word e PDF variam em estrutura e fidelidade de conversão.

**Decisão:** toda importação passa por um pipeline com tela de revisão antes de aplicar o conteúdo. PDF é tratado como conversão de melhor esforço.

**Motivo:** permitir que o autor confira e corrija a estrutura inferida antes de persistir o resultado.

## 7. Estado e entrada congelada da exportação

**Contexto:** a composição pode demorar, e o livro pode ser editado enquanto um PDF está sendo produzido.

**Decisão:** o enqueue verifica a posse e lê livro, seções e design na mesma transação; resolve o design e grava um pacote de publicação com HTML, CSS e fontes nesse momento. contentHash é o SHA-256 da representação canônica da entrada e identifica a versão do manuscrito. Não se cria snapshot protegido por exportação. O pacote de fila tem verificação própria de integridade e fica em storage controlado até ser consumido.

Os estados válidos são QUEUED → RUNNING → SUCCEEDED e QUEUED/RUNNING → FAILED; atualizações de estado conferem o estado anterior no banco. Uma única linha ExportQueueGate é reivindicada condicionalmente para limitar RUNNING globalmente e manter a ordem FIFO. A inicialização Next em src/instrumentation.ts recupera jobs antes de iniciar o processamento da fila.

**Campos de execução:** gravar finishedAt, outputKey, errorCode e errorMessage. completedAt, outputPath e errorLog são colunas duplicadas/legadas e não devem ser usadas nem removidas nesta etapa.

**Motivo:** preservar a versão exata que o autor pediu para exportar, manter a concorrência e o histórico sob controle do banco e evitar cópias protegidas completas do manuscrito para cada PDF.

## 8. Snapshot de design e compatibilidade de versão

**Contexto:** o design salvo no livro passou a incluir o CSS do tema resolvido, e essa representação evoluiu para `schemaVersion` 2.

**Decisão:** snapshots `schemaVersion` 1 são re-resolvidos do catálogo atual durante a leitura, sem migration e sem escrita no banco. A exportação e a prévia usam o mesmo design resolvido.

**Motivo:** atualizar a forma do design sem alterar dados de desenvolvimento nem manter CSS antigo concorrendo com o tema atual. Nenhum PDF de usuário foi gerado com `schemaVersion` 1.
