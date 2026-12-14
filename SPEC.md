# Bookmaker — visão e requisitos do produto

Este documento descreve a visão aprovada e as diretrizes para a evolução do Bookmaker, uma plataforma local de autoria e publicação. O produto atende diferentes domínios editoriais. A implementação deve continuar incremental, com critérios verificáveis e sem transformar candidatos de longo prazo em escopo automático do próximo sprint.

## 1. Estado dos requisitos

- **Existente**: comportamento confirmado no código atual; não implica que toda a visão correspondente esteja completa.
- **Aprovado para implementação futura**: direção deste produto a ser entregue nas etapas do ROADMAP.
- **Em avaliação**: hipótese que requer spike, decisão do autor ou revisão antes de virar compromisso de implementação.

Este documento substitui requisitos antigos incompatíveis, em especial a suposição de que toda publicação é um livro de ficção e a ideia de carregar toda configuração de publicação na página do projeto.

## 2. Visão e princípios

O autor deve poder criar um documento estruturado, escrever em um editor adequado ao seu domínio, escolher como publicá-lo, conferir o resultado paginado e exportar arquivos portáveis. O formato físico é independente da natureza do documento e do estilo visual.

Princípios aprovados:

1. O significado e os dados do documento sobrevivem à troca de template.
2. Perfil de publicação e template são conceitos independentes.
3. O editor prioriza escrita; organização, diagramação, conferência e publicação têm espaços reconhecíveis.
4. Dados externos são validados por schemas versionados e allowlists. Manifestos e perfis não executam JavaScript arbitrário.
5. O núcleo segue local-first, sem serviço pago obrigatório. Exportações usam entrada congelada e ferramentas de publicação com versão controlada.
6. Legados permanecem legíveis e recuperáveis durante migrações graduais.

## 3. Perfil de publicação e template

### 3.1 Perfil de publicação — aprovado para implementação futura

Um `Publication Profile` define a natureza e o contrato semântico do documento: estrutura, objetos e tipos de seção permitidos, hierarquia, campos obrigatórios/opcionais, regras de ordenação, validações, extensões de editor habilitadas e ferramentas contextuais. Um perfil não define tipografia nem CSS.

Perfis iniciais, por prioridade e viabilidade:

| Prioridade | Perfil | Avaliação |
|---|---|---|
| Primeiro | Romance e ficção | Viável no início: migra a estrutura atual com baixo custo e fornece regressão direta para legado. |
| Segundo | Relatório técnico | Escopo mínimo viável de seções, avisos, procedimentos, código e tabelas; reutiliza blocos seguros sem prometer suíte normativa. |
| Terceiro | Manual técnico | Viável após procedimentos, avisos, listas/checklists, código e referências cruzadas básicas. |
| Quarto | Artigo científico | Viável em fatias; metadados, resumo/abstract, palavras-chave, autores/afiliações, bibliografia estruturada, figuras/tabelas e estilo de citação são pré-requisitos. |
| Quinto | Livro acadêmico ou didático | Depende de artigos, referências, figuras/tabelas e objetos pedagógicos; dividir em núcleo didático e extensões. |
| Sexto | Dissertação e tese | Alto custo de regras institucionais variáveis, folhas obrigatórias, hierarquias, citações e conformidade; começar por um perfil configurável, sem prometer conformidade universal. |

Essa ordem é uma recomendação de produto, não uma declaração de implementação. Cada perfil precisa de escopo mínimo, exemplos e critérios próprios antes de iniciar.

### 3.2 Template — aprovado para implementação futura

Um template define apresentação: tipografia, composição, margens, paginação, cabeçalhos/rodapés, folios, títulos, tabelas/figuras e páginas especiais. Deve declarar explicitamente os perfis compatíveis e os componentes semânticos que consegue apresentar, incluindo capacidades e versão de contrato. A declaração precisa ser comparada a requisitos verificáveis do perfil, não ao nome ou categoria comercial do template.

