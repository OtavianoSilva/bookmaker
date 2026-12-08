import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bookmaker — Escrita e publicação",
  description: "Um espaço organizado para escrever e preparar livros para publicação.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
