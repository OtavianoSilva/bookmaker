# Decisões de arquitetura

> **Autoridade vigente:** o [registro de 29/12/2026](#registro-de-decisões-de-29122026) prevalece sobre textos anteriores deste arquivo que o contradigam. Os textos antigos foram preservados como histórico.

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

## Registro de decisões de 29/12/2026

Decididas por Otaviano Silva. Os números D1–D25 são os desta rodada e não se confundem com D-1 a D-10 da B2.2. “Decidido” não significa implementado.

### Produto, licença e equipe

| ID | Decisão | Estado |
|---|---|---|
| D1 | O sistema roda online. Quem entra com GitHub salva no GitHub; sem login, ou se o GitHub falhar, o trabalho fica no navegador (no segundo caso, marcado como não sincronizado). Os dois modos fazem parte do MVP; o armazenamento no navegador é construído primeiro. | Decidido |
| D2 | Licença AGPL-3.0. Arquivo `LICENSE` criado; o inventário de dependências ainda está pendente. | Decidido |
| D3 | Programador A: Otaviano Silva. Programador B: Lucas Nogueira. Armazenamento e banco: Otaviano Silva. | Decidido |
| D4 | Importar DOCX, depois TXT e Markdown, e permitir colar texto. ODT depois; PDF fora do MVP. | Decidido |
| D7 | Foco em ficção, com vários templates de estilo. Perfil separado de template (P1) e compatibilidade formal (P3) ficam adiados. | Decidido |

### Documento, templates e editor

- **D5 — formato do livro:** salvar o texto como HTML com tags simples (parágrafo, títulos, citação, lista etc.). Os templates definem o restante. Os 12 `SectionType` fixos serão removidos. Condições de implementação: converter os livros e snapshots existentes, sem perda, antes de remover os tipos; validar o HTML por allowlist.
- **D6 — tipos de objeto:** os objetos disponíveis dependem do template e do livro, declarados como dados, sem código. Substitui a lista fixa (direção de P2 e P7).
- **D8 — templates:** são escritos em CSS, com um catálogo que descreve os objetos (nome, natureza, classe, presença no menu e no sumário). Usuários podem importar templates. Todo template passa por avaliação de segurança e de possibilidade de uso por outras pessoas e pode ser disponibilizado numa “loja de templates”. Substitui parcialmente a decisão 1 (CSS do usuário deixa de ser apenas futuro) e define a direção de P6.
- **D9 — herança:** ajustes em template e livro (confirma P4 nesse alcance). Páginas mestras (P5) somente após teste técnico no Vivliostyle.
- **D10 — notas:** além das notas de rodapé, implementar notas no fim do capítulo ou em seção especial no fim do livro (responde P16). Matemática fica fora por enquanto, mas no horizonte (P13).
- **D11 — imagens:** upload local e verificação de qualidade para impressão. Calcular os pontos por polegada no tamanho impresso e avisar abaixo de 300, sem bloquear.
- **D12 — edição de notas:** na coluna lateral de notas, por um botão na própria nota, editando o conteúdo na mesma caixa.
- **D13 — alinhamento:** o parágrafo segue o template; o usuário pode alterar localmente. Exceção por parágrafo aos limites de D9.
- **D14 — hifenização:** ligada por padrão no texto justificado em português; o template pode desligar. Validar antes no renderizador.
- **D15 — sumário:** inclui os níveis e objetos que o template definir (parte, capítulo, subcapítulo etc.). Altera a decisão 3, que listava só capítulos.

### Armazenamento, operação e manutenção

| ID | Decisão |
|---|---|
| D16 | Armazenamento no navegador em IndexedDB, com baixar e reabrir uma cópia do livro. |
| D17 | O PostgreSQL guarda contas, fila de PDFs e cópias temporárias com prazo de exclusão. A loja de templates (D8) exigirá também persistir os templates compartilhados. |
| D18 | PDF e prévia são gerados no servidor, com limites de tamanho e uso e exclusão automática. |
| D19 | Lançar com uma única instância de servidor. |
| D20 | Login por GitHub App. Validar o fluxo num protótipo. |
| D21 | Um repositório escolhido pelo usuário, com uma pasta por livro. |
| D22 | Login depois de escrever: copiar para o GitHub com confirmação, mantendo o original. Logout: manter a cópia do navegador e avisar; em computador compartilhado, oferecer apagar. Edição em dois dispositivos: guardar as duas versões e deixar a pessoa escolher. |
| D23 | O teste de fidelidade reprova se mudar tamanho da página, número de páginas ou texto de cada página. Diferenças visuais geram só aviso. |
| D24 | Nunca apagar versões manuais sem consentimento; manter as últimas 30 versões automáticas protegidas por livro. |

### Complementos decididos (29/12/2026)

- **D5/D6 — marcação:** o tipo do objeto é indicado no HTML por `data-object` (por exemplo, `<div data-object="carta">`). A aparência fica no template.
- **D6/D8 — troca de template:** objeto não definido no novo template usa o estilo de parágrafo padrão. Conteúdo e marcação são preservados.
- **D8 — loja:** faz parte do primeiro lançamento, como forma de encontrar templates; inicialmente gratuita; templates compartilhados sob a licença do projeto (AGPL-3.0). Não há curadoria de conteúdo. A avaliação de segurança e funcionamento continua obrigatória.
- **D10 — notas de fim:** o template define o padrão e o livro pode mudar.
- **D25 — protótipo `poc-preview-6a`:** manter o código, sem uso (desativado por padrão).

### A especificar

Login para publicar na loja, fontes próprias em templates importados, retirada de templates publicados, limites e prazos. Ver o [ROADMAP](../ROADMAP.md).

## Propostas arquiteturais pendentes de aprovação do autor

As propostas abaixo não são Accepted e não autorizam implementação. Preservam as decisões aceitas anteriores; quando aprovada uma proposta conflitante, registrar a decisão explícita e o plano de compatibilidade antes de alterar código/schema.

### P1. Perfil de publicação separado de template — pendente

**Proposta:** introduzir identidade/versionamento independente para o contrato semântico do documento (Publication Profile) e para sua apresentação (Template). Livro referencia ambos; templates declaram perfis e capacidades sem inferir compatibilidade pelo nome. Presets iniciais podem selecionar um par recomendado sem fundir IDs/dados.

**Conflito/ponto de atenção:** a seleção atual `BookDesignSelection` contém apenas `templateId` e `formatId`; não há profileId. A decisão 1 atual trata templates estruturados, mas não perfis. Ampliar o design resolvido não deve converter o perfil em opção visual.

### P2. Registry extensível de objetos semânticos — pendente

**Proposta:** registry de aplicação allowlisted conecta IDs/versões de objetos a schemas Zod, extensões Tiptap confiáveis, inserção contextual, regras, HTML semântico e capacidades de perfil/template. Novos tipos não devem demandar enum no banco nem condicionais duplicadas no Publication Engine. Manifestos/perfis fornecem dados declarativos e nunca JS/HTML/CSS executável. Avaliar conteúdo tipado em JSON/IR e schema versionado antes de fixar serialização.

**Conflito/ponto de atenção:** `SectionType` Prisma e enums Zod, `EDITOR_NODE_NAMES`, `EDITOR_MARK_NAMES` e switches de renderer são allowlists fixas. A política de segurança atual deve permanecer; extensibilidade é de catálogo de código confiável, não execução de definição do usuário. Decisão 5 distingue nota editorial e nota impressa; manter essa semântica no registry.

### P3. Compatibilidade de templates verificável — pendente

**Proposta:** manifesto versionado declara perfis suportados, objetos/componentes renderizados e capacidades/requisitos; matriz calcula estados verificados/incompatíveis/não verificados. Uma combinação só é oferecida como compatível após fixtures e renderização validarem requisitos do perfil.

**Conflito/ponto de atenção:** manifesto atual só lista formatos, tipografia e margens; não inferir retroativamente suporte acadêmico/técnico dos templates oficiais. A compatibilidade física de formato continua independente da compatibilidade semântica.

### P4. Cascata de customização e exceções locais — aprovada (P19, 2026-12-15)

**Proposta:** herança template → livro → seção/capítulo → objeto editorial quando apropriado. Campo override distingue `inherit` de override explícito ativo/inativo/valor; UI permite restaurar padrão. Resolver puro e snapshot versionado. Formato físico permanece propriedade global na primeira versão.

**Conflito/ponto de atenção:** decisão 2 define precedência template < livro < seção, mas hoje só formato/margens/tipografia são aceitos e não há persistência/API/UI de ajuste de seção. A proposta amplia escopos sem invalidar aquela precedência; overrides por objeto são camada opcional a aprovar. Não representar boolean `false` como ausência de override.

### P19. Diagramação totalmente editável pelo usuário — aprovada (2026-12-15)

**Decisão:** todo controle viável da diagramação deve ser editável pelo usuário; valor definido pelo usuário prevalece sobre o valor herdado.

- Precedência: template < livro < seção/capítulo < objeto editorial.
- Ausência significa herdar; `false` e `0` são escolhas explícitas.
- Troca de template/formato ou atualização de CSS de template não apaga nem sobrepõe escolhas do usuário. CSS do tema não vence override por especificidade ou ordem.
- Mudança no livro não altera seção/capítulo que já tenha valor próprio na propriedade.
- Se template/formato não suportar um valor, preservar o valor e avisar o usuário; nunca ajustar ou descartar silenciosamente.
- Toda propriedade oferece Restaurar padrão por item e por nível.
- Edição limitada a controles tipados/allowlists; sem CSS, HTML ou JavaScript livre.
- Formato físico continua global no livro.
- Fontes ficam restritas às famílias empacotadas nesta tarefa.
- Aprova P4 e autoriza P5, condicionado ao spike da Fase D.

P1–P3, P6, P7, P11–P13 continuam pendentes. P16 permanece pendente.

### P5. Page Masters e modelo de fólio — pendente

**Proposta:** mestres declarativos para página comum, rosto, abertura de capítulo/parte, referências e anexos definem cabeçalhos/rodapés, visibilidade de fólio, continuidade, reinício permitido, margens/posições e sequência/quebra. Distinguir número impresso, contador lógico, reinício e página física ocupada.

**Conflito/ponto de atenção:** regras CSS atuais incluem numeração e páginas nomeadas estáticas, e notas de decisão não especificam mestres. Confirmar capacidades do Vivliostyle antes de aprovar contrato. Ocultar número não reinicia contador; página em branco física continua contando conforme regra explícita.

### P6. Identidade/versionamento e snapshot de template — pendente

**Proposta:** template oficial read-only; autor duplica, ajusta cópia, salva design como template e exporta pacote validado. Livro fixa templateId/versão e snapshot de design; atualização a nova versão é explícita, apresenta comparação e permite rollback. Perfil também tem versão independente. Pacotes têm schema, recursos/licenças e checksums.

**Conflito/ponto de atenção:** decisões 2 e 8 já evitam reformatação silenciosa usando design resolvido armazenado; a proposta preserva e amplia esse princípio. Definir retenção/migração de CSS/fontes, compatibilidade de snapshot e associação do template customizado ao livro. Não reinterpretar resolução de snapshot v1 como aprovação de atualizações automáticas.

### P7. Migração gradual dos tipos editoriais atuais — pendente

**Proposta:** mapear doze `SectionType` e nós/marcas atuais a IDs estáveis, mantendo leitor tolerante, IDs, posição, texto e snapshots; adicionar conversores idempotentes/versionados, relatório e rollback. Escrita passa a validar perfil/registry somente depois de compatibilidade comprovada. Novos tipos não exigem enum/migration por objeto; migrações de banco continuam possíveis quando justificadas pelo modelo/consulta.

**Conflito/ponto de atenção:** decisão 5 trata notas editoriais fora do PDF e decisão 3 trata rosto/sumário como gerados; preservar essas distinções na representação semântica. O normalizador atual preserva texto desconhecido, mas pode remover atributos desconhecidos; propor retenção recuperável antes de elevar a regra para objetos estruturados. Decisão 7 congela a entrada da exportação: exportações em fila devem guardar versão de perfil, registry/renderers e template necessários para reproduzir o pacote.

### Perguntas para aprovação

1. Aprovar separação de perfil/template e iniciar o primeiro contrato pela ficção, preservando os templates atuais sem declarar capacidades ainda não verificadas?
2. Aprovar registry extensível apenas para tipos de código confiável do aplicativo como direção inicial, deixando tipos definidos pelo usuário em avaliação?
3. Aprovar a sequência proposta de Page Masters e herança, incluindo formato físico global e semântica explícita de fólio?
4. Aprovar versão imutável de template/perfil por livro e pacote de template duplicável como requisito futuro?
5. Aprovar o relatório/migração idempotente como gate obrigatório antes de novas escritas por perfil?

## Decisões e propostas da Etapa 6B

P8–P10 abaixo foram aprovadas em 11/12/2026 e autorizam somente a implementação incremental 6B.1. P11–P13 continuam propostas pendentes. Isso não altera nem aprova P1–P7 acima. Detalhes e critérios estão em `ROADMAP.md` e `SPEC.md`.

### P8. Implantação do serviço de preview — aprovada (2026-12-11)

**Decisão:** implantação inicial em instância única local, dentro do Next.js, PostgreSQL atual e filesystem temporário local. Separar os contratos de armazenamento e registro de sessão das implementações concretas. Não implementar infraestrutura distribuída nesta etapa; deployment compartilhado/serverless permanece bloqueado até autenticação real, armazenamento compartilhado e controle centralizado de sessões. Não adicionar Redis, S3 ou serviço pago sem necessidade comprovada. Preview não cria `ExportJob`.

**Implementação:** armazenamento de pacote em filesystem local e registry de sessão em memória, ambos atrás de interfaces. Reinício invalida as sessões; limpeza de órfãos e lifecycle expandido permanecem em 6B.2.

### P9. Pacote editorial único e identidade imutável — aprovada (2026-12-11)

**Decisão:** preview e PDF consomem o Publication Engine, resolvedor de design e builder de pacote existentes; preview não participa da fila de exportação. Cada sessão fixa livro, revisão persistida, template, formato, design resolvido, versão do engine e digest dos arquivos. Mudança posterior cria outro pacote; conteúdo de interface ainda não salvo não integra a 6B.1.

**Implementação:** captura em transação `RepeatableRead`; hashes canônicos separam revisão de conteúdo e design e os combinam com a versão do Publication Engine para `revisionIdentity`. Hash SHA-256 separado cobre arquivos em ordem determinística. POC 6A permanece inalterada.

### P10. Sessão bearer e limites operacionais — aprovada (2026-12-11)

**Decisão:** TTL padrão configurável de 15 minutos; máximo configurável de três sessões simultâneas por livro; pacote máximo inicial configurável de 100 MB (100.000.000 bytes); geração limitada a 60 segundos; sweep periódico padrão de cinco minutos; renovação explícita exige autorização. Expiração é conferida no servidor a cada acesso, independente da limpeza. Tokens bearer opacos usam 256 bits aleatórios e o registry guarda apenas SHA-256.

**Implementação 6B.1:** criação e leitura validam expiração, reservam no máximo três sessões por livro e limpam a geração parcial. Renovação autenticada, revogação explícita e recuperação completa pós-restart ficam para 6B.2. A limpeza periódica não é mecanismo de autorização.

**Verificação complementar:** teste de serviço confirma máximo de três sessões; testes e smoke de runtime confirmam expiração no servidor mesmo com o arquivo ainda presente. Sweep configurado em cinco minutos está implementado. A soma global de armazenamento temporário não tem quota nesta entrega e permanece para 6B.2; o máximo de 100 MB é aplicado individualmente a cada pacote.

**Limite:** sessions in-memory não sobrevivem restart e não atendem múltiplas instâncias. Ausência de arquivo invalida o acesso; não há busca alternativa fora do diretório da sessão.

### P11. Autorização e estado de identidade — pendente

**Correção documental de 28/12/2026:** o registro anterior dizia que autenticação GitHub e preparação online estavam aprovadas como direção e parte do MVP. Como não foi localizada aprovação explícita da opção C, esses itens permanecem parte da proposta, não requisito vigente. Identidade, autorização, permissões mínimas, isolamento entre contas e critérios de segurança seguem pendentes de ADR; os testes de IDOR/traversal devem ser reavaliados se a proposta online for aprovada.

**Proposta:** usar guard central de propriedade atual e, quando autenticação existir, integrá-la ao mesmo módulo; não criar identidade paralela. Responder 404 igual para livro inexistente/não autorizado. Testar IDOR, revogação, traversal, symlink, assets e logs/redaction.

**Limite verificado no código:** `getCurrentUser()` seleciona conta por e-mail configurável/fallback local; `requireOwnedBook()` consulta livro com `ownerId`. Isso protege o escopo da conta local configurada, mas não autentica pessoa nem prova isolamento entre usuários distintos. Não declarar multiusuário até auth real e teste com identidades independentes.

**Política proposta:** CORS não é autorização; Origin é defesa adicional e Referer não é prova. Token bearer não deve aparecer em logs/analytics; usar no-store, nosniff, no-referrer e CSP que permita somente o iframe/recursos locais esperados. Rejeitar URLs externas e caminhos fora do pacote, validar realpath/arquivo e conter symlinks.

### P12. Gate de fidelidade e licença — pendente

**Proposta:** comparar Viewer/PDF da mesma identidade de pacote com infraestrutura 5D; medir dimensões físicas, páginas, conteúdo/ordem, fontes, imagens, sumário, folios e quebras. Executar progressivamente 3 templates × 4 formatos, sem afirmar cobertura que não foi executada. Tolerância física inicial proposta de 0,5 mm; igualdade de paginação/ordem/folios quando engines recebem mesmos recursos; diff visual com limiar documentado, sem pixel-identidade. Registrar e investigar divergências.

**Licenciamento:** inventariar AGPL-3.0 e avisos/alterações; separação em processo, URL e iframe não garantem conformidade. Revisão jurídica antes de comercialização/distribuição aplicável e disponibilização do código correspondente quando exigida.

**Registro de execução incremental (13/12/2026):** a captura real cobre `classic-novel/A4` (5 páginas) e `classic-horror/A5` (7 páginas), reutilizando o pacote/runner 5D, PDF.js já instalado, Viewer fixado e rede local bloqueada, validando dimensões (0,5 mm), conteúdo/ordem, fontes, imagens, sumário e fólios. A calibração com repetições intra-renderer (`changedPixelRatio = 0` após sincronização de fontes/quadros) e perturbações controladas sustentou bandas diagnósticas baseadas em `significantChangedRatio` (`Δ RGB > 32`), `MAE` e `dilatedForegroundMinRecallR2`; a classificação visual permanece diagnóstica sem gate automático por percentual de pixels. P12 permanece pendente para completar a cobertura 3 × 4, validar estabilidade visual multiplataforma no CI e revisar o licenciamento AGPL-3.0; dois pares não aprovam a matriz completa.

### P13. Dependências matemáticas locais — pendente

**Proposta:** matemática fica fora da 6B. Antes de adoção, avaliar MathJax empacotado localmente versus MathML nativo em Viewer e CLI, incluindo arquivos/fontes/licenças e teste com rede bloqueada. Nenhum dado privado pode ser enviado a serviço externo.

### P14. Hospedagem local do Viewer e interface de preview 6C — aprovada (2026-12-14)

**Decisão:** a interface 6C carrega o Vivliostyle Viewer de uma origem HTTP própria em loopback, configurada por `BOOKMAKER_PREVIEW_VIEWER_ORIGIN` (padrão `http://127.0.0.1:4173`). Um servidor estático mínimo inicia com `dev` e `start`, aceita somente `GET`/`HEAD`, serve os arquivos originais do pacote sem incorporá-los ao bundle Next e rejeita traversal e symlinks. `@vivliostyle/viewer` é dependência direta fixada em `2.47.0`, resolvida pelo nome do pacote, não por caminho interno do pnpm.

**Integração:** o servidor Next fornece a origem configurada ao componente; o Viewer usa a URL absoluta do documento protegido na própria origem da aplicação. CSP/CORS permitem somente origens loopback necessárias. A aplicação não lê estado do iframe cross-origin nem interpreta `onload` como conclusão da paginação; navegação, carregamento e falhas do documento permanecem sob responsabilidade dos controles e mensagens do Viewer.

**Motivo:** manter a fronteira de origem prevista em P8–P10, separar o Viewer das APIs Next e funcionar em Windows sem depender de caminho interno do store pnpm.

## Decisões de planejamento — 14/12/2026

> **Nota de autoridade atual (28/12/2026):** o fluxo Importar → Revisar → Escolher → Personalizar → Visualizar paginado → Exportar e a opção C (GitHub, modo local e publicação online) são propostas documentadas; não foi localizada aprovação explícita da opção C. Storage local, papel do PostgreSQL, integração GitHub, conflitos e demais decisões técnicas permanecem pendentes. A auditoria e reestruturação não aprovam propostas P1–P7. P15 abaixo é registro histórico; somente pontos substituídos por decisão explícita registrada podem deixar de orientar a sequência vigente. P4/P5 mantêm abaixo seus registros antigos, mas o status operacional de P1–P7 é pendente.

### P15. Repriorização e adiamento das etapas 8–10

**Estado histórico:** parcialmente substituída em 28/12/2026 nos pontos de prioridade e condição de início descritos na atualização ao fim desta entrada. O texto original abaixo é preservado para contexto.

**Decisão de planejamento:** seguir uma única fila, nesta ordem: Etapa 3.2; Etapa 6C; Etapa 7B, fazendo 7A apenas no que 7B exigir; bugs relatados pelo autor; TD-04. A lista de bugs do autor não foi fornecida e fica pendente.

**Escopo proposto para 6C, conforme sugestão desta solicitação:** integrar o Viewer na página do projeto, aba “Prévia”, com tratamento de falhas e tempo/expiração. A fidelidade dos dez pares restantes pode avançar em paralelo como diagnóstico informativo, sem bloquear o aceite da interface.

**Adiamento:** Etapas 8A–8E, importação (9) e templates do usuário (10) somente avançam quando houver demanda real por livros técnicos/acadêmicos **e** aprovação explícita das propostas P1–P7. Nenhuma aprovação é inferida desta ordem de prioridade.

**Motivo:** corrigir primeiro o defeito relatado de notas, entregar a interface de Preview, então ampliar a diagramação; não antecipar contratos de publicação e importação sem demanda comprovada e decisões do autor.

**Consequências:** a fila acima é a única ordem vigente; o roteiro anterior foi preservado em `docs/history/ROADMAP-HISTORICO.md`. As perguntas P1–P7 permanecem abertas. P14 define a hospedagem local do Viewer; P15 mantém a prioridade e os critérios da interface.

**Correção documental de 28/12/2026:** a redação anterior deste registro dizia que o autor aprovou a opção C e que, por isso, P15 havia sido substituída. Não foi localizada evidência explícita dessa aprovação; opção C permanece proposta pendente. A substituição de P15 baseada nessa afirmação fica sem efeito. O histórico de prioridade e adiamento de P15 permanece preservado; o ROADMAP vigente organiza o trabalho atual sem aprovar a opção C ou P1–P7. Decisões técnicas de storage local, PostgreSQL, integração GitHub e conflitos continuam pendentes.

### P16. Notas de fim — decisão pendente

**Estado:** PENDENTE — decisão do autor.

**Definição:** PENDENTE — decisão do autor.

**Consequência:** não implementar notas de fim na Etapa 3.2 até o autor registrar sua semântica e o comportamento esperado.

### P17. Serialização de revisões de snapshots por livro — aceita (2026-12-15)

**Decisão:** toda criação de snapshot adquire `FOR NO KEY UPDATE` na linha do livro antes de ler o manuscrito e alocar a próxima revisão; a leitura de `MAX(revision)` e a inserção permanecem na mesma transação. O lock é por livro, e a constraint única `(bookId, revision)` continua sendo a última barreira de integridade.

**Ordem de locks:** mutações de seções adquirem primeiro o mesmo lock do livro antes de alterar seções e criar eventual snapshot, mantendo uma ordem consistente com restauração e exclusão. Não adicionar migration/schema para essa serialização.

**Retries:** repetir a transação inteira somente para `P2034`, SQLSTATE `40001`/`40P01` encapsulado em `P2010`, ou `P2002` identificado como a constraint de revisão do snapshot. Não repetir outros erros nem operações externas com efeitos colaterais.

**Motivo:** impedir revisões duplicadas e snapshots com conteúdo perdido sob concorrência legítima, sem serializar livros diferentes e preservando conteúdo, tipo, origem, leitura e restauração.

### P18. Encerramento da Etapa 6C e próxima prioridade — aprovada (2026-12-15)

**Decisão:** considerar atendidos os critérios de interface da Etapa 6C após revisão do diff, `pnpm check`, dez ciclos sequenciais aprovados e CI remoto verde no código da integração. O PR #6 é a integração autorizada; a Etapa 7B passa a ser o próximo trabalho prioritário, fazendo 7A somente quando necessário.

**Limites:** esta decisão não conclui P11, P16, TD-04 ou os dez pares restantes do P12 e não declara fidelidade geral do Viewer/PDF.

### P20. Cascata de tipografia no HTML publicado — decisão técnica (2026-12-18)

**Ordem de camadas:** template → livro/tipografia → livro/títulos-elementos → seção. Cada camada posterior só substitui propriedades dentro do seu escopo.

**Regra:** CSS de overrides usa `.book-publication` como âncora, é emitido depois do CSS do tema e resolve precedência por especificidade e ordem; não usar `!important`. Exceções do template permanecem delimitadas por classe semântica, incluindo `.chapter-opening-paragraph`, `.dialogue`, `.scene-break`, cores próprias de `.footnote`, títulos, citações e quaisquer blocos com cor explícita.

**Parágrafo comum:** elemento `p` descendente de `.book-publication` que não tenha as classes `.chapter-opening-paragraph`, `.dialogue` ou `.scene-break`. Override de indentação aplica-se somente a esse conjunto; espaçamento exclui `.scene-break`; viúvas/órfãs alcançam todos os parágrafos. Cor do corpo é definida na raiz para herança, sem vencer cores próprias dos elementos.

**Evidência:** teste computed no Chromium com HTML real do compilador nos três templates, snapshots CSS sem override e paridade Viewer/PDF da rodada B1.1. Esta decisão técnica não aprova decisões pendentes P1–P7.

### D-a. Controles independentes de títulos (2026-12-18)

**Decisão aprovada por Otaviano:** h1, h2 e h3 têm controles independentes. O estado inicial herda os valores do template; campo ausente mantém o comportamento atual.

### D-b. Alinhamento de títulos (2026-12-18)

**Decisão aprovada por Otaviano:** o alinhamento de cada título aceita somente `inherit`, `left`, `center` ou `right`. `justify` não é permitido para títulos.

### D-c. Estado do registro P4 (2026-12-18)

**Decisão aprovada por Otaviano:** o cabeçalho de P4 reflete a aprovação já declarada em P19. O conteúdo e o escopo de P4 não foram ampliados por esta reconciliação.

### Registro técnico da Etapa 3.2 — notas no editor (2026-12-14)

**Notas editoriais:** manuscrito e margem compartilham a mesma coluna de rolagem. As posições são calculadas no contexto do painel e atualizadas após mutações ou redimensionamento, com `MutationObserver`, `ResizeObserver` e `requestAnimationFrame`; a rolagem nativa move âncoras e cartões juntos, sem atualizações React por evento.

**Notas de rodapé:** um NodeView Tiptap apresenta o marcador como controle acessível e abre o texto em uma apresentação contextual próxima. O JSON e os atributos existentes são preservados; o atributo HTML `title` permanece como compatibilidade, não como única forma de consulta.

**Limite:** esta implementação não altera nem antecipa a decisão P16 sobre notas de fim.

### Aprovação específica de 6B — registrada

1. Serviço local single-process com invalidação em restart: aprovado.
2. TTL 15 min, 3 sessões/livro, 100 MB/pacote, timeout 60 s, limpeza 5 min e renovação explícita autorizada: aprovados.
3. Revisão persistida imutável e exclusão de conteúdo não salvo até integração posterior: aprovado.
4. Deployment compartilhado bloqueado até autenticação real, storage compartilhado e sessões centralizadas: aprovado.

**Registro:** o autor aprovou A–C em 11/12/2026 e autorizou iniciar 6B.1. P11 (autenticação/isolation multiusuário), P12 (fidelidade/tolerâncias) e P13 (dependências matemáticas) continuam pendentes. As propostas P1–P7 também continuam pendentes.

## Estado das decisões

**Atualizado em 29/12/2026.** A tabela e entradas abaixo preservam aprovações antigas como histórico, mas as linhas P4/P5 não autorizam implementação nova sem confirmação explícita do autor. Separação semântica/apresentação, extensibilidade de templates confiáveis, local/GitHub e preparação online constam como propostas de produto; seu planejamento de implementação depende das aprovações aplicáveis e mantém as decisões internas detalhadas pendentes.

| ID | Status | Bloqueia o quê | Recomendação |
|---|---|---|---|
| P1 | ADIADA (D7) | Separação e versionamento perfil/template | Retomar se surgir outro perfil além de ficção. |
| P2 | DECIDIDA (D6) | Objetos por template e livro | Objetos marcados com `data-object`. |
| P3 | ADIADA (D7) | Matriz de compatibilidade perfil/template | Não declarar capacidades não testadas. |
| P4 | APROVADA para template/livro (D9) e alinhamento por parágrafo (D13) | Outros ajustes por seção ou objeto | Não ampliar sem nova decisão. |
| P5 | CONDICIONADA a teste técnico (D9) | Page Masters e fólio | Fazer o teste no Vivliostyle antes de implementar. |
| P6 | DECIDIDA (D8) | Templates de usuário e loja | Implementar conforme o ROADMAP. |
| P7 | DIREÇÃO DECIDIDA (D5, D6) | Remoção dos tipos fixos | Converter dados existentes antes de remover. |
| P11 | PARCIAL (D1, D20) | Autorização e isolamento entre contas | Especificar permissões e testes de isolamento. |
| P12 | CRITÉRIO DECIDIDO (D23) | Aceite de fidelidade Viewer/PDF | Implementar o gate e ampliar os pares testados. |
| P13 | ADIADA (D10) | Conteúdo matemático | Fora por enquanto, no horizonte. |

**Estado vigente:** ver a tabela acima e o registro de 29/12/2026.

## ADRs de armazenamento e operação online

Os ADRs abaixo registram contexto e opções para orientar tarefas. “Proposta” não significa decisão aprovada. Uma alternativa só muda para **Decisão aprovada** após resposta/autoridade explícita registrada. Referências técnicas do modo storage estão em [docs/architecture/storage.md](architecture/storage.md).

### ADR-STORAGE-01 — Significado de armazenamento local online

**Atualização de 29/12/2026:** Decidido em D1 e D16.

- **Contexto:** a proposta de opção C contempla storage local para visitante não autenticado; a opção não foi aprovada. O app atual é local, com Postgres/FS, e isso não define a experiência quando servido pela internet.
- **Alternativas:** IndexedDB/browser; arquivo de projeto controlado pelo usuário; servidor associado a visitante; modelo híbrido browser + processamento/artefato temporário server-side.
- **Decisão:** **PENDENTE do autor.** Nenhuma alternativa está escolhida.
- **Consequências:** definir quota, continuidade entre dispositivos, backup/recuperação, privacidade, acesso do exportador e retenção antes da implementação de visitante online.

### ADR-STORAGE-02 — Papel do PostgreSQL para livros GitHub

**Atualização de 29/12/2026:** Decidido em D17.

- **Contexto:** Prisma/PostgreSQL é storage atual de livro/versões/jobs; a proposta de opção C considera GitHub como storage de livros autenticados, mas essa direção ainda não foi aprovada.
- **Alternativas:** cópia de trabalho; cache/índice; metadados e jobs sem manuscrito durável; nenhum conteúdo de livro persistido; combinação explicitamente limitada.
- **Decisão:** **PENDENTE do autor**, coordenada a ADR-STORAGE-01 e ao contrato.
- **Consequências:** definir consistência/retention, backup, isolamento, comportamento de falha, dados copiados e limites antes de schema/migrations.

### ADR-GITHUB-01 — GitHub App ou OAuth App

**Atualização de 29/12/2026:** Decidido em D20 e D21; validar em protótipo.

- **Contexto:** login GitHub e armazenamento em GitHub fazem parte da proposta de opção C, ainda sem aprovação explícita, e não há integração atual. Se aprovada, será preciso distinguir login de token e autorização de repositório.
- **Alternativas:** OAuth App; GitHub App com user access token; GitHub App com permissões/installations restritas e eventual token de instalação; combinações cuja necessidade seja demonstrada.
- **Decisão:** **PROPOSTA: avaliar GitHub App primeiro; PENDENTE de aprovação e prova das operações necessárias.** Documentação oficial consultada em 28/12/2026 diz que GitHub Apps em geral são preferidas por permissões granulares, controle de repositórios e tokens de instalação de curta duração. OAuth Apps podem ter acesso/scope mais amplo; GitHub App também pode atuar em nome de usuário. Isso não determina se App atende criação/seleção de repo e UX exigidas.
- **Consequências:** antes de codificar, fixar callback, token lifecycle, segredo, mínimo permission set por conteúdo, quotas, app installation/user flow, rate limit e revogação. Revalidar fontes antes da implementação.
- **Fontes oficiais:** [diferenças GitHub App/OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps), [autenticação com GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app), [permissões de GitHub App](https://docs.github.com/en/apps/creating-github-apps/setting-up-a-github-app/choosing-permissions-for-a-github-app).

### ADR-STORAGE-03 — Promoção local, logout e revogação

**Atualização de 29/12/2026:** Decidido em D22.

- **Contexto:** livro pode começar sem login e, depois, usuário autenticar. Logout/revogação não pode apagar nem deixar falsa impressão sobre a única cópia.
- **Alternativas:** migração explícita com origem preservada; cópia local contínua; repo selecionado/criado; logout remove credencial e mantém bundle local ou exportação escolhida.
- **Decisão:** **PENDENTE.**
- **Consequências:** operação de migração precisa ser idempotente, validada por hash/schema, confirmada pelo usuário e recuperável após falha parcial; definir o que fica no cliente/servidor e como sessão/token são invalidados.

### ADR-STORAGE-04 — Versões, sincronização, conflito e integridade

**Atualização de 29/12/2026:** Conflito entre dispositivos decidido em D22; integridade e versionamento remoto a especificar.

- **Contexto:** Git commits podem servir como histórico remoto, mas não tornam documentos/múltiplos arquivos uma transação. ETag/SHA e versão local precisam proteger writes concorrentes.
- **Alternativas:** compare-and-swap com versão remota e conflito manual; outbox/retry idempotente; merge semântico futuro depois do contrato de objetos; manter ambas as versões para resolução.
- **Decisão:** **PENDENTE.**
- **Consequências:** nenhuma escrita remota pode sobrescrever versão divergente; hash de conteúdo/assets, manifest e conversor devem ser verificáveis; “offline salvo” não significa “remoto salvo”.

### ADR-ONLINE-01 — Exportação/preview de visitante anônimo

**Atualização de 29/12/2026:** Decidido em D18; limites e prazos a especificar.

- **Contexto:** a proposta de opção C considera publicação online, ainda pendente de aprovação; Preview atual guarda sessão em memória e pacotes em filesystem. PDF usa processo externo em app process.
- **Alternativas:** enviar documento validado para renderer isolado; storage temporário em serviço/volume com TTL; exportação no browser se spike provar fidelidade/capacidade; arquitetura híbrida.
- **Decisão:** **PENDENTE.**
- **Consequências:** estabelecer quotas, isolamento, timeout, retenção, expiração, limpeza em sucesso/falha/crash, auditoria sem manuscrito e entrega segura do PDF antes de público.

### ADR-ONLINE-02 — Preview e fila em múltiplas instâncias

**Atualização de 29/12/2026:** Decidido em D19 para o lançamento.

- **Contexto:** sessions são Map por processo; package/PDF são filesystem local; queue usa Postgres gate mas pump e timer são por processo. Startup recovery atual pode marcar RUNNING global como falho.
- **Alternativas:** serviço worker durável com DB/lease e artifact store compartilhado; storage/session compartilhados; aplicação single-instance com limite operacional explícito (não suficiente para disponibilidade horizontal). Avaliar separar API e worker.
- **Decisão:** **PROPOSTA: não expor horizontalmente com arquitetura atual; comparar worker/lease e session store/artifact store compartilhados. PENDENTE de design review.**
- **Consequências:** demonstrar crash recovery e sessões criadas numa instância lidas/revogadas em outra; não permitir que startup de um nó invalide trabalho vivo de outro.

### ADR-LICENSE-01 — Licença própria e inventário de dependências

**Atualização de 29/12/2026:** Licença decidida em D2; inventário pendente.

- **Contexto:** auditoria não encontrou arquivo `LICENSE`; Vivliostyle CLI e Viewer upstream declaram AGPL-3.0, e fontes empacotadas têm OFL. Isso não determina sozinho a licença do Bookmaker.
- **Alternativas:** licenças open-source compatíveis avaliadas pelo autor e consultoria competente quando necessário; inventário/notices por distribuição; rever dependências se a combinação não atender os requisitos.
- **Decisão:** **PENDENTE do autor.** Não emitir parecer jurídico nem publicar sem decisão/documentação da licença própria e inventário atualizado.
- **Consequências:** identificar runtime/build, Chromium/browser e transitive notices versionados; revisar distribuição/serviço e conteúdo correspondente segundo fontes oficiais.
# D-numeric-draft — rascunho de campos numéricos da diagramação

**Estado:** decisão local de implementação, 2026-12-18. Campos numéricos mantêm o texto digitado como rascunho e só atualizam o design/Preview quando o valor é finito e está na faixa do schema. Vazio e texto inválido mostram erro inline e mantêm no Preview o último valor válido; restaurar o padrão continua sendo a ação explícita para voltar à herança. Vírgula decimal é inválida; ponto decimal segue o contrato numérico atual. Esta decisão não altera faixas, schema ou decisões pendentes de B2.2/B3.

## Decisões da B2.2 — aprovadas em 2026-12-18

### D-1. Símbolos de separador

O separador admite `* * *`, `*`, `—` e uma régua fina. O padrão vem do manifesto; o livro pode sobrescrevê-lo com enum fechado. Cada opção precisa ser verificada na fonte, no Preview e em PDF real. Se um glifo não renderizar em uma fonte, removê-lo da lista; não trocar a fonte. A régua não depende de glifo.

### D-2. Visibilidade das notas de rodapé

Notas de rodapé permanecem sempre visíveis. A B2.2 não oferece controle de ocultação; permite somente ajustes de apresentação previstos no plano.

### D-3. Capitular

A capitular é um booleano herdável por template: ligada no `classic-novel`, desligada nos demais. Ligada usa `float` com 2.8em relativo ao corpo; desligada não aplica capitular e mantém proporção de 1em. Não há estilos adicionais.

### D-4. Alinhamento por parágrafo

`EDITOR-ALIGN-01` continua pendente e fora da B2.2. O documento Tiptap não recebe atributos de alinhamento nesta fase.

### D-5. Citação e diálogo

Na B2.2b, citação e diálogo podem receber overrides opcionais de livro para recuo (em, validado), cor hex estrita e alinhamento (`inherit|left|center|right|justify`), respeitando as propriedades e faixas específicas do plano quando definidas. Ausência preserva o CSS atual do template. A abertura do capítulo e o diálogo mantêm o indent do tema sem override explícito.

### D-6. Listas

Não adicionar controles de publicação para listas além do que o plano definir. `EDITOR-LIST-01` foi diagnosticado e resolvido nesta rodada: a causa era ausência de CSS de `ul/ol/li`; a correção ficou restrita ao editor e foi medida com computed style.

### D-7. Alinhamento por elemento

Alinhamento por elemento via CSS de livro está aprovado. Alinhamento por parágrafo no editor permanece pendente conforme D-4.

### D-8. Ambiguidades restantes

Resolver ambiguidades dentro do escopo pela interpretação mais conservadora que preserve o comportamento atual e registrar a escolha aqui. Parar apenas se a solução exigir migration ou mudança incompatível no modelo Tiptap.

### Registro de implementação D-5 a D-7 — 2026-12-19

D-5 foi implementada conforme o plano: recuo lateral de 0–4 em para citação e 0–3 em para diálogo, cor hex `#RRGGBB` e alinhamento `inherit|left|center|right|justify`. Campos omitidos mantêm o tema atual; `inherit` remove a declaração do livro. Abertura de capítulo e diálogo ficam excluídos do override global de parágrafo.

D-6 resultou em diagnóstico pequeno: comandos Tiptap já criavam `ul/ol/li`, mas o editor não definia marcadores/recuo explicitamente. Corrigido somente CSS de edição (marcadores disc/decimal, padding 1.5em e itens de lista). Nenhum controle de lista foi acrescentado ao design publicado.

D-7 permanece como decidido: alinhamento por elemento via CSS de livro; alinhamento por parágrafo (`EDITOR-ALIGN-01`) continua pendente e fora da B2.2b.

### D-9. Separador no toolbar do editor — 2026-12-19

O toolbar consulta o design efetivo do livro e exibe o símbolo herdado ou sobrescrito do separador. Inserção mantém o node Tiptap `sceneBreak` existente, sem atributo novo nem mudança no JSON salvo; o compilador continua resolvendo o glifo na publicação. `rule` usa representação visual de traço no botão e segue sendo um separador sem conteúdo textual. A verificação B2.2b encontrou que a representação do node dentro da página de escrita permanece fixa em `⁂`; por isso `EDITOR-SCENE-01` fica parcial até essa representação acompanhar o design.

### D-10. Representação do separador na página de escrita — 2026-12-19

Até a atualização visual do node, manter a estrutura Tiptap atual e expor o símbolo efetivo no botão do toolbar. A inserção não cria atributo nem migração. O estado parcial fica explícito em `docs/backlog.md`; não declarar que o separador inserido já mostra o símbolo efetivo dentro do manuscrito.
