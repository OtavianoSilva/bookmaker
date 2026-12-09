export function migrationStatusMessage(output: string, exitCode: number | null): string | null {
  if (/not yet been applied|pending migration/i.test(output)) {
    return "Há migrations pendentes no banco. Rode pnpm db:migrate antes de iniciar o servidor.";
  }
  if (exitCode !== 0) {
    return `Não foi possível verificar o status das migrations (código ${exitCode ?? "indisponível"}). Confira o PostgreSQL e rode pnpm db:migrate se houver migrations pendentes.`;
  }
  return null;
}
