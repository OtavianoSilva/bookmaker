# Motor de publicação

## Vivliostyle CLI

O spike fixa `@vivliostyle/cli` em `11.6.0` no `package.json` e no lockfile. A versão é executada somente como processo externo: o código local resolve o executável instalado e chama Node com `execFile` e argumentos separados. Não há import da CLI no motor, na aplicação ou no bundle. A licença da ferramenta é AGPL-3.0.

Execute `pnpm test:publication-spike` para gerar PDFs locais a partir de HTML estático com os três templates e os quatro formatos. O mesmo comando está no workflow de CI. Os arquivos de entrada e saída são temporários e removidos ao terminar. O teste confere que o HTML não contém scripts, verifica a saída PDF e compara o `MediaBox` com as dimensões físicas esperadas, com tolerância inferior a um ponto.

O sumário usa `target-counter(attr(href), page)` nos links para os capítulos. O spike exige essa regra no CSS e confere no PDF extraído que cada número do sumário corresponde à página real do capítulo. Ele também compara o `MediaBox` em cada uma das 12 combinações de template e formato. O navegador usado pelo Vivliostyle é baixado pelo CLI no cache local quando necessário; o CI executa o mesmo fluxo no runner Linux.

## Quebras de página e sumário

A folha de rosto, o sumário, capítulos e partes já usam as quebras previstas no CSS. COPYRIGHT, DEDICATION, EPIGRAPH, EPILOGUE, ACKNOWLEDGMENTS, ABOUT_AUTHOR e APPENDIX também começam em página nova. SECTION permanece no fluxo do capítulo. Não há início em página ímpar nesta fase. O sumário lista somente capítulos; a inclusão de partes, epílogo e apêndices aguarda decisão editorial.

## Política de imagens remotas

O compilador aceita imagens somente por URL HTTPS válida, sem usuário ou senha embutidos. A imagem é carregada pelo navegador de composição durante a exportação; o Bookmaker não baixa nem guarda uma cópia. Portanto a saída depende de a origem estar disponível e servir o mesmo conteúdo no momento da composição. O HTML envia `referrerpolicy="no-referrer"`. Para uma edição estável, use uma URL pública versionada. Armazenamento local, allowlist de domínios e captura de imagem no snapshot ficam para uma decisão futura.

## Limites deste spike

O spike valida geração local/CI e geometria das páginas. O conteúdo é uma amostra estática e não implementa estados de exportação, concorrência, timeout operacional, histórico ou download; esses itens pertencem à Etapa 5C. Também não valida todos os requisitos do PDF final, como texto integral, fontes embutidas ou matriz de regressão do produto; isso pertence à Etapa 5D.

## Serviço de exportação (Etapa 5C-1)

O serviço do servidor recebe o ID do livro, verifica a posse e lê metadados, seções e design na mesma transação. Resolve o design, monta HTML/CSS/fontes imediatamente e calcula contentHash como SHA-256 da entrada canônica. O pacote é congelado no enqueue; alterações posteriores não mudam o PDF. Cada pacote tem também uma soma de integridade própria. Exportações não criam snapshots protegidos.

O estado persistido segue QUEUED → RUNNING → SUCCEEDED ou FAILED. As transições usam o estado anterior como condição. ExportQueueGate no PostgreSQL reivindica globalmente um job por vez; a ordem é FIFO e o limite de espera pode ser configurado. Na inicialização, src/instrumentation.ts marca RUNNING órfão como FAILED/INTERRUPTED, valida os pacotes QUEUED e continua a fila.

A CLI Vivliostyle 11.6.0 é resolvida no servidor e executada como processo externo com argumentos separados. O timeout padrão é 180000 ms e aceita valores entre 1000 e 900000. O stderr mantém somente os últimos 4096 caracteres para diagnóstico do servidor. Mensagens persistidas são estáveis e em português, sem trecho do manuscrito nem caminho local.

Os arquivos ficam em BOOKMAKER_EXPORT_STORAGE_DIR, relativo ao diretório de execução do servidor quando não é absoluto; o padrão é ../../storage/exports, fora do Git. BOOKMAKER_EXPORT_QUEUE_LIMIT limita jobs QUEUED (padrão 20; intervalo 1–10000). BOOKMAKER_EXPORT_RETENTION mantém os PDFs mais recentes por livro (padrão 10; intervalo 1–1000); ao remover um arquivo, o registro do histórico permanece. Excluir um livro remove seus arquivos associados.

A migration aditiva 20261210010000_export_queue_package acrescenta contentHash, packageKey e ExportQueueGate. A migration 20261210000000_export_job_execution, já versionada antes da 5C-1, fornece os demais metadados de execução. Para aplicar migrations pendentes no banco de desenvolvimento, o autor deve conferir o status e executar pnpm --filter @bookmaker/web prisma migrate deploy. Nenhum comando de migration de desenvolvimento é executado nesta tarefa.

## API e interface de exportação (Etapa 5C-2)

Na página do livro, o painel de exportação permite solicitar PDF, acompanhar QUEUED/RUNNING/SUCCEEDED/FAILED, consultar o histórico e baixar resultados. A interface atualiza a fila enquanto há um job ativo e não permite solicitações repetidas durante esse período.

As rotas `GET/POST /api/books/[id]/exports`, `GET /api/books/[id]/exports/[exportId]` e `GET /api/books/[id]/exports/[exportId]/download` usam a identidade local central e verificam a posse do livro no servidor. Consultas também vinculam o job ao livro; IDs alheios respondem como não encontrados. Respostas de histórico e estado omitem chaves de armazenamento e stderr.

O download aceita somente job SUCCEEDED associado ao livro autorizado. A chave de saída segue allowlist, é resolvida dentro do armazenamento controlado, e o arquivo precisa existir como arquivo regular, corresponder ao tamanho persistido e começar com a assinatura PDF. O nome do anexo deriva do título normalizado e não contém separadores de caminho ou controles. Arquivo removido pela retenção permanece no histórico, mas o download informa que não está disponível. Respostas de download são privadas e não armazenáveis em cache.

Os testes de integração exercitam as rotas com o serviço e PostgreSQL reais, incluindo autorização cruzada, estados, retenção e PDF real; o E2E solicita a exportação pela interface e baixa o arquivo no navegador. A matriz de qualidade editorial do PDF (páginas, dimensões, fontes, sumário e texto integral) continua no escopo da Etapa 5D.
