# Projeto: Plataforma de escrita e diagramação automática de livros

Atue como um engenheiro de software sênior, arquiteto de sistemas e desenvolvedor full-stack. Sua tarefa é projetar e implementar uma aplicação web completa para ajudar autores a escrever, organizar, diagramar e exportar seus livros em PDF.

Não quero apenas uma demonstração visual ou um protótipo estático. Quero um programa funcional, com persistência de dados, editor de texto, sistema de templates e geração real de PDFs.

Trabalhe diretamente no código do projeto, tomando decisões técnicas fundamentadas e priorizando simplicidade, modularidade, manutenção e qualidade.

---

# 1. VISÃO DO PRODUTO

O sistema será uma plataforma de gerenciamento e publicação de livros.

Um usuário deverá conseguir:

1. Criar e gerenciar vários livros.
2. Editar o conteúdo de cada livro em um editor rico, semelhante a um editor de blog.
3. Organizar o manuscrito em capítulos, partes e elementos pré-textuais e pós-textuais.
4. Escolher um template de diagramação.
5. Configurar o formato físico do livro.
6. Visualizar uma prévia do resultado diagramado.
7. Exportar o livro para PDF, já devidamente diagramado.

A proposta central é que o autor não precise conhecer ferramentas de editoração, InDesign, CSS ou composição tipográfica.

O sistema deve cuidar automaticamente da apresentação editorial.

**Princípio fundamental:** separar completamente o conteúdo do livro de sua apresentação visual. Um mesmo manuscrito poderá ser diagramado com diferentes templates e em diferentes formatos físicos, sem que o texto original precise ser alterado.

---

# 2. TECNOLOGIAS

Utilize preferencialmente a seguinte stack:

- **Frontend:** React, Next.js e TypeScript.
- **Editor de texto:** Tiptap, baseado em ProseMirror.
- **Backend:** Next.js / Node.js.
- **Banco de dados:** PostgreSQL.
- **ORM:** Prisma.
- **Validação:** Zod.
- **Diagramação:** Vivliostyle CLI.
- **Estilização da interface:** Tailwind CSS.
- **Testes:** Vitest e Playwright.
- **Gerenciamento de pacotes:** pnpm.

Utilize versões estáveis e compatíveis entre si.

Antes de implementar integrações importantes, consulte a documentação oficial das bibliotecas. Não invente métodos, configurações ou opções de CLI.

Documentação:
- Next.js: https://nextjs.org/docs
- Tiptap: https://tiptap.dev/docs
- Vivliostyle: https://docs.vivliostyle.org/
- Prisma: https://www.prisma.io/docs
- Zod: https://zod.dev/

Não utilize APIs pagas ou serviços externos pagos.

Não dependa de inteligência artificial para nenhuma funcionalidade central. A aplicação deve funcionar inteiramente com processamento local e código convencional.

---

# 3. ARQUITETURA DO SISTEMA

Organize o projeto como um monólito modular.

Não implemente microsserviços desnecessariamente.

O sistema deve possuir cinco módulos principais:

## 3.1. Gerenciamento de livros

Responsável pelo CRUD dos livros.

Cada livro deverá possuir:

- Identificador único.
- Título.
- Subtítulo.
- Nome do autor.
- Descrição.
- Idioma.
- Data de criação.
- Data de atualização.
- Imagem de capa opcional.
- Configurações de publicação.

O usuário deverá conseguir criar, editar, excluir e visualizar seus livros.

A biblioteca deverá apresentar os projetos em cards, preferencialmente com capa, título, autor, quantidade de capítulos e última atualização.

## 3.2. Editor de manuscritos

Utilize Tiptap.

O editor deverá proporcionar uma experiência de escrita confortável, limpa e intuitiva.

Implemente inicialmente:

- Negrito.
- Itálico.
- Sublinhado.
- Títulos e subtítulos.
- Parágrafos.
- Citações.
- Listas ordenadas e não ordenadas.
- Links.
- Imagens.
- Separadores de cena.
- Notas de rodapé.
- Desfazer e refazer.

Utilize extensões próprias do Tiptap quando necessário.

Crie extensões personalizadas para elementos editoriais, especialmente separadores de cena e notas de rodapé.

O conteúdo deverá ser persistido como JSON estruturado do Tiptap, não como uma string HTML gigante.

O HTML será gerado posteriormente pelo motor de publicação.

Implemente salvamento automático com debounce.

O usuário deverá visualizar o estado do salvamento, por exemplo:

- Salvando...
- Salvo.
- Erro ao salvar.

Evite perda de conteúdo em atualizações, falhas de rede ou navegação acidental.

Crie um sistema inicial de versionamento de manuscritos ou snapshots que permita recuperar versões anteriores.

## 3.3. Estrutura editorial

Um livro não é apenas uma sequência de capítulos. Ele deve ser representado como uma publicação composta por elementos organizados.

Implemente suporte a:

**Elementos pré-textuais:**
- Folha de rosto.
- Direitos autorais.
- Dedicatória.
- Epígrafe.
- Sumário.

**Corpo do livro:**
- Partes.
- Capítulos.
- Seções.

**Elementos pós-textuais:**
- Epílogo.
- Agradecimentos.
- Sobre o autor.
- Apêndices.

Os elementos deverão possuir uma ordem configurável.

O usuário deve conseguir adicionar, remover, editar, reordenar e renomear os elementos.

Utilize drag-and-drop para reordenar capítulos e partes, desde que isso não comprometa a estabilidade do editor.

Não force todos os livros a possuírem os mesmos elementos.

## 3.4. Sistema de templates

Este é um dos módulos mais importantes do projeto.

O sistema deverá permitir que a aparência visual do livro seja definida independentemente de seu conteúdo.

Um template deverá controlar:

- Família tipográfica.
- Tamanho de fonte.
- Entrelinha.
- Recuo de parágrafo.
- Alinhamento.
- Margens.
- Cabeçalhos.
- Rodapés.
- Numeração de páginas.
- Estilo dos títulos de capítulos.
- Separadores de cena.
- Quebras de página.
- Início de capítulos em páginas ímpares ou direitas.
- Aparência dos elementos pré e pós-textuais.

Crie inicialmente três templates oficiais:

1. **Classic Novel:** diagramação tradicional para romances.
2. **Modern Novel:** aparência contemporânea e minimalista.
3. **Classic Horror:** identidade visual clássica para obras de terror.

Os templates deverão ser diferentes de verdade, e não apenas possuir nomes diferentes.

### Estrutura de templates

Utilize uma estrutura de arquivos semelhante a:

templates/
  classic-novel/
    template.json
    theme.css
    fonts/
    assets/
    preview/

  modern-novel/
    template.json
    theme.css
    fonts/
    assets/
    preview/

  classic-horror/
    template.json
    theme.css
    fonts/
    assets/
    preview/

O arquivo template.json conterá os metadados e as opções configuráveis.

O theme.css conterá as regras de apresentação.

Não misture o conceito de gênero literário com o conceito de estilo editorial.

Um romance de terror poderá utilizar qualquer template disponível.

Inicialmente, templates serão desenvolvidos e disponibilizados pelo próprio sistema. Não permita execução de JavaScript arbitrário enviado por usuários.

## 3.5. Formatos físicos

O formato físico deve ser independente do template.

Implemente suporte inicial a:

- A4.
- A5.
- 14 × 21 cm.
- 16 × 23 cm.

Permita que o usuário selecione o formato no momento da configuração do livro.

O sistema deverá separar:

- Estilo editorial.
- Dimensões físicas.
- Margens.
- Tipografia.
- Perfil de impressão.

Implemente margens espelhadas para livros impressos, quando apropriado.

Considere que futuramente serão adicionados perfis específicos para impressão profissional, com sangrias, marcas de corte e configurações de lombada.

Não tente implementar todas essas particularidades no MVP.

---

# 4. MOTOR DE PUBLICAÇÃO: VIVLIOSTYLE

O Vivliostyle deverá ser responsável pela composição tipográfica e geração dos arquivos finais.

Essa funcionalidade não pode ser simulada.

O sistema deverá efetivamente produzir PDFs utilizando o Vivliostyle CLI.

Implemente um módulo independente chamado Publication Engine.

O pipeline de publicação deverá funcionar da seguinte maneira:

1. Carregar os metadados do livro.
2. Carregar seus elementos editoriais.
3. Carregar o conteúdo JSON do Tiptap.
4. Validar o conteúdo.
5. Organizar os elementos na ordem correta.
6. Converter o conteúdo para HTML semântico.
7. Aplicar o template escolhido.
8. Aplicar o formato físico e as configurações de impressão.
9. Gerar os arquivos HTML e CSS necessários.
10. Executar o Vivliostyle.
11. Verificar se a exportação foi concluída corretamente.
12. Disponibilizar o PDF para download.

O HTML deverá ser semanticamente organizado.

Exemplo conceitual:

```html
<article class="book">
  <section class="frontmatter">
    ...
  </section>

  <section class="chapter">
    <h1>Capítulo 1</h1>
    ...
  </section>

  <section class="chapter">
    <h1>Capítulo 2</h1>
    ...
  </section>

  <section class="backmatter">
    ...
  </section>
</article>
```

Utilize os mecanismos de paginação CSS compatíveis com o Vivliostyle.

Considere:

- @page.
- break-before.
- break-after.
- break-inside.
- Páginas pares e ímpares.
- Margens de impressão.
- Cabeçalhos e rodapés.
- Paginação.
- Controle de viúvas e órfãs.

Pesquise na documentação oficial as funcionalidades específicas do Vivliostyle antes de implementá-las.

### Segurança da exportação

Execute o processo de publicação em um ambiente controlado.

Não monte comandos de shell concatenando conteúdo fornecido pelo usuário.

Utilize execução de processos com argumentos separados e validação de caminhos.

Evite permitir execução de código arbitrário nos templates.

### Histórico de exportações

Registre cada exportação, incluindo:

- Livro.
- Template utilizado.
- Formato físico.
- Data da exportação.
- Status.
- Caminho do arquivo gerado.
- Eventuais mensagens de erro.
- Identificação da versão do manuscrito.

O autor deverá conseguir consultar suas exportações anteriores.

---

# 5. PRÉ-VISUALIZAÇÃO

Implemente uma funcionalidade de visualização da publicação antes da exportação definitiva.

O sistema deverá oferecer dois ambientes:

**Modo escrita:**
Editor convencional, otimizado para escrever e editar o manuscrito.

**Modo publicação:**
Visualização do livro diagramado, com páginas, margens, tipografia, cabeçalhos, rodapés e numeração.

Sempre que possível, utilize o próprio Vivliostyle também para a pré-visualização.

Não construa uma simulação visual independente que produza resultados diferentes do PDF final.

A prévia e a exportação devem utilizar as mesmas regras de composição.

---

# 6. BANCO DE DADOS E MODELO DE DADOS

Crie um schema Prisma organizado.

As entidades principais serão:

### User
- id
- email
- displayName
- createdAt

### Book
- id
- ownerId
- title
- subtitle
- author
- description
- language
- createdAt
- updatedAt

### BookSection
- id
- bookId
- type
- title
- position
- content

### Asset
- id
- bookId
- filename
- mimeType
- path
- altText

### BookDesign
- id
- bookId
- themeId
- trimSize
- printProfile
- customOptions

### ExportJob
- id
- bookId
- status
- format
- createdAt
- outputPath
- errorLog

Adapte o modelo conforme necessário, preservando as responsabilidades de cada entidade.

O conteúdo dos capítulos deverá ser JSON estruturado.

Crie migrations e seed inicial para desenvolvimento.

Como a autenticação ainda não será implementada, permita utilizar a aplicação em um ambiente de desenvolvimento local com uma biblioteca de demonstração.

Mantenha o modelo preparado para receber múltiplos usuários futuramente.

---

# 7. ARQUITETURA PREPARADA PARA GITHUB

Não implemente login pelo GitHub agora.

Entretanto, a arquitetura deverá ser preparada para que futuramente seja possível armazenar os livros nos repositórios pessoais dos autores.

Não deixe o código depender diretamente de uma única estratégia de armazenamento.

Crie uma abstração semelhante a:

```ts
interface BookStorage {
  getBook(id: string): Promise<Book>;
  saveBook(book: Book): Promise<void>;
  deleteBook(id: string): Promise<void>;
  listBooks(): Promise<Book[]>;
}
```

A implementação inicial utilizará o PostgreSQL.

No futuro poderá existir uma implementação baseada no GitHub.

A estrutura interna de um livro deverá ser portável, utilizando arquivos JSON e arquivos de mídia.

O usuário deverá futuramente conseguir sincronizar seu conteúdo com repositórios privados.

Não implemente commits automáticos a cada alteração de texto. A sincronização deverá ocorrer em momentos apropriados, preservando o histórico do Git.

---

# 8. INTERFACE E EXPERIÊNCIA DO USUÁRIO

A interface deverá possuir aparência profissional, moderna e minimalista.

Não quero uma interface genérica com excesso de cards, gradientes, cores chamativas ou elementos decorativos sem função.

O público-alvo são escritores.

A experiência deve transmitir concentração, organização e qualidade editorial.

Crie inicialmente as seguintes páginas:

### Dashboard

Biblioteca de livros, com:
- Cards de livros.
- Capa.
- Título.
- Autor.
- Número de capítulos.
- Última atualização.
- Botão para criar um livro.

### Página do livro

Área de gerenciamento de um projeto específico.

Deverá conter:
- Informações gerais.
- Árvore de capítulos e partes.
- Acesso ao editor.
- Configurações de diagramação.
- Histórico de exportações.

### Editor

Layout de três áreas, quando adequado:

- Sidebar com a estrutura do livro.
- Área central de edição.
- Painel secundário com configurações ou informações contextuais.

A interface deve priorizar o espaço de escrita.

### Galeria de templates

Apresente:
- Nome do template.
- Descrição.
- Prévia visual.
- Características tipográficas.
- Botão para selecionar.

### Configurações de publicação

Apresente:
- Template selecionado.
- Formato físico.
- Configurações tipográficas disponíveis.
- Margens.
- Opções editoriais.
- Botão para gerar PDF.

### Exportações

Histórico de PDFs gerados e seus respectivos status.

Implemente estados de carregamento, erros, confirmações e notificações.

A interface deve ser responsiva, embora o ambiente desktop seja a prioridade, especialmente para o editor.

Toda a aplicação deve utilizar português do Brasil.

---

# 9. ESTRUTURA SUGERIDA DO PROJETO

Utilize um monorepositório com pnpm.

Estrutura de referência:

```text
bookmaker/
│
├── apps/
│   ├── web/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   │   ├── dashboard/
│   │   │   ├── books/
│   │   │   ├── editor/
│   │   │   ├── templates/
│   │   │   └── exports/
│   │   └── lib/
│   │
│   └── renderer/
│       ├── src/
│       │   ├── compiler/
│       │   ├── html/
│       │   ├── validation/
│       │   └── vivliostyle/
│       └── Dockerfile
│
├── packages/
│   ├── book-schema/
│   ├── editor/
│   ├── publication-engine/
│   ├── template-system/
│   └── shared/
│
├── templates/
│   ├── classic-novel/
│   ├── modern-novel/
│   └── classic-horror/
│
├── database/
│   └── schema/
│
├── tests/
│   ├── unit/
│   └── publication/
│
├── package.json
└── pnpm-workspace.yaml
```

Você pode modificar essa estrutura caso encontre uma solução melhor, mas preserve a separação lógica entre interface, dados, editor, templates e motor de publicação.

Não crie abstrações vazias ou arquivos desnecessários apenas para seguir essa árvore literalmente.

---

# 10. TESTES E QUALIDADE

Implemente testes reais.

Priorize os seguintes cenários:

1. Criar um livro.
2. Adicionar capítulos.
3. Editar um capítulo.
4. Salvar o conteúdo.
5. Reabrir o livro e recuperar o conteúdo.
6. Reordenar capítulos.
7. Selecionar outro template.
8. Alterar o formato físico.
9. Gerar um PDF real.
10. Verificar se o PDF foi criado corretamente.

Crie um livro de demonstração com pelo menos três capítulos, diálogos, citações e separadores de cena.

Utilize esse livro para testar o motor de publicação.

A geração de PDF deve ser validada com arquivos reais, não apenas mocks.

Também crie verificações visuais quando possível, para identificar problemas de quebra de página, texto cortado, imagens deslocadas e elementos sobrepostos.

---

# 11. PLANO DE IMPLEMENTAÇÃO

Não tente desenvolver tudo de uma única vez sem verificar cada camada.

Trabalhe por etapas, mas implemente efetivamente cada uma.

### Etapa 1 — Fundação

- Criar estrutura do projeto.
- Configurar Next.js.
- Configurar TypeScript.
- Configurar PostgreSQL e Prisma.
- Configurar Tailwind.
- Configurar validação.
- Criar migrations.
- Criar dados de demonstração.

