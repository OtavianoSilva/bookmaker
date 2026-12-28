# Bookmaker — visão e requisitos do produto

Este é o documento principal dos requisitos e propostas do produto. A referência de código `c3be955` está resumida no README e no ROADMAP. Nenhuma aprovação da opção C de MVP foi identificada; essa proposta e suas decisões técnicas permanecem pendentes em [docs/decisions.md](docs/decisions.md).

## 1. Visão, usuários e estados

O Bookmaker é um diagramador de livros para pessoas sem conhecimento de editoração eletrônica. O sistema conduz o usuário por:

**Importar → Revisar → Escolher template → Personalizar → Visualizar paginado → Exportar.**

O objetivo é entregar PDF inicialmente, mantendo extensão para outros contextos editoriais. A interface oferece escolhas simples por padrão, controles avançados progressivos, contexto, histórico/restauração e alertas acionáveis.

Estados neste documento:

- **Existente:** encontrado no código; não afirma teste executado nesta sessão.
- **Aprovado:** decisão/direção explícita do autor.
- **Planejado:** entrega necessária que ainda não existe.
- **Proposta:** recomendação técnica aguardando decisão.
- **Pendente:** depende de resposta, ADR ou evidência antes de implementação.
- **Futuro:** candidato fora do MVP, não compromisso de implementação.

### Proposta de MVP — opção C (pendente de aprovação)

Uma opção em avaliação é a **opção C**: núcleo do diagramador, armazenamento GitHub para pessoas autenticadas e publicação online com modo local para visitantes. O fluxo proposto é Importar → Revisar → Escolher template → Personalizar → Visualizar paginado → Exportar. Não foi identificada aprovação explícita do autor para a opção C; ela não é uma decisão vigente nem autoriza implementação.

Mesmo se a opção C for aprovada, formatos exatos de importação, significado técnico do armazenamento local online, papel de PostgreSQL, integração GitHub (App/OAuth), resolução de conflitos e provedor de hospedagem exigem decisões próprias. P1–P7 seguem pendentes; criação/edição/compartilhamento de templates por usuários também não está aprovada. Deployment/hosting permanece condicionado à decisão de produto e aos gates do roadmap.

## 2. Requisitos funcionais

### 2.1 Fluxo principal

| ID | Requisito | Estado atual / aceite de produto |
|---|---|---|
| `BOOK-001` | Criar/abrir um projeto e apresentar seus dados bibliográficos e estrutura. | Biblioteca e editor existem; caminho principal de revisão do import ainda será entregue. |
| `IMPORT-001` | Importar um documento para um projeto sem alterar a origem; apresentar resultado e problemas antes de persistir. | Planejado; formatos/limites entram em decisão própria. |
| `IMPORT-002` | Identificar títulos, hierarquia, parágrafos e elementos reconhecidos com conversão versionada e relatório de conteúdo não reconhecido. | Planejado; destino semântico precisa de contrato antes do parser. |
| `REVIEW-001` | Permitir corrigir/reordenar estrutura, editar metadados e revisar conversões antes de confirmar. | Estrutura/editor existem; fluxo de revisão de import não existe. |
| `TMPL-001` | Mostrar galeria visual de templates compatíveis com o perfil e formato do livro. | Existem três templates em lista e seletor; galeria/capacidades declaradas não existem. |
| `TMPL-002` | Declarar, validar e versionar identidade, versão, formatos, objetos/capacidades, opções e recursos de cada pacote de template. | Manifestos existem, mas a lista de IDs é fechada e o contrato é incompleto. |
| `TMPL-003` | Acrescentar template confiável compatível sem alterar o motor central de publicação. | Planejado e bloqueado pela allowlist de `packages/book-schema/src/templates.ts`. |
| `TMPL-004` | Manter template fornecido/instalado separado de template criado, editado, exportado ou compartilhado por usuário. | Template de usuário segue pendente conforme P1–P7/P15. |
| `DESIGN-001` | Oferecer ajustes básicos com indicação de valor herdado/personalizado e restauração por opção. | Existem overrides do livro para tipografia, títulos, elementos e margens; UX e capacidade contextual são parciais. |
| `DESIGN-002` | Apresentar opções avançadas progressivamente, sem expor CSS/HTML/JS arbitrário. | Planejado; valores devem permanecer schema/allowlist. |
| `DESIGN-003` | Visualizar rapidamente mudanças e mostrar o design paginado que será publicado. | Preview de página e Viewer integrado existem; Preview paginado usa dados persistidos e não é idêntico à exportação não paginada. |
| `DESIGN-004` | Manter histórico de alterações/versões e permitir restaurar com confirmação. | Snapshots do manuscrito existem; histórico de design completo não existe. |
| `PUBLISH-001` | Validar e apresentar problemas de publicação antes de exportar, indicando o local e ação possível. | Validação atual existe em partes; preflight editorial integrado não existe. |
| `PUBLISH-002` | Exportar PDF pela mesma entrada/composição usada para o Viewer. | PDF Vivliostyle e Preview reutilizam pacote/engine; fila e runtime atuais têm limitações multi-instância. |
| `PUBLISH-003` | Mostrar estado e progresso da exportação, permitir recuperar resultado autorizado e explicar falhas sem expor manuscrito/paths. | ExportJob e UI existem; observabilidade e worker de produção são futuros. |
| `STORAGE-001` | Pessoas sem login usam armazenamento local definido por ADR; aplicação/serviços usam contrato comum de livros. | Proposto na opção C, ainda pendente de aprovação; mecanismos não existem como storage de produto. |
| `GITHUB-001` | Pessoas autenticadas pelo GitHub têm seus livros armazenados no GitHub, com acesso autorizado ao escopo escolhido. | Proposto na opção C, ainda pendente de aprovação; login e storage GitHub não implementados. |
| `GITHUB-002` | Distinguir identificação de usuário de operações de persistência/sincronização. | Proposta técnica associada à opção C; não há OAuth/GitHub App ou sincronizador atual. |
| `GITHUB-003` | Expor estado remoto, versão, falha e conflito sem declarar gravação concluída antes da confirmação autoritativa. | Planejado; sem contrato de revisão/conflito atual. |
| `STORAGE-002` | Criar/listar/ler/atualizar/excluir livros, tratar assets, versões, restauração e estado de sync por contrato comum. | Contrato a aprovar; não implementado. |
| `STORAGE-003` | Migrar um livro iniciado localmente para GitHub de forma validada, recuperável e confirmada pelo usuário. | ADR/fluxo pendente. |
| `STORAGE-004` | Definir efeito de logout, revogação, falha de rede, quota e conflito sem perda silenciosa de única cópia. | ADR pendente. |

