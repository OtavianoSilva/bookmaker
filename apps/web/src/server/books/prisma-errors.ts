export function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

export function isPrismaWriteConflict(error: unknown): boolean {
  const code = prismaErrorCode(error);
  if (code === "P2034") return true;
  if (code !== "P2010" || typeof error !== "object" || error === null || !("meta" in error)) return false;
  const meta = error.meta;
  if (typeof meta !== "object" || meta === null || !("driverAdapterError" in meta)) return false;
  const driverError = meta.driverAdapterError;
  if (typeof driverError !== "object" || driverError === null || !("cause" in driverError)) return false;
  const cause = driverError.cause;
  if (typeof cause !== "object" || cause === null || !("originalCode" in cause)) return false;
  return cause.originalCode === "40001" || cause.originalCode === 40001 || cause.originalCode === "40P01";
}

export function isPrismaSnapshotRevisionConflict(error: unknown): boolean {
  if (prismaErrorCode(error) !== "P2002" || typeof error !== "object" || error === null || !("meta" in error)) return false;
  const meta = error.meta;
  if (typeof meta !== "object" || meta === null || !("target" in meta)) return false;
  const target = meta.target;
  if (target === "ManuscriptSnapshot_bookId_revision_key") return true;
  return Array.isArray(target)
    && target.length === 2
    && target.includes("bookId")
    && target.includes("revision");
}