### Etapa 2 — Gerenciamento de livros

- Dashboard.
- CRUD de livros.
- Estrutura editorial.
- CRUD de capítulos.
- Reordenação.

### Etapa 3 — Editor

- Integrar Tiptap.
- Implementar extensões.
- Implementar salvamento automático.
- Implementar recuperação de conteúdo.
- Implementar histórico inicial.

### Etapa 4 — Templates

- Criar sistema de carregamento de templates.
- Criar manifesto JSON.
- Criar três templates funcionais.
- Implementar seleção de formato físico.

### Etapa 5 — Motor de publicação

Esta etapa é crítica.

- Converter documentos JSON para HTML.
- Aplicar templates.
- Aplicar CSS de impressão.
- Integrar Vivliostyle.
- Gerar PDFs.
- Tratar erros.
- Registrar exportações.

### Etapa 6 — Pré-visualização e refinamento

- Implementar visualização paginada.
- Comparar prévia com PDF.
- Corrigir problemas de composição.
- Melhorar a interface.
- Executar testes completos.

---

# 12. CRITÉRIOS DE ACEITAÇÃO DO MVP

Considere o MVP concluído somente quando for possível:

- Abrir a aplicação localmente.
- Acessar uma biblioteca de livros.
- Criar múltiplos livros.
- Criar, editar e reordenar capítulos.
- Escrever conteúdo com o Tiptap.
- Fechar e reabrir a aplicação sem perder os textos persistidos.
- Selecionar pelo menos três templates diferentes.
- Selecionar formatos físicos diferentes.
- Gerar PDFs reais utilizando Vivliostyle.
- Visualizar o resultado diagramado.
- Consultar o histórico de exportações.

O PDF deve possuir:
- Dimensões físicas corretas.
- Tipografia aplicada.
- Margens adequadas.
- Capítulos organizados.
- Quebras de página funcionais.
- Numeração de páginas.
- Elementos editoriais corretamente formatados.

Não considere concluído um recurso que exista apenas visualmente na interface.

---

# 13. REGRAS DE TRABALHO

Siga rigorosamente estas orientações durante o desenvolvimento:

1. Antes de modificar arquivos, inspecione o ambiente e verifique se já existe código. Preserve funcionalidades existentes.
2. Caso o projeto esteja vazio, inicialize sua estrutura.
3. Apresente um plano técnico curto e depois comece a implementar.
4. Não pare depois de apresentar o planejamento. Escreva código funcional.
5. Não faça perguntas desnecessárias. Quando houver decisões em aberto, escolha a alternativa mais simples e registre a decisão.
6. Não implemente funcionalidades futuras antes de concluir o núcleo do MVP.
7. Não utilize dados falsos para simular recursos que deveriam funcionar.
8. Não deixe botões sem funcionalidade.
9. Não utilize APIs pagas.
10. Não introduza dependências desnecessárias.
11. Não sacrifique a qualidade da arquitetura em nome de rapidez.
12. Teste cada módulo antes de avançar.
13. Corrija erros encontrados em vez de simplesmente documentá-los.
14. Mantenha o projeto executável durante o desenvolvimento.
15. Não utilize uma versão fictícia ou simplificada do Vivliostyle para fingir que a exportação funciona.
16. Documente comandos de instalação, configuração e execução.
17. Crie um README.md completo.
18. Mantenha as dependências e configurações compatíveis.

Se não conseguir implementar alguma funcionalidade, explique objetivamente o motivo e implemente a melhor alternativa funcional disponível.

---

# 14. ENTREGA FINAL

Ao terminar, apresente:

1. Resumo da arquitetura implementada.
2. Estrutura de pastas.
3. Funcionalidades concluídas.
4. Funcionalidades ainda pendentes.
5. Instruções para instalar dependências.
6. Instruções para configurar e iniciar o banco de dados.
7. Comandos para executar a aplicação.
8. Comandos para executar os testes.
9. Instruções para gerar um PDF.
10. Problemas conhecidos e limitações.

Priorize entregar um MVP realmente funcional, em vez de uma aplicação enorme e incompleta.

**OBJETIVO FINAL: construir uma ferramenta na qual um escritor possa escrever um livro, escolher como deseja que ele seja apresentado e receber um PDF profissional sem precisar realizar manualmente o trabalho de diagramação.**