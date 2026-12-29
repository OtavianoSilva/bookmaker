# Contrato e alternativas de armazenamento

**Estado em 29/12/2026:** decidido: IndexedDB sem login; GitHub App com um repositório escolhido e uma pasta por livro; PostgreSQL para contas, fila, temporários e loja; respostas de D22 para login, logout e conflito ([registro](../decisions.md#registro-de-decisões-de-29122026)). O texto abaixo preserva a análise de alternativas; trechos que dizem “pendente” são anteriores à decisão. Nada disso está implementado.

## Estado atual

O código da referência auditada persiste livros, seções, design, snapshots e jobs em PostgreSQL via Prisma. O app usa um usuário local sintético, não login GitHub. Pacotes de preview e PDFs ficam em filesystem do servidor. Sessões de preview residem em um `Map` no processo. Não existe uma implementação de produto para IndexedDB ou repositório GitHub.

Isso descreve o estado do código, não define o storage local ou o papel definitivo do PostgreSQL na aplicação online.

## Fronteira proposta

Serviços de aplicação devem depender de um contrato semântico, independente da persistência. Uma forma conceitual (não código aprovado) é:

| Operação | Resultado/condições que o contrato deve expressar |
|---|---|
| `createBook` | Identificador, versão inicial e localização lógica; idempotência deve ser definida. |
| `getBook` / `listBooks` | Documento validado, versão, ordenação/paginação e escopo de acesso. |
| `updateBook` | Escrita condicional com versão esperada; retorno da nova versão ou conflito. |
| `deleteBook` | Exclusão confirmada, tombstone/remoto pendente ou falha; sem sucesso falso offline. |
| `putAsset` / `getAsset` / `deleteAsset` | Conteúdo, metadados, hashes, limites e integridade relacionados ao livro. |
| `listVersions` / `restoreVersion` | Histórico disponível, versão de origem e restauração validada como nova versão. |
| `getSyncState` | Aplicável quando houver sincronização: local/remoto, mudanças pendentes, falha ou conflito. |

Os nomes são ilustrativos. Antes de implementação, definir tipos, atomicidade, versionamento, erros, limites, ownership e fixtures em um contrato de documento/storage aprovado. Local e GitHub não precisam ter mecanismos internos iguais; não prometer atomicidade remota que não exista.

## Alternativas para modo local online — ADR pendente

| Alternativa | Persistência e recuperação | Privacidade/segurança | Continuidade e operação | Consequência |
|---|---|---|---|---|
| Navegador (por exemplo IndexedDB) | Permanece no perfil do browser; precisa de export/backup e tratamento de quota/corrupção. | Conteúdo não precisa persistir no servidor, mas scripts da origem podem acessá-lo; XSS continua relevante. | Mais simples de manter sem conta; não acompanha automaticamente outro dispositivo e limpeza do browser pode perder dados. | PDF server-side ainda exige upload/transporte temporário ou export local; definir promoção para GitHub. |
| Arquivos administrados pelo usuário | Arquivo/projeto no dispositivo, com cópias controladas pelo usuário. | Controle visível do usuário, mas arquivo pode ser copiado/perdido; validar formatos de import/export. | Boa portabilidade; experiência de autosave, locking e dispositivos depende de APIs de browser/desktop. | Requer contrato de bundle e migrações versionadas; não é simplesmente “storage no servidor”. |
| Servidor associado a visitante | Banco/objeto do serviço retém livro por sessão/identificador. | Conteúdo pessoal persiste no servidor sem identidade; precisa isolamento, proteção contra enumeração, quotas e política de exclusão. | Pode sincronizar entre sessões/dispositivos se houver mecanismo de retomada; custo e suporte operacional maiores. | Define o servidor como storage do visitante e exige controles online completos antes da exposição pública. |
| Híbrido | Rascunho primário no browser/arquivo e upload temporário ou cache no servidor. | Reduz persistência server-side, mas cria cópias cuja retenção/autoridade precisa ser clara. | Pode equilibrar offline e PDF remoto; aumenta estados, reconciliação e pontos de falha. | Requer autoridade de versão, retry, limpeza e UX explícitos. |

**Pendência do autor:** qual alternativa é “armazenamento local” do produto? Não equiparar opções nem escolher por conveniência do renderer. A decisão deve incluir quota, recuperação, múltiplos dispositivos, retenção, exclusão e acesso pelo exportador.

## GitHub como armazenamento — ADR pendente

### Login e autorização

Login responde quem é a pessoa. Storage responde como um livro é persistido. Obter identidade/tokens não prova que o livro foi gravado em repositório nem define a pasta, a versão ou a resolução de conflito.

Para um repositório privado escolhido pelo usuário, avaliar:

- **GitHub App:** a documentação oficial recomenda GitHub Apps em geral por permissões granulares, controle de quais repositórios a instalação acessa e tokens de instalação de curta duração. Apps também podem emitir user access tokens; confirmar quais operações necessárias são suportadas e quais permissões mínimas tornam possível criar/selecionar e ler/escrever o repositório.
- **OAuth App:** fluxo de autorização de usuário mais direto em alguns cenários, porém scopes podem conceder acesso mais amplo a repositórios acessíveis e tokens/limites têm características diferentes.

O estado desta análise é **proposta**: avaliar GitHub App primeiro, sem aprovação final. Conforme a documentação oficial consultada em 28/12/2026, GitHub Apps e OAuth Apps diferem em permissões, escopo por repositório, tokens, webhooks, revogação e limites; apps podem autenticar como app, instalação ou em nome de usuário. Confirmar os detalhes novamente antes de implementação:

- [Diferenças oficiais entre GitHub Apps e OAuth Apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps)
- [Autenticação oficial com GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app)
- [GitHub App: permissões de repositório](https://docs.github.com/en/apps/creating-github-apps/setting-up-a-github-app/choosing-permissions-for-a-github-app)

Permissões devem ser mínimas e justificadas por operação. Nunca armazenar tokens em documento, logs, URLs de preview ou export. Armazenar credencial server-side somente se o modelo escolhido exigir; proteger e rotacionar segredos e invalidar credenciais ao logout/revogação conforme ADR. O app deve detectar acesso removido e diferenciar `unauthorized`, `not found`, `rate limited`, `offline`, `conflict` e `remote unavailable` sem vazar conteúdo.

### Repositório, arquivos e versões

A estrutura do repositório (um livro por repo, múltiplos livros, assets, manifesto e snapshots) continua pendente. Decidir com fixtures quanto a:

- arquivo canônico versionado do documento e schemaVersion;
- localização/nome de assets, MIME, tamanho e hash;
- vínculo entre ID interno e repo/branch/path;
- commits/ETags/SHA usados como revisão esperada;
- criação de repo privado, escolha de repo existente e permissões organizacionais;
- conteúdo de metadados que não deve ir ao GitHub.

Toda escrita deve validar a versão remota lida; se divergir, retornar conflito em vez de sobrescrever. Resolver conteúdo semântico e assets como unidade identificável, sem presumir que várias chamadas API formam uma transação. Preservar versões e tornar restauração uma nova revisão.

## Migração, logout e falhas — decisões pendentes

Quando uma pessoa cria livro sem conta e depois autentica, propor fluxo explícito: validar documento e assets localmente, mostrar destino, detectar duplicatas, confirmar cópia, enviar em operação recuperável, verificar hashes/versão e só então marcar migração concluída. Manter a origem intacta até confirmação e oferecer recuperação de operação parcialmente concluída. A decisão ainda precisa fixar se continua uma cópia local e como futuras edições são roteadas.

Logout não deve apagar silenciosamente a única cópia. Definir se credencial é removida, se uma cópia local é exportada/mantida e o que ocorre com cache. Revogação deve impedir novas operações remotas, invalidar sessão/credencial utilizável e exibir como o usuário pode recuperar/retomar arquivos; não alegar acesso revogado só porque uma chamada falhou.

Falha de rede não pode exibir “salvo” antes de confirmação do backend autoritativo. Fila de retry/outbox só pode ser criada com idempotência e versão esperada. Reabrir livro pode oferecer cache somente com estado/versão claros. Merge automático de texto estruturado exige contrato semântico e casos de conflito; até lá, apresentar versões e permitir escolha explícita preservando ambas.

## Papel de PostgreSQL e export anônimo — ADR pendente

Avaliar separadamente banco como cópia de trabalho, cache/índice, metadados/identidade/jobs ou sem conteúdo persistido de contas GitHub. Em cada opção, especificar criptografia/isolamento, retenção, backup, consistência com o GitHub e comportamento em falha. Jobs de export podem exigir um snapshot temporário e versionado mesmo quando o storage primário é remoto; estabelecer janela de exclusão e varredura de órfãos.

Para visitantes sem login, especificar transporte de conteúdo validado ao exportador, tamanho máximo, quota por sessão/origem, timeout, isolamento de processo, diretório privado, limpeza em sucesso/falha/cancelamento/expiração e prova de remoção. Preview token atual é bearer e registry em memória; não reaproveitar sua configuração atual como garantia de tenancy pública.

## ADRs relacionados

Estados completos e contexto ficam em [docs/decisions.md](../decisions.md): ADR de significado do local, papel do PostgreSQL, provedor GitHub App/OAuth, promoção/migração e revogação, conflito/integridade, export anônimo/retention e arquitetura distribuída do preview/queue. Estes tópicos estão pendentes; esta página define critérios e alternativas, não os aprova.