### 2.2 Conteúdo e semântica

`DOC-001` O documento contém conteúdo semântico e metadados bibliográficos; a aparência não é a fonte do significado. Exemplos: título, subtítulo, autor, parte, capítulo, seção, sumário, glossário, referências, imagem, tabela, citação, nota e folha de rosto.

`DOC-002` IDs e versões de objetos reconhecidos devem ser estáveis e a conversão de legado/import precisa preservar conteúdo, IDs e ordem ou relatar precisamente o que não pôde ser preservado. Tipos/nós desconhecidos não são descartados silenciosamente.

`DOC-003` Páginas, quebras físicas, fólio visível e posição final são resultados de composição. Não são blocos normais do manuscrito. O modelo distingue semântica de conteúdo, convenção editorial, aparência e resultado paginado.

`PROFILE-001` Proposta de separar perfil de publicação e template: perfil estabelece regras editoriais/semânticas; template estabelece apresentação/capacidades. P1/P3 permanecem pendentes; identidade, schema, versionamento e execução não são implementação autorizada por este SPEC.

`REGISTRY-001` O sistema precisa reconhecer objetos semânticos independentemente da apresentação. Um registry extensível é direção a avaliar conforme P2/P7; enquanto pendente, allowlists atuais continuam sendo a autoridade do código. Não introduzir código fornecido por usuário no processo de publicação.

### 2.3 Importação e formatos

`IMPORT-003` Parser não grava diretamente. Deve produzir documento candidato, diagnóstico por localização e conversão explícita que o usuário pode revisar.

`IMPORT-004` DOCX, TXT e Markdown são candidatos ao primeiro recorte; escolher e justificar formato(s) do MVP com corpus representativo antes da implementação. DOCX requer mapear estilos e hierarquia; TXT tem estrutura ambígua; Markdown preserva marcações estruturais compatíveis, mas não todo o layout de editor externo.

`IMPORT-005` ODT depende de avaliação de bibliotecas, conteúdo e assets; é uma extensão separada. PDF pode permitir extração de texto/ordem, mas não promete recuperar estrutura ou reproduzir perfeitamente a diagramação original. OCR e fidelidade visual integral não fazem parte da promessa do MVP.

`IMPORT-006` Fixtures devem representar documentos curtos/longos, hierarquia irregular, imagens, tabelas, notas e conteúdo não reconhecido conforme formatos escolhidos. Testes medem integridade, conversão, alertas e round-trip; arquivos de teste não usam conteúdo real privado.

### 2.4 Templates e personalização

`TMPL-005` Pacotes são declarativos, identificados e validados; manifestos não executam JS/HTML/CSS arbitrário. Uma versão deve declarar schema, compatibilidade, objetos, capacidades, Page Masters quando existentes, opções permitidas e recursos/licenças.

`TMPL-006` Atualização de template não modifica livro existente silenciosamente. O livro/design guarda identidade e revisão necessárias; migração/atualização explícita mostra diferenças e permite restaurar estado anterior.

`DESIGN-005` Design resolvido combina versão/template, formato e overrides aplicáveis; ausência significa herdar e valor explícito (incluindo zero/false quando permitido) permanece distinto. Resolver e validadores são compartilhados com publicação.

`DESIGN-006` Controles respeitam suporte de template, oferecem reset/restauração e explicam incompatibilidade. User-authored templates/CSS livre ficam fora até decisão específica.

### 2.5 Publicação e preview

`PUBLISH-004` O pipeline conceitual transforma documento validado e design resolvido em pacote imutável de publicação. Viewer e exportador consomem a mesma origem semântica/composição e identidade do pacote; não há motor HTML/CSS paralelo para preview.