O livro armazena separadamente `profileId`/versão e a identidade/versão do template, formato físico global e ajustes do autor. O design resolvido pode ser congelado como snapshot para exportação; não substitui a identidade do perfil nem os dados semânticos. Uma combinação recomendada de início pode selecionar perfil e template juntos, mantendo IDs independentes.

Matriz inicial proposta (a preencher com capacidades do catálogo; compatibilidade não é inferida pelo nome):

| Perfil | Template romance | Template acadêmico | Template técnico |
|---|---|---|---|
| Romance/ficção | Compatível se renderizar capítulos/partes, abertura, epígrafe, separador, dedicatória e páginas especiais requeridas. | Não presumir. | Não presumir. |
| Artigo científico | Não presumir. | Compatível se cobrir autores/afiliações, resumo bilíngue conforme configuração, palavras-chave, citações/referências, figuras/tabelas e hierarquia exigida. | Compatível somente se cumprir o mesmo contrato científico declarado. |
| Dissertação/tese | Não presumir. | Candidato; precisa cobrir front matter institucional, hierarquia, referências, apêndices e regras selecionadas. | Não presumir. |
| Livro acadêmico/didático | Não presumir. | Candidato; precisa cobrir capítulos, objetivos/caixas pedagógicas, imagens, tabelas, referências e índice quando habilitado. | Candidato com verificação dos objetos didáticos requeridos. |
| Relatório técnico | Não presumir. | Candidato se cobrir metadados, resumo, resultados, tabelas/figuras e referências exigidos. | Compatível se renderizar avisos, procedimentos, tabelas e código. |
| Manual técnico | Não presumir. | Não presumir. | Compatível se renderizar procedimentos numerados, advertências, comandos, código, diagramas e checklists. |

Estados de matriz: compatível verificado, incompatível e não verificado. Uma combinação não verificada não pode ser apresentada como recomendada; preflight também verifica capacidades efetivamente disponíveis.

Fluxo conceitual de publicação:

```mermaid
flowchart LR
  Profile[Perfil e regras semânticas] --> Registry[Registry confiável de objetos]
  Registry --> Editor[Extensões e ferramentas do editor]
  Registry --> Engine[Publication Engine: validar e renderizar]
  Content[Conteúdo semântico do livro] --> Engine
  Design[Design do livro: ajustes e snapshot] --> Engine
  Template[Template versionado e compatível] --> Design
  Exceptions[Exceções locais e Page Masters] --> Design
  Engine --> HTML[HTML semântico]
  HTML --> Viewer[Preview paginado]
  HTML --> PDF[PDF Vivliostyle]
```

Perfil seleciona contratos e validadores; registry fornece implementações confiáveis. Template oferece apresentação para capacidades declaradas. Design agrega template/versão, formato físico global e overrides, resolvendo em snapshot. Conteúdo mantém semântica. O mesmo Publication Engine alimenta Viewer e exportação e recebe uma entrada congelada com versões necessárias para reprodutibilidade.

## 4. Conteúdo e catálogo de objetos editoriais

### 4.1 Direção aprovada

Evoluir da enumeração central de tipos para um registry declarativo confiável. O documento canônico deve representar objetos semânticos com identificador estável, tipo/versão, atributos validados, conteúdo, regras de inserção/ordenação, compatibilidade de perfil e representação serializada portável. O registry resolve schema e renderer instalados pela aplicação; dados do livro podem referenciar apenas IDs permitidos.

Cada objeto suportado poderá declarar schema Zod versionado, extensão Tiptap específica, comando/componente contextual, renderer HTML semântico, validações de perfil e chaves de aparência consumidas pelo template. Extensões são código confiável empacotado pelo aplicativo, selecionado por registry allowlisted. Perfil e template declarativos nunca fornecem código executável. Templates podem oferecer componentes/capacidades; não definem a semântica nem descartam conteúdo desconhecido silenciosamente.

