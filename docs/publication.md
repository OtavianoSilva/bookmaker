# Motor de publicação

## Vivliostyle CLI

O spike fixa `@vivliostyle/cli` em `11.6.0` no `package.json` e no lockfile. A versão é executada somente como processo externo: o código local resolve o executável instalado e chama Node com `execFile` e argumentos separados. Não há import da CLI no motor, na aplicação ou no bundle. A licença da ferramenta é AGPL-3.0.

Execute `pnpm test:publication-spike` para gerar PDFs locais a partir de HTML estático com os três templates e os quatro formatos. O mesmo comando está no workflow de CI. Os arquivos de entrada e saída são temporários e removidos ao terminar. O teste confere que o HTML não contém scripts, verifica a saída PDF e compara o `MediaBox` com as dimensões físicas esperadas, com tolerância inferior a um ponto.

O sumário usa `target-counter(attr(href), page)` nos links para os capítulos. O spike exige essa regra no CSS e confere no PDF extraído que cada número do sumário corresponde à página real do capítulo. Ele também compara o `MediaBox` em cada uma das 12 combinações de template e formato. O navegador usado pelo Vivliostyle é baixado pelo CLI no cache local quando necessário; o CI executa o mesmo fluxo no runner Linux.

## Política de imagens remotas

O compilador aceita imagens somente por URL HTTPS válida, sem usuário ou senha embutidos. A imagem é carregada pelo navegador de composição durante a exportação; o Bookmaker não baixa nem guarda uma cópia. Portanto a saída depende de a origem estar disponível e servir o mesmo conteúdo no momento da composição. O HTML envia `referrerpolicy="no-referrer"`. Para uma edição estável, use uma URL pública versionada. Armazenamento local, allowlist de domínios e captura de imagem no snapshot ficam para uma decisão futura.

## Limites deste spike

O spike valida geração local/CI e geometria das páginas. O conteúdo é uma amostra estática e não implementa estados de exportação, concorrência, timeout operacional, histórico ou download; esses itens pertencem à Etapa 5C. Também não valida todos os requisitos do PDF final, como texto integral, fontes embutidas ou matriz de regressão do produto; isso pertence à Etapa 5D.