`PUBLISH-005` Export registra revisão/hash de documento, design/template, versão engine, formato e estado. A execução é limitada por tempo/recursos e preserva isolamento/cleanup. Os contratos atuais de preview continuam na seção 12 deste documento.

`PUBLISH-006` A fidelidade é declarada somente para pares realmente testados; os 2 pares de 12 documentados não autorizam afirmar paridade geral.

### 2.6 Segurança e operação online

`SECURITY-001` Antes de servir conteúdo público, identificar visitante/conta e autorizar cada livro, snapshot, asset, sessão e export. Testar isolamento entre identidades; ID não é autorização.

`SECURITY-002` Rotas de escrita e sessões implementam proteção CSRF/origin adequada, cookies seguros, limites por conta/sessão, validação de upload/documento e proteção contra acesso/traversal a arquivos.

`SECURITY-003` Credenciais GitHub têm menor permissão viável, armazenamento protegido, renovação/revogação tratadas, e nunca aparecem em logs, URLs, documentos ou PDF.

`ONLINE-001` MVP online só está pronto após TLS, configuração/secrets por ambiente, quotas/rate limits, limites de renderer, política de retenção/exclusão, backup e restauração comprovada, logs/alertas, resposta a falhas e isolamento de temporários.

`ONLINE-002` Deployment público exige coordenação consistente de fila/worker e preview entre instâncias; sessões em memória e filesystem local do código atual não atendem essa garantia. Tarefa não escolhe hosting nem presume migração distribuída pronta.

`ONLINE-003` Migrations de produção, rollout compatível, rollback, ambientes dev/test/staging/prod e processo de recuperação são descritos antes do deploy. CI usa bancos `_test`; testes não escrevem no banco de desenvolvimento.

`ONLINE-004` Registrar inventário de licenças de runtime/build, Vivliostyle/AGPL, Chromium e browsers/dependências associados. Decidir e incluir a licença própria do Bookmaker e notices antes de publicação/distribuição. Isso não é conclusão jurídica.

## 3. Arquitetura conceitual e estado implementado

O fluxo pretendido é:

```mermaid
flowchart LR
  User[Autor] --> Import[Importar e revisar]
  Import --> Doc[Documento semântico]
  Doc --> Profile[Perfil editorial]
  Registry[Registry de objetos] --> Profile
  Doc --> Engine[Publication Engine]
  Profile --> Engine
  Design[Design resolvido] --> Engine
  Template[Template versionado] --> Design
  Engine --> Package[Pacote imutável]
  Package --> Viewer[Viewer paginado]
  Package --> Export[Exportador PDF]
  App[Serviços de aplicação] --> Contract[Storage contract]
  Contract --> Local[Storage local: decisão pendente]
  Contract --> GitHub[Storage GitHub autenticado]
```

Esse diagrama é a separação de responsabilidades desejada, **não descrição de módulos já completos**:

- **Documento/manuscrito:** conteúdo semântico e metadados, independente da aparência.
- **Perfil:** convenções e regras editoriais; contrato final P1 está pendente.
- **Registry:** schemas e handlers para objetos confiáveis; P2/P7 pendentes.
- **Template:** apresentação declarativa, versionada, compatível e sem código arbitrário.
- **Design resolvido:** versão visual escolhida e personalizações explícitas.
- **Publication Engine:** valida e compõe o pacote paginado.
- **Viewer/exportador:** consomem o mesmo pacote/composição; exportador gera PDF.
- **Storage contract:** operações semânticas comuns; persistência local e GitHub podem diferir.
- **Autenticação:** identifica e autoriza; não determina por si só onde dados persistem.

Na `main` auditada, Next.js é monólito modular, Prisma/PostgreSQL armazena livros/jobs, `BookSection.content` é JSON com tipos centrais fixos, design usa `BookDesign.customOptions`, três templates são carregados por lista fechada, engine gera HTML/CSS e Vivliostyle processa PDF. Preview sessions usam memória de processo e artefatos vivem em filesystem. Import, perfil, registry extensível, auth GitHub e storage contract não estão implementados.

## 4. Armazenamento local e GitHub

A proposta de opção C considera: não autenticado → modo local; autenticado com GitHub → armazenamento GitHub. A opção C não tem aprovação explícita identificada. O significado de local online, o papel de PostgreSQL, modelo GitHub App/OAuth, criação/seleção de repositório, migração, logout, revogação, offline, conflito e retenção seguem pendentes em [docs/architecture/storage.md](docs/architecture/storage.md) e ADRs em [docs/decisions.md](docs/decisions.md).

`STORAGE-005` definir contrato comum para CRUD de livro, assets, versões/restauração e estado de sync, com versão esperada e erros explícitos. `STORAGE-006` não afirmar atomicidade GitHub que não exista; validar hashes e permitir recuperar falha parcial. `STORAGE-007` promover um livro local a GitHub só após confirmação/validação e preservar origem até o destino estar íntegro. `STORAGE-008` logout/revogação deixam claro o estado das cópias e não apagam a única cópia sem consentimento. `STORAGE-009` visitante e seus temporários são isolados e têm limite, expiração/exclusão e resultado seguro de export.

### Comparação que ADRs precisam resolver

