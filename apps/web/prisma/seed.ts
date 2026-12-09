import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, SectionType } from "../src/generated/prisma/client";
import { DEFAULT_BOOK_DESIGN } from "@bookmaker/book-schema";
import { createResolvedBookDesign, resolvedDesignOptions } from "../src/server/books/resolved-design";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL não está definida.");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const demoChapters = [
  {
    title: "A estrada",
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "A estrada desaparecia sob a neblina quando Clara avistou a casa entre as árvores." }] },
        { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Há lugares que continuam esperando por nós." }] }] },
        { type: "paragraph", content: [{ type: "text", text: "Ela guardou o mapa e seguiu a pé." }] },
      ],
    },
  },
  {
    title: "A visita",
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "A porta se abriu antes que Clara pudesse bater." }] },
        { type: "paragraph", content: [{ type: "text", text: "— Você demorou — disse a mulher no corredor." }] },
        { type: "paragraph", content: [{ type: "text", text: "— Eu nunca estive aqui — respondeu Clara." }] },
        { type: "paragraph", content: [{ type: "text", text: "A mulher sorriu como quem já conhecia aquela resposta." }] },
      ],
    },
  },
  {
    title: "Depois da meia-noite",
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "À meia-noite, três batidas vieram do andar de cima." }] },
        { type: "horizontalRule" },
        { type: "paragraph", content: [{ type: "text", text: "Clara contou até dez. A casa ficou em silêncio." }] },
        { type: "paragraph", content: [{ type: "text", text: "Então as batidas começaram outra vez, agora do lado de dentro da parede." }] },
      ],
    },
  },
];

async function main() {
  const user = await prisma.user.upsert({
    where: { email: "autora@bookmaker.local" },
    update: { displayName: "Autora de demonstração" },
    create: { email: "autora@bookmaker.local", displayName: "Autora de demonstração" },
  });
  const book = await prisma.book.upsert({
    where: { id: "bookmaker-demo-book" },
    update: { title: "A Casa entre as Árvores", author: "Autora de demonstração" },
    create: {
      id: "bookmaker-demo-book",
      ownerId: user.id,
      title: "A Casa entre as Árvores",
      subtitle: "Um manuscrito de demonstração",
      author: "Autora de demonstração",
      description: "Livro inicial para conhecer a estrutura editorial do Bookmaker.",
      language: "pt-BR",
    },
  });
  for (const [index, chapter] of demoChapters.entries()) {
    await prisma.bookSection.upsert({
      where: { bookId_position: { bookId: book.id, position: index } },
      update: { title: chapter.title, type: SectionType.CHAPTER, content: chapter.content },
      create: { bookId: book.id, title: chapter.title, type: SectionType.CHAPTER, position: index, content: chapter.content },
    });
  }
  const resolvedDesign = await createResolvedBookDesign(DEFAULT_BOOK_DESIGN);
  await prisma.bookDesign.upsert({
    where: { bookId: book.id },
    update: {},
    create: { bookId: book.id, themeId: DEFAULT_BOOK_DESIGN.templateId, trimSize: DEFAULT_BOOK_DESIGN.formatId, customOptions: resolvedDesignOptions(resolvedDesign) },
  });
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });


