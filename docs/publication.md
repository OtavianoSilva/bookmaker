# Motor de publicação

> Estado da referência `main` auditada (`c3be955`, 28/12/2026): Publication Engine compartilha pacote/composição entre Viewer e PDF; Vivliostyle CLI 11.6.0 roda externamente. A fila inclui as correções de claim e wakeup do PR #17. As sessões Preview continuam em memória por processo e pacote/exports usam filesystem local; isso não atende múltiplas instâncias. Detalhes de serviço/contrato permanecem na seção 12 do [SPEC.md](../SPEC.md); estado/cobertura executada deve ser atualizado somente com evidência desta sessão/CI.

## Vivliostyle CLI

O Publication Engine fixa `@vivliostyle/cli` em `11.6.0` no `package.json` e no lockfile; a CLI inclui Vivliostyle.js `2.47.0`. A versão é executada somente como processo externo, com Node, argumentos separados, `shell: false` e `allowScripts=false`. Não há import da CLI no motor, na aplicação ou no bundle. A licença da ferramenta é AGPL-3.0.

Execute `pnpm test:publication-spike` para gerar e analisar 12 PDFs reais pela CLI: três templates por quatro formatos. O mesmo comando está no workflow de CI. A fixture fictícia tem folha de rosto, sumário e quatro capítulos com títulos e marcadores exclusivos, além de elementos editoriais e notas já cobertos pelo spike. Pacotes e PDFs ficam em `%TEMP%`/`os.tmpdir()` e são removidos ao terminar.

O validador usa PDF.js (`pdfjs-dist`, já fixado como dependência de desenvolvimento do Publication Engine), sem utilitário externo ou nova dependência. Ele abre cada binário, rejeita arquivos vazios/truncados, verifica todas as páginas e compara as dimensões PDF com o formato esperado. A tolerância geométrica é de 1 ponto PDF (0,353 mm); o PDF gerado não pode definir `CropBox`, garantindo que a área de página interpretada seja o `MediaBox`.

Para cada arquivo, o relatório mostra o caminho temporário, páginas, dimensões, família e recursos de fonte incorporados, conteúdo textual e correspondência do sumário. O parser verifica cada fonte usada (`missingFile=false`, sem fonte substituta do sistema), além da família esperada registrada nos recursos PDF. O texto extraído é normalizado em Unicode e espaços; títulos e marcadores precisam aparecer na ordem correta. Para o sumário, o teste lê o número após os pontos líderes e compara com o fólio impresso no rodapé da página real do capítulo; informa separadamente índice físico e número impresso.

O workflow instala Chromium com `pnpm --filter @bookmaker/web playwright:install` e executa a mesma matriz no runner Linux. Não é necessário instalar Poppler, `pdfinfo`, `pdftotext` ou `pdffonts`.

## Quebras de página e sumário

A folha de rosto, o sumário, capítulos e partes já usam as quebras previstas no CSS. COPYRIGHT, DEDICATION, EPIGRAPH, EPILOGUE, ACKNOWLEDGMENTS, ABOUT_AUTHOR e APPENDIX também começam em página nova. SECTION permanece no fluxo do capítulo. Não há início em página ímpar nesta fase. O sumário lista somente capítulos; a inclusão de partes, epílogo e apêndices aguarda decisão editorial.

## Política de imagens remotas

O compilador aceita imagens somente por URL HTTPS válida, sem usuário ou senha embutidos. A imagem é carregada pelo navegador de composição durante a exportação; o Bookmaker não baixa nem guarda uma cópia. Portanto a saída depende de a origem estar disponível e servir o mesmo conteúdo no momento da composição. O HTML envia `referrerpolicy="no-referrer"`. Para uma edição estável, use uma URL pública versionada. Armazenamento local, allowlist de domínios e captura de imagem no snapshot ficam para uma decisão futura.

## Validação de PDFs (Etapa 5D)

`pnpm test:publication-spike` é a matriz de regressão 5D; falhas identificam template, formato e critério. Além da matriz, `pnpm check` executa o E2E da aplicação: cria um livro em banco `_test`, configura template e A4, solicita exportação pela UI, espera `SUCCEEDED`, baixa o PDF real no navegador e analisa os bytes baixados com o mesmo validador. Esse cenário confere integridade, dimensões, fonte, conteúdo, ordem e sumário. O app é reconstruído antes dos fluxos E2E pela etapa `build` de `pnpm check`.

Os testes de API, autorização, propriedade e privacidade continuam nos scripts de integração e E2E da 5C; não são substituídos pela validação editorial do PDF.

## Fidelidade Preview × PDF (Etapa 6B.3)

Execute `pnpm --filter @bookmaker/publication-engine test:fidelity` para comparar o Vivliostyle Viewer (`2.47.0`) e o PDF gerado pelo pipeline 5D sobre o mesmo pacote editorial imutável, com rede externa bloqueada em loopback. Atualmente a suíte valida os pares `classic-novel/A4` e `classic-horror/A5` quanto à identidade do pacote, quantidade e dimensões físicas das páginas (tolerância 0,5 mm), conteúdo textual em ordem, fontes carregadas/incorporadas, imagens renderizadas e coerência de sumário e fólios impressos.

Os artifacts (`summary.json`, `summary.md`, `*-report.json`, PDFs e PNGs de página/diferença) são gravados em `artifacts/preview-fidelity/`, inclusive quando ocorre falha. O script `pnpm --filter @bookmaker/publication-engine test:fidelity:calibrate` executa repetições intra-renderer e perturbações controladas para reproduzir a linha de base diagnóstica visual em `calibration-report.json`.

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

Os testes de integração exercitam as rotas com o serviço e PostgreSQL reais, incluindo autorização cruzada, estados, retenção e PDF real; o E2E solicita a exportação pela interface, baixa o arquivo no navegador e valida o conteúdo binário com o pipeline 5D.