- Navegador: melhor persistência sem login no servidor, mas quota, limpeza do perfil, export/backup e outro dispositivo precisam ser tratados.
- Arquivos do usuário: explícitos/portáveis e recuperáveis por cópia, mas dependem de ação/interface de arquivo e versão do bundle.
- Servidor: retoma em dispositivos, mas persiste conteúdo anônimo, exige identidade de sessão, quotas, backup e retenção.
- Híbrido: pode oferecer offline e export server-side, mas requer autoridade de versão, cópias e reconciliação.

Não são opções equivalentes e nenhuma foi escolhida por esta aprovação do MVP.

## 5. Experiência e acessibilidade

`UX-001` Galeria visual compara template, capacidades confirmadas e miniatura do mesmo perfil/formato. `UX-002` ajustes básicos ficam visíveis; avançados são organizados progressivamente. `UX-003` cada controle mostra herança/customização, reset e efeito na preview. `UX-004` alertas de import, incompatibilidade, preflight e export levam ao trecho/problema. `UX-005` histórico permite identificar e restaurar versões com aviso de consequência. `UX-006` estado de storage indica local/remoto, pendência/conflito/erro sem sucesso prematuro.

Controles usam rótulos acessíveis, teclado e `data-testid` estável nos E2E. Interface não deve exigir conhecimento de CSS/page masters para concluir o fluxo principal.

## 6. Requisitos não funcionais

- `NFR-001` entrada externa é dado não confiável: schemas estritos/allowlists, sanitização contextual, paths seguros e processos externos com argumentos separados.
- `NFR-002` manter compatibilidade de documentos/snapshots por conversores versionados e testes de round-trip; falhas relatam sem apagar original.
- `NFR-003` mesma entrada e pacote reproduzível alimentam Viewer/PDF; diferenças de versão são rastreáveis.
- `NFR-004` performance: definir budgets mensuráveis para import, interação, Viewer e PDF com documentos representativos antes de marcar MVP; limitar tamanho, concorrência, memória e tempo de processamento.
- `NFR-005` acessibilidade: controles com nomes, foco/teclado, erros associados ao campo e contraste; validar fluxo principal com ferramenta e revisão manual.
- `NFR-006` privacidade: não logar texto do manuscrito, tokens ou path; informar ao visitante quais dados trafegam/retêm-se conforme ADR do storage.
- `NFR-007` segurança online: tenant boundaries, CSRF, limites, gestão de secrets, TLS, backups e retenção têm critérios de aceite próprios; sem alegação de prontidão enquanto algum grupo crítico estiver pendente.
- `NFR-008` dependências com licença, versão e ambiente registradas; Vivliostyle CLI segue processo externo fixo conforme `AGENTS.md`.

## 7. Compatibilidade, publicação e aceitação transversal

O documento semântico não contém página física como estrutura ordinária. Templates declaram capacidades; combinações não testadas aparecem “não verificadas”, nunca como compatíveis por nome. O usuário revisa conversão antes de persistir. Imagens/assets devem ter representação portátil e política própria antes de serem anunciados como suportados.

Critérios propostos para o MVP, condicionais à aprovação da opção C: fluxo principal concluível por usuário não especialista; importação de formato(s) aprovados sem perda silenciosa; revisão editável; template compatível selecionável; restauração e customização entendíveis; Viewer paginado e PDF gerado da mesma composição; exportação apresenta estado/falha; modalidade local para visitante; armazenamento GitHub para usuário autenticado; autorização isola usuários; concorrência e falhas online recuperam sem anunciar gravação não confirmada; backup/restore, retenção, segurança e operação têm evidência. Formatos, modos de storage e seus critérios dependem de ADRs. Matriz de fidelidade declara apenas os pares executados.

## 8. Relação com as decisões e o roadmap

P1–P7 permanecem pendentes e sem aprovação nova. Separação conceitual documento/apresentação e extensibilidade de pacote são propostas; decisões internas de perfil/registry/migração/versionamento ainda precisam dos ADRs previstos, sem expandir o escopo de template criado por usuário. P15 é preservada como histórico; a alegação de que sua substituição decorria da aprovação da opção C foi corrigida em `docs/decisions.md` e não tem efeito.

ROADMAP é a fonte da sequência, tarefas, responsáveis sugeridos, dependências, testes e Definition of Done. ADRs registram escolha/alternativas/estado. [Contrato de storage](docs/architecture/storage.md) detalha alternativas; a seção 12 abaixo mantém o contrato técnico completo do serviço de preview. Não duplicar critérios extensos em mais de uma dessas fontes.

## 12. Etapa 6B — Serviço de Preview

> **Contrato preservado:** esta seção mantém a especificação detalhada do serviço de preview aprovada para a etapa 6B, incluindo contratos, limites e comportamento de sessão. Os registros de execução abaixo são históricos e datados; para o estado atual do código, consulte `docs/audit.md` e o [ROADMAP](ROADMAP.md). A direção atual exige que o Viewer e a exportação PDF usem a mesma composição e entrada de publicação. Este contrato não deve ser substituído por uma descrição genérica nem interpretado como arquitetura completa já implementada.

Esta seção registra o contrato aprovado e a implementação incremental. A–C foram aprovadas pelo autor em 11/12/2026; isso não altera as sete propostas P1–P7, que permanecem pendentes. A POC 6A comprovou apenas os cenários descritos no ROADMAP; não valida a matriz completa, geometria, paridade página a página, expiração real, limpeza ociosa ou isolamento multiusuário.

### 12.1 Modelo de execução e arquitetura

O Bookmaker atual é uma aplicação local Next.js em loopback, com PostgreSQL local persistente por volume Docker e arquivos de exportação em filesystem local configurável. O fluxo de exportação guarda pacote/estado de job no filesystem e PostgreSQL e usa coordenação no banco e agendamento em processo. Não há infraestrutura compartilhada/serverless configurada. Uma implantação distribuída não é suportada por essas garantias.

Decisão aprovada: para desenvolvimento e primeira instalação local, o preview é serviço interno ao monólito Next.js, usando armazenamento temporário local e sessões de processo único; reiniciar invalida sessões e requer recriação. Não criar ExportJob. Para deployment compartilhado, exigir autenticação real, armazenamento de artefatos compartilhado e controle central de sessões/expiração; sessões persistidas sozinhas não tornam filesystem local compartilhável. Não adotar Redis, S3 ou serviço pago sem necessidade demonstrada.

O pacote deve ser produzido pelo Publication Engine real, incluindo HTML, CSS, fontes e assets locais, com design lido pelo resolvedor oficial. Preview e PDF usam a mesma origem editorial e o mesmo contrato renderer; é proibido manter segundo gerador de HTML/CSS. O serviço deve obter conteúdo/design persistidos numa leitura consistente e nunca aceitar conteúdo em edição ainda não salvo nesta etapa.

### 12.2 Contrato

`POST /api/books/{bookId}/previews`: usa o guard central de propriedade atual. Corpo vazio; seleção de template/formato vem do design salvo, não de parâmetros arbitrários do cliente. Cria pacote e sessão. Sucesso: `201` com `{ sessionId, documentUrl, expiresAt, revisionIdentity, contentRevisionHash, designHash, publicationEngineVersion, packageHash, packageBytes }`. `documentUrl` é rota local com token bearer opaco no segmento do caminho; caminho físico nunca sai do servidor. A origem do Viewer é configurada e allowlisted para CSP/CORS, mas a UI final ainda não está integrada.

`POST /api/previews/{token}/renew` exige corpo vazio, sessão ativa e autorização atual sobre o livro. Responde `200` com a identidade do pacote preservada, nova expiração e nova `documentUrl`; a rotação invalida imediatamente o token anterior. Renovação define `expiresAt` como relógio atual + TTL configurado, usa o relógio injetável no serviço e não reativa sessões expiradas/revogadas. `DELETE /api/previews/{token}` exige a mesma autorização; responde `204` ao revogar e `404 PREVIEW_SESSION_NOT_FOUND` para token ausente ou revogação repetida. O registry invalida o token antes de remover o diretório; se a remoção falhar, arquivos continuam inacessíveis e são recuperados pela limpeza/sweep.

Erros públicos atuais: `400 INVALID_REQUEST`, `403 ORIGIN_NOT_ALLOWED`, `404 BOOK_NOT_FOUND` para livro ausente ou não autorizado e `PREVIEW_SESSION_NOT_FOUND` para sessão inexistente/não autorizada, `409 PREVIEW_LIMIT`, `413 PACKAGE_TOO_LARGE`, `422 INVALID_DOCUMENT`/`ASSET_UNAVAILABLE`, `504 GENERATION_TIMEOUT`, `507 PREVIEW_STORAGE_LIMIT` e `503 PREVIEW_UNAVAILABLE` com `requestId` nas rotas de criação. Não expor caminhos, SQL, dados de outro livro ou diagnóstico interno. Não há autenticação completa; o `401` futuro depende dela.

Rota de documento/asset usa token bearer e retorna somente HTML, CSS ou fontes allowlisted da sessão. Asset ausente, token inválido, expirado, revogado, arquivo desaparecido ou caminho não permitido resultam em `404` uniforme. Origem não permitida pode resultar em `403`, mas CORS/origin não substitui autorização. Estados no registry em memória incluem `CREATING`, `ACTIVE` e `EXPIRED`; revogação remove a entrada do registry depois de invalidar o token. Falha parcial limpa o diretório e não publica sessão.

### 12.3 Identidade imutável e ciclo de vida

Cada sessão referencia livro, hash canônico do conteúdo persistido/revisão capturada, snapshot do design resolvido (template/formato), versão do Publication Engine e SHA-256 do pacote completo servido. Versão de conteúdo deve identificar os valores persistidos usados, não apenas o estado da UI; quando não há revisão transacional única, calcular hash canônico dos metadados, seções ordenadas/IDs/conteúdo e design capturados. Alteração posterior cria novo preview; nunca sobrescreve HTML/CSS/assets de sessão existente.

Ciclo: autorizar livro → capturar revisão persistida/design → gerar pacote isolado → validar tamanho e digest → emitir token e sessão → servir allowlist local → renovação explícita exige nova autorização → revogar por ação explícita ou exclusão do livro → expirar por `expiresAt` verificado em cada requisição → remover diretório em cleanup. Decisões aprovadas pelo autor: TTL padrão configurável de 15 minutos; máximo configurável de três sessões por livro; máximo inicial configurável de 100 MB (100.000.000 bytes) por pacote; geração limitada a 60 segundos; limpeza periódica configurável a cada cinco minutos. A 6B.2 define `BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES`, padrão 1 GiB (1.073.741.824 bytes), validado entre 1 MiB e 10 GiB. Antes de reservar espaço, o serviço mede arquivos no diretório temporário; o registry reserva capacidade sincronamente para não permitir ultrapassagem em criações concorrentes. O limite por pacote continua aplicado.

Sessões em memória desaparecem ao reiniciar; na inicialização, o storage valida a raiz resolvida e remove diretórios reais com o prefixo e UUID exclusivos `session-{uuid}` que não estejam ativos, sem seguir symlinks. Prefixos desconhecidos e links permanecem intactos. Falhas de limpeza podem deixar resíduos, mas não reativam tokens; o sweep periódico remove diretórios inativos mais antigos que o TTL. Relógio injetável suporta expiração determinística; timer não é garantia de validade. Storage cheio ou arquivo ausente gera erro recuperável e recriação, não leitura fora da raiz. Estado/arquivo inconsistente nunca reativa sessão.

### 12.4 Autorização e threat model

O guard atual escolhe um único usuário por `BOOKMAKER_LOCAL_USER_EMAIL` (fallback local fixo) e filtra `Book.id` junto a `Book.ownerId`. É uma barreira de propriedade dentro da identidade local escolhida; não autentica a pessoa que fez a requisição e não prova isolamento entre usuários reais. A implementação futura deve integrar o provedor de autenticação à função central de acesso existente, sem cookie/token de usuário paralelo. Não declarar multiusuário isolado até haver usuários autenticados distintos e testes entre eles.

Token de sessão deve conter pelo menos 256 bits aleatórios criptográficos, ser bearer opaco, limitado ao livro/revisão/design e expirar. Quando persistido, guardar hash SHA-256, comparar com segurança e nunca registrar token em logs, traces, analytics ou mensagens. Restringir sessões simultâneas e possibilitar revogação. A URL bearer pode vazar por access logs, histórico e Referer: reduzir logs/redigir caminho, `Referrer-Policy: no-referrer`, não colocar token em query adicional nem refletir em erro. O Viewer local deve receber a URL de documento sem encaminhá-la a origem externa.

Aplicar allowlist de nomes de assets, rejeitar traversal, `%2e`, barras invertidas, caminhos absolutos e nomes do usuário; validar raiz e arquivo com `realpath`, contenção e arquivo regular, rejeitando symlinks que escapem da sessão. Assets arbitrários do livro só podem entrar pelo pacote editorial validado; URLs externas são proibidas. CORS controla leitura por navegador, não autorização. `Origin` é defesa adicional; `Referer` nunca é prova de acesso.

Headers base: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; CSP sem `default-src` amplo, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, scripts bloqueados para documento editorial, imagens/fontes/styles limitados ao próprio host e `frame-ancestors` restrito à aplicação/Viewer local aprovado. A política precisa permitir o iframe legítimo da integração. CORS apenas para origem exata do Viewer local com `Vary: Origin`; nunca `*` para credencial bearer.

### 12.5 Fidelidade, dependências e licença

Comparar o Viewer e PDF produzido do mesmo pacote/digest. Verificar geometria medida e dimensões físicas, número e ordem das páginas, texto/fluxo, fontes, imagens, sumário, numeração e quebras. Reaproveitar infraestrutura e fixtures da etapa 5D. Executar primeiro Classic Novel e Classic Horror em A4/A5, depois Modern Novel e os formatos 14 × 21 cm e 16 × 23 cm até completar, em etapas, a matriz de três templates por quatro formatos. A POC não executou essa matriz.

Tolerâncias iniciais propostas: dimensão física até 0,5 mm; contagem, ordem editorial e folios exatos quando versões/recursos são iguais; recursos e fontes esperados devem carregar. Comparação visual usa screenshots alinhados e métrica/limiar registrado, não pixel a pixel. Divergência de paginação é investigada por engine/versão, métricas/fontes, CSS e fixture mínima e documentada com páginas e impacto; qualquer exceção precisa de justificativa e aprovação, nunca ser normalizada silenciosamente.

MathJax e matemática ficam fora da 6B. Futuro spike compara MathJax local completo e MathML nativo, cobrindo Viewer e CLI, recursos/fontes e licença; rede externa bloqueada em teste para assegurar privacidade.

Viewer/Core Vivliostyle e componentes distribuídos estão sob AGPL-3.0. Empacotamento local, separação em processo, URL e iframe não garantem conformidade. Antes de distribuição, inventariar avisos/licenças, registrar versão e modificações e cumprir disponibilização de código correspondente quando aplicável; revisão jurídica antes de comercialização/distribuição aplicável.

### 12.6 Testes e divisão de entregas

