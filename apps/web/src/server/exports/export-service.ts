import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { BookDesignSelectionSchema } from "@bookmaker/book-schema";
import { parseResolvedDesignCompatible, ResolvedDesignSchema, listPublicationFontAssets, type ResolvedDesign } from "@bookmaker/publication-engine";
import { createPublicationPackage } from "@bookmaker/publication-engine/package";
import { createVivliostyleRunner, VIVLIOSTYLE_VERSION } from "@bookmaker/publication-engine/runner";
import { prisma } from "@/lib/prisma";
import { CURRENT_USER_EMAIL } from "@/server/books/access";
import { createResolvedBookDesign, InvalidStoredDesignError, readResolvedBookDesign } from "@/server/books/resolved-design";

const messages: Record<string, string> = {
  INTERRUPTED: "A exportação foi interrompida pela reinicialização do servidor.",
  PACKAGE_MISSING: "O pacote congelado da exportação não está disponível.",
  INVALID_DOCUMENT: "O documento contém uma seção inválida.",
  TIMEOUT: "A exportação excedeu o tempo limite.",
  RUNNER_START: "Não foi possível iniciar o motor de publicação.",
  VIVLIOSTYLE_FAILED: "O motor de publicação não conseguiu gerar o PDF.",
  INVALID_OUTPUT: "O motor de publicação produziu um PDF inválido.",
};
export class ExportServiceError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}
type QueuedJob = { id: string; bookId: string; contentHash: string | null; packageKey: string | null; resolvedDesign?: unknown };
export type ExportStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
const root = () => path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.BOOKMAKER_EXPORT_STORAGE_DIR ?? "../../storage/exports");
const intEnv = (key: string, fallback: number, min: number, max: number) => {
  const raw = process.env[key], number = raw ? Number(raw) : fallback;
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error(key + " está fora dos limites permitidos.");
  return number;
};
function canonical(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string, unknown>;
  return "{" + Object.keys(object).sort().map((key) => JSON.stringify(key) + ":" + canonical(object[key])).join(",") + "}";
}
export function resolveStorageKey(base: string, key: string): string {
  if (!key || path.isAbsolute(key) || key.includes("\\") || key.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("Chave de armazenamento inválida.");
  const result = path.resolve(base, ...key.split("/")), relative = path.relative(path.resolve(base), result);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) throw new Error("Caminho fora do armazenamento controlado.");
  return result;
}

export async function readCompletedExportPdf(bookId: string, jobId: string) {
  const job = await prisma.exportJob.findFirst({
    where: { id: jobId, bookId },
    select: { status: true, outputKey: true, outputSize: true },
  });
  if (!job) throw new ExportServiceError("EXPORT_NOT_FOUND", "Exportação não encontrada.");
  if (job.status !== "SUCCEEDED" || !job.outputKey) {
    throw new ExportServiceError("EXPORT_NOT_READY", "A exportação ainda não está concluída.");
  }
  if (!/^pdf\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i.test(job.outputKey)) {
    throw new ExportServiceError("EXPORT_FILE_INVALID", "O arquivo PDF não pôde ser validado.");
  }

  let filePath: string;
  try {
    const storageRoot = await realpath(root());
    filePath = resolveStorageKey(storageRoot, job.outputKey);
    const resolvedFile = await realpath(filePath);
    const relative = path.relative(storageRoot, resolvedFile);
    if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
      throw new ExportServiceError("EXPORT_FILE_INVALID", "O arquivo PDF não pôde ser validado.");
    }
    filePath = resolvedFile;
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile() || fileInfo.size <= 0 || fileInfo.size !== job.outputSize) {
      throw new ExportServiceError("EXPORT_FILE_INVALID", "O arquivo PDF não pôde ser validado.");
    }
    const bytes = await readFile(filePath);
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new ExportServiceError("EXPORT_FILE_INVALID", "O arquivo PDF não pôde ser validado.");
    }
    return bytes;
  } catch (error) {
    if (error instanceof ExportServiceError) throw error;
    if (error && typeof error === "object" && "code" in error && ["ENOENT", "ENOTDIR"].includes(String(error.code))) {
      throw new ExportServiceError("EXPORT_FILE_MISSING", "O arquivo PDF não está mais disponível.");
    }
    throw new ExportServiceError("EXPORT_FILE_INVALID", "O arquivo PDF não pôde ser validado.");
  }
}
const allowedPrevious: Record<ExportStatus, ExportStatus[]> = { QUEUED: [], RUNNING: ["QUEUED"], SUCCEEDED: ["RUNNING"], FAILED: ["QUEUED", "RUNNING"] };
export async function transitionExportJob(jobId: string, expected: ExportStatus, next: ExportStatus, data: Record<string, unknown> = {}): Promise<boolean> {
  if (!allowedPrevious[next].includes(expected)) throw new ExportServiceError("INVALID_TRANSITION", "Transição de exportação inválida.");
  const changed = await prisma.exportJob.updateMany({ where: { id: jobId, status: expected }, data: { ...data, status: next } as never });
  return changed.count === 1;
}