Catálogo candidato por domínio: ficção (parte, capítulo, cena, separador, epígrafe, dedicatória, epílogo); acadêmico (resumo/abstract, palavras-chave, autoria/afiliação, citação/referência, figura, tabela, equação, teorema/demonstração, algoritmo, apêndice); técnico (procedimento, advertência/aviso, exemplo, código/comando, diagrama, checklist, tabela técnica). O roadmap entrega subconjuntos por valor e dependência.

### 4.2 Compatibilidade e evolução do legado

Migração gradual obrigatória: manter leitura tolerante dos tipos atuais, mapear `SectionType` para IDs estáveis de registry, preservar IDs, títulos, posições e conteúdo JSON, emitir relatório de conversões/perdas e manter snapshots restauráveis. Escritas novas só usam tipos habilitados no perfil. Conversores são versionados e idempotentes; não apagar campos ou nós desconhecidos sem preservação recuperável. Só propor mudança de banco quando o formato serializado e a necessidade de consulta justificarem; novos tipos não devem exigir migration por tipo.

A compatibilidade precisa incluir snapshots, autosave, restauração, importação, exportação congelada e documentos antigos, não apenas a leitura do editor. O HTML de saída usa tags/roles semânticos allowlisted e texto/atributos escapados.

### 4.3 Tipos próprios do usuário — em avaliação

Não é requisito inicial. Antes de permitir definições de usuário, avaliar linguagem declarativa restrita, limites de complexidade, validação, renderers genéricos, versionamento, acessibilidade, portabilidade, importação maliciosa e interoperabilidade. Sem JavaScript/HTML/CSS arbitrário ou plugins no processo principal.

## 5. Editor e organização do projeto

Manter Tiptap/ProseMirror como núcleo. Um registry de extensões confiáveis habilita por perfil recursos de texto, tabelas estruturadas, equações, citações/referências, figuras/legendas, blocos científicos, algoritmos, código e inserção contextual. Não carregar extensão indiscriminadamente: declarar dependências e compatibilidade e testar round-trip JSON → editor → JSON → HTML/publicação.

Experiência aprovada, agrupada em cinco destinos principais para evitar navegação excessiva:

1. **Visão geral**: título/autor, progresso, atividade recente e ações frequentes.
2. **Manuscrito**: estrutura, seções, editor, histórico/snapshots; editor com área de escrita dominante.
3. **Diagramação**: perfil, template compatível, formato global, design geral, exceções locais, perfis de página e catálogo habilitado de objetos.
4. **Prévia e publicação**: navegação paginada, validação/preflight, histórico de exportações e download. A prévia usa composição real.
5. **Detalhes do projeto**: metadados bibliográficos, autor, idioma, descrição, capa e dados do projeto.

Prévia e publicação podem compartilhar uma área com abas, mantendo navegação direta entre conferência, problemas e exportação. Não repetir exportações/configurações em várias páginas nem sobrecarregar a visão geral. A separação projeto/editor já existe; a página atual do projeto ainda reúne formulário de metadados, seletor/preview de design, exportações e estrutura, e servirá como origem para esta reorganização.

## 6. Personalização, herança e paginação

### 6.1 Cascata aprovada para planejamento

Escopos: padrões versionados do template → configurações gerais do livro → exceções por seção/capítulo → exceção por objeto editorial somente quando a semântica e o renderer tornam isso apropriado. Para propriedades com escopo, o valor pode ser `inherit` ou um override explícito `enabled`/`disabled`/valor. A UI expõe “Herdar do padrão”, “Sobrescrever e ativar”, “Sobrescrever e desativar” e “Restaurar padrão”; ausência de override difere de `false`.

Resolver puro, schema versionado, valores limitados e snapshot auditável. Uma exceção só vale no escopo escolhido. Preflight avisa sobre overrides não suportados pelo template. Formato físico continua global na primeira versão; margens/composição locais não alteram dimensões físicas.

Configurações planejadas incluem capitular; cabeçalho/rodapé; fólio; alinhamento e espaçamento de títulos; margens dentro dos limites de segurança; abertura de capítulo/parte; quebras; aparência de objeto. A resolução atual cobre apenas formato, margens e tipografia no resolver; a interface só seleciona template e formato, e ainda não expõe esses overrides.

### 6.2 Page Masters e fólio

Planejar catálogo declarativo de mestres: página comum, abertura de capítulo/parte, rosto, página em branco, referências e anexos. Cada mestre pode especificar cabeçalho, rodapé, visibilidade do fólio, continuidade da contagem, reinício permitido, margens/posições/alinhamento e sequência/quebra.

Manter conceitos distintos: (a) número impresso visível; (b) contador lógico da publicação; (c) reinício de numeração conforme regra explícita; (d) página física ocupada. Ocultar fólio não altera contador nem deslocamento físico. Quebras de página par/ímpar podem inserir página física em branco, preservando contagem. Testes de PDF devem verificar cada dimensão independentemente. Limites reais do Vivliostyle são confirmados por spike antes de contrato definitivo.

## 7. Templates, versão e segurança

Templates oficiais são somente leitura. Autor pode duplicar, ajustar cópia própria, salvar design atual como novo template e exportar/importar pacote portável. Pacote tem manifesto validado, conteúdo declarativo, versões de schema/template, recursos/fonte licenciados e checksums. Nenhuma alteração compartilhada modifica livro existente: livro guarda identidade/versão e snapshot resolvido; atualização é explícita, com preview/diff e rollback.

Templates declaram perfis e capacidades de renderização. Manifestos desconhecidos/revisões futuras são rejeitados ou mantidos em importação como dados inertes para revisão; nunca executados. CSS é gerado a partir de valores validados. CSS avançado manual permanece em avaliação separada e não deve comprometer isolamento/portabilidade.

## 8. Experiências editoriais e capacidades adicionais

### 8.1 Artigos científicos — futuro aprovado, entregas graduais

Mínimo de perfil: título, autores e afiliações, resumo/abstract, palavras-chave, hierarquia configurável, citação ligada a registro bibliográfico, referências, figuras e tabelas com legendas/descrição. Normas (ABNT/APA/IEEE/estilo de periódico) são presets versionados e configuráveis; não prometer certificação universal. Equações numeradas, referências cruzadas, teoremas, demonstrações e algoritmos entram em etapas próprias após protótipo de serialização, acessibilidade e PDF.

### 8.2 Bibliografia — direção recomendada, tecnologia em avaliação

Modelo bibliográfico estruturado com IDs estáveis, autores, datas, tipo e campos específicos; citações do documento vinculam registros, referências não usadas e registros sem citação são detectáveis. Planejar gerenciador bibliográfico, busca, edição, importação/exportação BibTeX e RIS e estilos selecionáveis. Avaliar CSL e `citeproc-js` por cobertura, manutenção, licenças, saída HTML/locale e compatibilidade de PDF antes da adoção. Campo livre de referências não substitui dados estruturados.

### 8.3 Matemática e ciência — tecnologia em avaliação

Prototipar KaTeX versus MathJax, armazenamento da fonte da equação, modo inline/bloco, numeração, âncoras e referências cruzadas. Avaliar tabelas semânticas e estruturas científicas. Validar acessibilidade e equivalência em Vivliostyle Viewer e PDF final; aparência no navegador sozinha não prova suporte de publicação.

### 8.4 Arquivos e mídia — futuro aprovado

Biblioteca local por livro: upload, armazenamento seguro, thumbnails, metadados, descrição alternativa, reutilização e processamento de imagens. Validar MIME real, dimensões, tamanho, nome aleatório/path-safe, limites de pixel e remoção de metadados quando aplicável; processamento não deve executar conteúdo ativo. Sem armazenamento pago/externo obrigatório. Evitar URL remota como única representação de mídia para portabilidade.

