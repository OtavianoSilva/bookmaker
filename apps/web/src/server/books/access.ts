import { prisma } from "@/lib/prisma";

export const CURRENT_USER_EMAIL = process.env.BOOKMAKER_LOCAL_USER_EMAIL ?? "autora@bookmaker.local";

export function getCurrentUser() {
  return prisma.user.findUnique({
    where: { email: CURRENT_USER_EMAIL },
    select: { id: true, email: true, displayName: true },
  });
}

export async function requireOwnedBook(bookId: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  return prisma.book.findFirst({ where: { id: bookId, ownerId: user.id }, select: { id: true, ownerId: true } });
}