export async function enqueueBookExport(bookId: string) {
  const maxQueued = intEnv("BOOKMAKER_EXPORT_QUEUE_LIMIT", 20, 1, 10_000);
  let packageKey: string | undefined;
  try {
    const created = await prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe("SELECT 1 FROM (SELECT pg_advisory_xact_lock(874563210)) AS queue_lock");
      const user = await tx.user.findUnique({ where: { email: CURRENT_USER_EMAIL }, select: { id: true } });
      if (!user) throw new ExportServiceError("BOOK_NOT_FOUND", "Livro não encontrado.");
      const book = await tx.book.findFirst({ where: { id: bookId, ownerId: user.id }, include: { sections: { orderBy: { position: "asc" } }, design: true } });
      if (!book) throw new ExportServiceError("BOOK_NOT_FOUND", "Livro não encontrado.");
      if (await tx.exportJob.count({ where: { status: "QUEUED" } }) >= maxQueued) throw new ExportServiceError("QUEUE_FULL", "A fila de exportação atingiu o limite. Tente novamente mais tarde.");
      const selection = BookDesignSelectionSchema.parse({ templateId: book.design?.themeId ?? "classic-novel", formatId: book.design?.trimSize ?? "A5" });
      let design: ResolvedDesign;
      try {
        design = book.design ? await readResolvedBookDesign(selection, book.design.customOptions) : await createResolvedBookDesign(selection);
      } catch (error) {
        if (error instanceof InvalidStoredDesignError) throw new ExportServiceError("INVALID_DESIGN", error.message);
        throw error;
      }
      const publicationBook = { title: book.title, subtitle: book.subtitle ?? undefined, author: book.author, language: book.language,
        sections: book.sections.map(({ id, type, title, position, content }) => ({ id, type, title, position, content })) };
      const contentHash = createHash("sha256").update(canonical({ book: publicationBook, design })).digest("hex");
      const id = randomUUID(), workspace = path.resolve(process.cwd(), "../..");
      let publication;
      try {
        publication = await createPublicationPackage({ book: publicationBook, design, outputRoot: path.join(root(), "packages", id),
          fontSourceDirectory: path.join(workspace, "templates", "fonts") });
      } catch (error) {
        const section = error instanceof Error ? error.message.match(/seção (\d+)/i)?.[1] : undefined;
        throw new ExportServiceError("INVALID_DOCUMENT", section ? "Documento inválido na seção " + section + "." : "O conteúdo ou design não pode ser publicado.");
      }
      packageKey = path.relative(root(), publication.directory).split(path.sep).join("/");
      const packageHash = await packageDigest(publication.directory, design);
      await writeFile(path.join(publication.directory, "content.sha256"), contentHash + "\n" + packageHash, "utf8");
      return tx.exportJob.create({ data: { id, bookId: book.id, status: "QUEUED", themeId: design.templateId, trimSize: design.formatId,
        resolvedDesign: JSON.parse(JSON.stringify(design)), contentHash, packageKey }, select: { id: true, contentHash: true } });
    }, { isolationLevel: "Serializable", timeout: 60_000 });
    schedulePump();
    return { id: created.id, status: "QUEUED" as const, contentHash: created.contentHash! };
  } catch (error) {
    if (packageKey) await rm(resolveStorageKey(root(), packageKey), { recursive: true, force: true });
    throw error;
  }
}

