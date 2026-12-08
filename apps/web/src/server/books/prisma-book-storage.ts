import type { BookInput } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import type { BookStorage, StoredBook } from "./storage";

export const prismaBookStorage: BookStorage = {
  async getBook(id) {
    return prisma.book.findUnique({ where: { id } });
  },

  async listBooks(ownerId) {
    return prisma.book.findMany({ where: { ownerId }, orderBy: { updatedAt: "desc" } });
  },

  async saveBook(input: BookInput & { id?: string; ownerId: string }): Promise<StoredBook> {
    const data = {
      title: input.title,
      subtitle: input.subtitle ?? null,
      author: input.author,
      description: input.description ?? null,
      language: input.language,
    };
    if (input.id) {
      return prisma.book.update({ where: { id: input.id, ownerId: input.ownerId }, data });
    }
    return prisma.book.create({ data: { ...data, ownerId: input.ownerId } });
  },

  async deleteBook(id) {
    await prisma.book.delete({ where: { id } });
  },
};