### 8.5 Preflight editorial — futuro aprovado

Relatório separa erros bloqueantes, avisos e recomendações. Regras incluem seções vazias, hierarquia de títulos, citações/referências órfãs, imagens sem alt, tabelas sem legenda, objeto incompatível, fonte ausente, overflow/quebras e convenções editoriais selecionadas. Cada regra identifica objeto/local e ação possível. Perfil define regras sem poder executar código. Não bloquear exportação por recomendação opcional.

### 8.6 Produtividade — candidatos priorizados no ROADMAP

Buscar global, atalhos configuráveis, paleta de comandos, comparação de snapshots, marcos editoriais, backup portátil, EPUB 3 e intercâmbio estruturado são candidatos distintos. Backup/portabilidade e busca precedem colaboração; comparação precisa respeitar estrutura semântica.

### 8.7 Candidatas sem prioridade imediata

Colaboração em tempo real, sincronização Git, plugins externos isolados e assistência opcional por IA não integram as próximas entregas. Antes de colaboração, definir identidade/autenticação, propriedade, autorização, concorrência, resolução de conflitos e sincronização. O aplicativo atualmente usa usuário local e não possui autenticação completa. IA nunca é dependência do núcleo; plugins precisariam de sandbox e contrato de capacidade.

## 9. Stack e restrições

**Existente no repositório:** Next.js/React/TypeScript, Tiptap/ProseMirror, PostgreSQL/Prisma, Zod, pnpm, Vivliostyle CLI externo fixado e CSS gerado por manifestos; testes Vitest/Playwright e validação de PDF já existente. O schema atual usa enum Prisma de seção e conteúdo Tiptap com allowlist central.

**Direção recomendada:** manter essa stack e o monólito modular; schemas/registry no pacote portável, contratos de perfil/template versionados, extensões de editor confiáveis e Publication Engine puro/semântico com CSS paginado. Fazer spikes pequenos para tabelas, citações, matemática, imagens e EPUB. Evitar pacote abstrato antes de existir consumidor real.

**Não decidido:** citeproc-js/CSL, KaTeX/MathJax, conversores DOCX/ODT/PDF, codecs/processamento de imagens, biblioteca de atalhos e solução de plugins. Avaliar manutenção, licença, segurança, acessibilidade, Node 24, saída impressa e custo operacional antes de adicionar dependência. Nenhum serviço pago obrigatório.

## 10. Portabilidade, qualidade e critérios globais

Um pacote de livro deve poder transportar metadados, perfil/versão, objetos semânticos, mídia local, template/versão identificados, ajustes e snapshots necessários sem caminhos absolutos locais. Importar em versão sem renderer conhecido preserva dados em modo recuperável e relata incompatibilidade; nunca descarta conteúdo silenciosamente. Exportações registram hash/versão de conteúdo, perfil e versão de template, formato e resultado.

Critérios de aceitação transversais: troca de template preserva o documento JSON e IDs de objetos; compatibilidade é verificada contra capacidades; documentos antigos abrem e podem ser restaurados; HTML é semântico e sanitizado; preview e PDF compartilham entrada/composição; a UI diferencia herança de override; testes de publicação usam PDF real para paginação/folios/formatos; importação apresenta revisão antes de gravar; todas as escritas de teste usam banco `_test`. Verificações e estado do CI são registrados conforme AGENTS.md.

## 11. Fora do próximo sprint

Não são escopo automático: colaboração, Git sync, plugin arbitrário, IA, CSS livre, conjunto completo de normas acadêmicas, compatibilidade universal com instituições/periódicos, OCR de PDF ou criação de objetos executáveis pelo usuário. Cada item requer proposta, análise e aprovação separadas.

O plano de entrega, prioridades, dependências e critérios por etapa está em [ROADMAP.md](ROADMAP.md); decisões pendentes estão em [docs/decisions.md](docs/decisions.md).

## 12. Etapa 6B — Serviço de Preview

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