async function cliPath(): Promise<string> {
  const workspace = path.resolve(process.cwd(), "../.."), directory = path.join(workspace, "node_modules", "@vivliostyle", "cli");
  const metadata = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8")) as { version?: string; bin?: string | Record<string, string> };
  if (metadata.version !== VIVLIOSTYLE_VERSION) throw new ExportServiceError("RUNNER_START", "A versão do motor de publicação é incompatível.");
  const relative = typeof metadata.bin === "string" ? metadata.bin : metadata.bin?.vivliostyle;
  if (!relative) throw new ExportServiceError("RUNNER_START", "Executável do motor de publicação ausente.");
  const resolved = path.resolve(directory, relative);
  if (!resolved.startsWith(directory + path.sep)) throw new ExportServiceError("RUNNER_START", "Executável do motor de publicação inválido.");
  return resolved;
}
async function packageIntact(job: QueuedJob): Promise<boolean> {
  try {
    if (!job.packageKey || !job.contentHash) return false;
    const directory = resolveStorageKey(root(), job.packageKey);
    const design = parseResolvedDesignCompatible(job.resolvedDesign);
    const marker = (await readFile(path.join(directory, "content.sha256"), "utf8")).split("\n");
    if (marker[0] !== job.contentHash || !marker[1]) return false;
    return await packageDigest(directory, design) === marker[1];
  } catch { return false; }
}
async function packageDigest(directory: string, design: unknown): Promise<string> {
  const parsedDesign = ResolvedDesignSchema.parse(design);
  const files = ["index.html", "publication.css", ...listPublicationFontAssets(parsedDesign)].sort();
  const digest = createHash("sha256");
  for (const file of files) {
    const packageFile = file.startsWith("index.") || file.startsWith("publication.") ? file : path.join("fonts", file);
    const candidate = path.resolve(directory, packageFile), relative = path.relative(path.resolve(directory), candidate);
    if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative) || !(await stat(candidate)).isFile()) throw new Error("Pacote de publicação inválido.");
    digest.update(file).update("\0").update(await readFile(candidate));
  }
  return digest.digest("hex");
}
export async function claimNextExportJob(): Promise<QueuedJob | null> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRawUnsafe("SELECT 1 FROM (SELECT pg_advisory_xact_lock(874563211)) AS claim_lock");
    await tx.exportQueueGate.createMany({ data: [{ id: 1 }], skipDuplicates: true });
    const gateRow = await tx.exportQueueGate.findUnique({ where: { id: 1 }, select: { runningJobId: true } });
    if (gateRow?.runningJobId !== null) return null;
    const job = await tx.exportJob.findFirst({ where: { status: "QUEUED" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, bookId: true, contentHash: true, packageKey: true, resolvedDesign: true } });
    if (!job) return null;
    const gate = await tx.exportQueueGate.updateMany({ where: { id: 1, runningJobId: null }, data: { runningJobId: job.id } });
    if (!gate.count) return null;
    const updated = await tx.exportJob.updateMany({ where: { id: job.id, status: "QUEUED" }, data: { status: "RUNNING", startedAt: new Date() } });
    if (!updated.count) { await tx.exportQueueGate.updateMany({ where: { id: 1, runningJobId: job.id }, data: { runningJobId: null } }); return null; }
    return job;
  });
}
async function fail(id: string, code: string) {
  await transitionExportJob(id, "RUNNING", "FAILED", { finishedAt: new Date(), errorCode: code,
    errorMessage: messages[code] ?? "A exportação não pôde ser concluída.", packageKey: null });
}
async function execute(job: QueuedJob): Promise<void> {
  const temporary = path.join(root(), "temporary", randomUUID()), packagePath = job.packageKey ? resolveStorageKey(root(), job.packageKey) : "";
  let outputKey: string | undefined;
  let stagedPath: string | undefined;
  try {
    if (!(await packageIntact(job))) { await fail(job.id, "PACKAGE_MISSING"); return; }
    await mkdir(temporary, { recursive: true });
    await copyTree(packagePath, temporary);
    const output = path.join(temporary, "book.pdf");
    await createVivliostyleRunner({ cliPath: await cliPath() })({ inputFile: path.join(temporary, "index.html"), outputFile: output, cwd: temporary,
      timeoutMs: intEnv("BOOKMAKER_EXPORT_TIMEOUT_MS", 180_000, 1_000, 900_000) });
    const bytes = await readFile(output);
    if (!bytes.length || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new ExportServiceError("INVALID_OUTPUT", messages.INVALID_OUTPUT!);
    outputKey = "pdf/" + randomUUID() + ".pdf";
    const destination = resolveStorageKey(root(), outputKey);
    await mkdir(path.dirname(destination), { recursive: true });
    stagedPath = destination + ".tmp";
    await copyFile(output, stagedPath);
    const check = await readFile(/* turbopackIgnore: true */ stagedPath);
    if (!check.length || check.subarray(0, 5).toString("ascii") !== "%PDF-") throw new ExportServiceError("INVALID_OUTPUT", messages.INVALID_OUTPUT!);
    await rename(stagedPath, destination);
    stagedPath = undefined;
    const completed = await transitionExportJob(job.id, "RUNNING", "SUCCEEDED", { finishedAt: new Date(), outputKey, outputSize: check.length, packageKey: null });
    if (!completed) await rm(destination, { force: true }); else await enforceExportRetention(job.bookId).catch(() => undefined);
  } catch (error) {
    const candidate = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const code = ["TIMEOUT", "RUNNER_START", "VIVLIOSTYLE_FAILED"].includes(candidate) ? candidate : error instanceof ExportServiceError ? error.code : "VIVLIOSTYLE_FAILED";
    if (error && typeof error === "object" && "stderrTail" in error && typeof error.stderrTail === "string" && error.stderrTail) {
      console.error("Diagnóstico final do Vivliostyle:", error.stderrTail.slice(-4_096));
    }
    await fail(job.id, code).catch(() => undefined);
    if (outputKey) await rm(resolveStorageKey(root(), outputKey), { force: true }).catch(() => undefined);
  } finally {
    if (stagedPath) await rm(stagedPath, { force: true }).catch(() => undefined);
    await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
    if (job.packageKey) await rm(packagePath, { recursive: true, force: true }).catch(() => undefined);
    await prisma.exportQueueGate.updateMany({ where: { id: 1, runningJobId: job.id }, data: { runningJobId: null } }).catch(() => undefined);
  }
}
async function copyTree(source: string, destination: string): Promise<void> {
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name), to = path.join(destination, entry.name);
    if (entry.isDirectory()) await copyTree(from, to); else if (entry.isFile()) await copyFile(from, to); else throw new Error("Pacote inválido.");
  }
}
export async function enforceExportRetention(bookId: string): Promise<void> {
  const count = intEnv("BOOKMAKER_EXPORT_RETENTION", 10, 1, 1_000);
  const older = await prisma.exportJob.findMany({ where: { bookId, status: "SUCCEEDED", outputKey: { not: null } },
    orderBy: [{ finishedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }], skip: count, select: { outputKey: true } });
  for (const job of older) if (job.outputKey) await rm(resolveStorageKey(root(), job.outputKey), { force: true });
}
export async function removeExportFileKeys(keys: string[]): Promise<void> {
  for (const key of keys) await rm(resolveStorageKey(root(), key), { recursive: true, force: true }).catch(() => undefined);
}
export async function recoverAndRunExports(): Promise<void> {
  await mkdir(root(), { recursive: true });
  const orphaned = await prisma.exportJob.findMany({ where: { status: "RUNNING" }, select: { packageKey: true } });
  await prisma.$transaction(async (tx) => {
    await tx.exportJob.updateMany({ where: { status: "RUNNING" }, data: { status: "FAILED", finishedAt: new Date(), errorCode: "INTERRUPTED",
      errorMessage: messages.INTERRUPTED, packageKey: null } });
    await tx.exportQueueGate.upsert({ where: { id: 1 }, create: { id: 1 }, update: { runningJobId: null } });
  });
  for (const job of orphaned) if (job.packageKey) await rm(resolveStorageKey(root(), job.packageKey), { recursive: true, force: true }).catch(() => undefined);
  await rm(path.join(root(), "temporary"), { recursive: true, force: true }).catch(() => undefined);
  const jobs = await prisma.exportJob.findMany({ where: { status: "QUEUED" }, select: { id: true, bookId: true, contentHash: true, packageKey: true, resolvedDesign: true } });
  for (const job of jobs) if (!(await packageIntact(job))) await prisma.exportJob.updateMany({ where: { id: job.id, status: "QUEUED" },
    data: { status: "FAILED", finishedAt: new Date(), errorCode: "PACKAGE_MISSING", errorMessage: messages.PACKAGE_MISSING, packageKey: null } });
  if (!pollingTimer) { pollingTimer = setInterval(schedulePump, 1_000); pollingTimer.unref(); }
  schedulePump();
}
let pumping = false;
let pumpRequested = false;
let pollingTimer: ReturnType<typeof setInterval> | undefined;
export function schedulePump() {
  pumpRequested = true;
  if (pumping) return;
  void pump().catch(() => console.error("A fila de exportação não conseguiu consultar o próximo job."));
}
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (pumpRequested) {
      pumpRequested = false;
      while (true) {
        const job = await claimNextExportJob();
        if (!job) break;
        await execute(job);
      }
    }
  } finally {
    pumping = false;
  }
}