Testar criação válida, livro inexistente/não proprietário, sessão expirada/revogada/token inválido, asset inexistente, traversal, origem recusada, concorrência/limites, temporário ausente, limpeza, reinício, tráfego externo zero, ausência de ExportJob, integridade/hash do pacote e duas revisões distintas do mesmo livro. Usar relógio controlável, sem espera real de cinco minutos. Testes de isolamento entre usuários aguardam autenticação real. Todos os testes de banco usam `_test`.

- **6B.0 — contrato, threat model e storage:** proposta de APIs, erros/estados, deployment, limites e autorização; módulos de referência `server/books/access.ts`, `server/exports/` e `publication-engine`. Testes são revisão de contratos/ameaças. Aceite: armazenamento local versus compartilhado e limites aprovados. Fora: código e autenticação.
- **6B.1 — serviço e pacote temporário:** serviço server-side e rotas; reutiliza package builder, resolvedor do design e renderer; sem ExportJob. Testa pacote real, hash, revisão persistida, falha parcial, limite e zero job. Aceite: preview e exportação compartilham HTML/CSS e pacote imutável. Fora: autosave/UI e sessões distribuídas.
- **6B.2 — sessão, autorização e lifecycle:** token, hash quando persistido, estados, TTL, revogação, limites, sweep, startup cleanup e proteção de assets. Testa todos os casos de segurança acima, com relógio falso. Aceite: nenhum acesso após expiração/revogação e limpeza recuperável. Fora: alegação multiusuário antes de auth.
- **6B.3 — geometria, fidelidade e CI:** métrica de páginas e comparação com PDF via 5D, matriz progressiva, bloqueio de rede e artefatos CI. Aceite: relatório por par testado, tolerâncias documentadas e gates aprovados. Fora: MathJax, 6C e etapas posteriores.

### 12.7 Registro de implementação 6B.1 — 11/12/2026

O autor aprovou modelo local single-process, contratos separados para storage/sessões, TTL 15 minutos, três sessões por livro, máximo de 100 MB por pacote, timeout de 60 segundos, sweep de cinco minutos e imutabilidade da revisão. A implementação captura conteúdo e design em transação `RepeatableRead`, resolve o design persistido, reutiliza `createPublicationPackage`, registra versão do Publication Engine, calcula hashes SHA-256 de conteúdo/design/pacote e mantém pacote em diretório isolado no filesystem local. APIs ficam em `POST /api/books/{id}/previews` e `GET /api/previews/{token}/document/{assetPath}`. Preview não cria ExportJob.

Os testes de integração verificam livro inexistente/alheio, revisão persistida, design resolvido, pacote/hash, tamanho, timeout, falha de geração, separação de diretórios e preservação do pacote após alteração do livro. Tokens são aleatórios de 256 bits e somente seus hashes ficam no registry em memória. Cada GET valida propriedade local, sessão ativa, TTL e allowlist de asset; caminhos fora do pacote são recusados. Isso não representa autenticação completa nem isolamento multiusuário.

**Limites de etapa:** imagens remotas são recusadas no preview até existir storage local de mídia; a UI do Viewer não foi integrada. Renovação, revogação e recuperação abrangente de sessões após restart ficam para 6B.2. O serviço preserva HTML/CSS/fonts do Publication Engine; não cria pipeline editorial paralelo.

Um ciclo completo `pnpm check` passou. Repetições de `pnpm test:flows` foram interrompidas por falha intermitente em `test-export-service.ts:129` (asserção preexistente de concorrência da fila observou zero jobs `RUNNING`); o teste/fila ficaram intactos. A sequência de dez execuções consecutivas exigida por `AGENTS.md` e CI remoto verde continuam pendentes; portanto 6B.1 ainda não está integralmente aceita. P1–P7, P11–P13 continuam pendentes.

**Verificação de fechamento adicional (11/12/2026):** `typecheck`, `lint`, `build` e `test:preview` passaram cada um em dez execuções consecutivas. `pnpm check` passou uma vez. O script `pnpm --filter @bookmaker/web test:preview:runtime` passou com servidor de produção `next start`, exercitando POST, HTML, CSS, fonte WOFF2, token inválido e expiração real configurada em 60 segundos para o teste. `origin/main` passou dez `pnpm test:flows` consecutivos sem reproduzir a falha em `test-export-service.ts:129`; na branch, uma sequência falhou na sétima execução nesse teste e a contagem foi reiniciada. O resultado da nova sequência e do CI será registrado antes de declarar a etapa concluída.

O máximo de três sessões por livro e o sweep periódico padrão de cinco minutos estão implementados e testados; o servidor também verifica TTL antes de cada leitura, sem depender do timer. O limite de 100 MB é por pacote. Não existe limite agregado de armazenamento temporário nesta entrega; adiado para 6B.2. A renovação, revogação explícita e recuperação abrangente após restart também permanecem em 6B.2.

**Atualização do gate local:** depois de duas sequências interrompidas na branch por `test-export-service.ts:129` (rodadas 7 e 9), uma nova sequência reiniciada passou em 10/10. O teste de exportação e a fila não foram alterados. A aprovação integral ainda depende do CI remoto.

### 12.8 Fechamento local da 6B.2 — 13/12/2026

Commit `7e28c9bbe2e3351de49d8d2cc96de59d4965ec22`, baseado em `1262071a067d3d59f32d0cac88150c4be536d9b4`. Node.js 24.24.0 e pnpm 9.15.9. `test:preview`, `test:preview:runtime`, `pnpm check` e `git diff --check` passaram; depois, `pnpm test:flows` concluiu 10/10 ciclos completos consecutivos, incluindo typecheck, lint, unitários, build, integração e E2E. Os testes de banco usaram somente bancos `_test`.

Uma execução anterior de `test-export-service.ts` permaneceu ativa por mais de 40 minutos antes do resultado de geração do PDF e foi interrompida. O teste isolado passou em `7e28c9b` e na worktree limpa de `main` (`ca03f00`); o código de exportação é comum, e o histórico também registra 10/10 flows na base. Não foi possível identificar a causa do hang nem demonstrar regressão da 6B.2; teste, fila e semântica de produção não foram alterados.

O GitHub Actions CI#17 passou em `1262071` na `main`; é evidência da base 6B.1, não da entrega 6B.2. O CI da 6B.2 continua pendente de Draft PR e de execução vinculada ao commit acima. Portanto, o estado é **verificada localmente; aceitação integral pendente de CI remoto**. Para o próximo passo, abrir `feat/preview-fidelity-6b3` somente a partir da `main` atualizada após merge e fechamento da 6B.2, seguindo matriz progressiva e critérios de fidelidade do item 12.5; nenhuma implementação 6B.3 foi iniciada.

### Atualização 6B.3 — comparador inicial

`packages/publication-engine/src/fidelity.ts` contém um comparador inicial de observações do Viewer e do PDF: verifica identidade de template/formato, dimensões por página com tolerância de 0,5 mm, quantidade de páginas, texto normalizado preservando ordem por página, conjunto de fontes observadas e identificadores das imagens efetivamente carregadas. Seu teste unitário verifica limites, conteúdo em ordem divergente, quebra de página e substituição tipográfica. Esta é apenas a primeira peça; sem captura real dos dois renderers e do mesmo pacote, não constitui evidência de fidelidade, nem substitui validação de margens, estrutura do sumário/folios, screenshots ou diff perceptual. A matriz de execução e os estados históricos estão registrados em ROADMAP.md.

### 12.9 Comparador de fidelidade Viewer/PDF — execução incremental 6B.3 (13/12/2026)

`packages/publication-engine/scripts/test-preview-fidelity.ts` cria uma fixture local com o builder de pacote existente, gera o PDF com o runner Vivliostyle 5D e serve o mesmo pacote ao Viewer 2.47.0 em loopback. A revisão e o SHA-256 do pacote são verificados antes e depois das medições; o PDF é identificado por hash separado. O relatório registra hashes dos arquivos de entrada, ID da publicação, template/formato, configuração, versões e métricas completas por página.

Métricas atuais: número de páginas; largura/altura em milímetros (0,5 mm); texto e ordem por página; posição/caixa de páginas e elementos de texto no DOM do Viewer; fontes carregadas no Viewer e incorporadas no PDF; imagens decodificadas no Viewer e operadores de pintura de imagem no PDF; e correspondência de entradas do sumário e fólios impressos entre Viewer e PDF. `pdf-validation.ts` fornece também a ordem de capítulos, destino do sumário e fólios impressos no PDF. O texto preserva caixa e acentos; a comparação normaliza espaços de apresentação, leaders longos, numeração gerada da lista de sumário (exigindo sequência de leaders para não atingir números do texto editorial) e prefixos numéricos gerados para notas de rodapé parametrizadas. O relatório conserva o texto bruto dos dois renderers.

Screenshots por página são produzidos para o Viewer (após `document.fonts.ready`, decodificação de imagens e estabilização de quadros) e para uma rasterização local do PDF.js. O artifact inclui diff por página, `summary.json`, `summary.md` e métricas visuais calibradas (`changedPixelRatio`, `significantChangedRatio` com `Δ RGB > 32`, `meanAbsoluteChannelError`, `foregroundIntersectionOverUnion`, `dilatedForegroundMinRecallR1` e `dilatedForegroundMinRecallR2`). A classificação visual (`antialiasing-e-rasterizacao`, `alerta-composicao-ou-quebra`, `divergencia-estrutural`) foi calibrada por repetições intra-renderer e perturbações controladas via `test:fidelity:calibrate`, permanecendo como diagnóstico sem gate automático por percentual de pixels. O mecanismo bloqueia requests que não sejam do mesmo loopback e falha se observar qualquer solicitação externa.

Cobertura: `classic-novel/A4` (5 páginas) e `classic-horror/A5` (7 páginas, incluindo epígrafe, três capítulos, lista, citação, nota de rodapé e imagem com `filter: grayscale(1)`) comparados ponta a ponta sobre pacotes imutáveis; critérios de identidade, geometria, conteúdo/ordem, fonte, imagem, sumário e fólios passaram nos dois pares. Visual coletado como diagnóstico calibrado. Os outros dez pares permanecem pendentes. Relatórios, PDFs, `summary.json`, `summary.md` e PNGs são gravados em `artifacts/preview-fidelity/` (inclusive quando há falha) e publicados pelo workflow de CI com retenção de 14 dias.
