import type { BookInput } from "@bookmaker/book-schema";

export type StoredBook = BookInput & {
  id: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
};

/** Contrato de persistência portável; a aplicação não depende do ORM. */
export interface BookStorage {
  getBook(id: string): Promise<StoredBook | null>;
  saveBook(book: BookInput & { id?: string; ownerId: string }): Promise<StoredBook>;
  deleteBook(id: string): Promise<void>;
  listBooks(ownerId: string): Promise<StoredBook[]>;
}
