export function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

export function isPrismaWriteConflict(error: unknown): boolean {
  const code = prismaErrorCode(error);
  return code === "P2034" || code === "P2002";
}
