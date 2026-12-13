import { createHash, randomBytes, timingSafeEqual, randomUUID } from "node:crypto";

const packageGenerationMarginBytes = 1_024;

export type PreviewSessionState = "CREATING" | "ACTIVE" | "EXPIRED" | "UNAVAILABLE";
export type PreviewSession = {
  id: string;
  tokenHash: string;
  bookId: string;
  ownerId: string;
  contentRevisionHash: string;
  revisionIdentity: string;
  designHash: string;
  publicationEngineVersion: string;
  packageHash: string | null;
  packageBytes: number;
  reservedStorageBytes: number;
  sessionDirectory: string;
  packageDirectory: string | null;
  createdAt: number;
  expiresAt: number;
  state: PreviewSessionState;
};

export interface PreviewSessionRegistry {
  getStorageRevision(): number;
  reserve(input: Omit<PreviewSession, "id" | "tokenHash" | "packageHash" | "packageBytes" | "reservedStorageBytes" | "packageDirectory" | "state">, maxPerBook: number, maxPackageBytes: number, maxTotalStorageBytes: number, observedStorageBytes: number, expectedStorageRevision: number): { token: string; session: PreviewSession; packageByteLimit: number };
  activate(token: string, packageDirectory: string, packageHash: string, packageBytes: number): PreviewSession;
  get(token: string, now: number): PreviewSession | null;
  remove(token: string): PreviewSession | null;
  removeExpired(now: number): PreviewSession[];
  getActiveDirectoryIds(): ReadonlySet<string>;
  countForBook(bookId: string, now?: number): number;
  getStorageUsage(): { packageBytes: number; reservedBytes: number };
  renew(token: string, now: number, ttlMs: number): { token: string; session: PreviewSession } | null;
}

export class InMemoryPreviewSessionRegistry implements PreviewSessionRegistry {
  private readonly sessions = new Map<string, PreviewSession>();
  private storageRevision = 0;

  getStorageRevision(): number {
    return this.storageRevision;
  }

  reserve(input: Omit<PreviewSession, "id" | "tokenHash" | "packageHash" | "packageBytes" | "reservedStorageBytes" | "packageDirectory" | "state">, maxPerBook: number, maxPackageBytes: number, maxTotalStorageBytes: number, observedStorageBytes: number, expectedStorageRevision: number) {
    if (expectedStorageRevision !== this.storageRevision) throw new Error("PREVIEW_STORAGE_RETRY");
    if (this.countForBook(input.bookId, input.createdAt) >= maxPerBook) throw new Error("PREVIEW_LIMIT");
    const usage = this.getStorageUsage();
    if (!Number.isSafeInteger(observedStorageBytes) || observedStorageBytes < 0) throw new Error("PREVIEW_STORAGE_LIMIT");
    const availableBytes = maxTotalStorageBytes - observedStorageBytes - usage.reservedBytes;
    const packageByteLimit = Math.min(maxPackageBytes, availableBytes - packageGenerationMarginBytes);
    if (packageByteLimit <= 0) throw new Error("PREVIEW_STORAGE_LIMIT");
    const token = randomBytes(32).toString("base64url");
    const session: PreviewSession = {
      ...input,
      id: randomUUID(),
      tokenHash: hashPreviewToken(token),
      packageHash: null,
      packageBytes: 0,
      reservedStorageBytes: packageByteLimit + packageGenerationMarginBytes,
      packageDirectory: null,
      state: "CREATING",
    };
    this.sessions.set(session.tokenHash, session);
    this.storageRevision++;
    return { token, session, packageByteLimit };
  }

  activate(token: string, packageDirectory: string, packageHash: string, packageBytes: number): PreviewSession {
    const session = this.findByToken(token);
    if (!session || session.state !== "CREATING") throw new Error("PREVIEW_SESSION_UNAVAILABLE");
    if (!Number.isSafeInteger(packageBytes) || packageBytes < 0 || packageBytes > session.reservedStorageBytes) throw new Error("PREVIEW_STORAGE_LIMIT");
    session.packageDirectory = packageDirectory;
    session.packageHash = packageHash;
    session.packageBytes = packageBytes;
    session.reservedStorageBytes = 0;
    session.state = "ACTIVE";
    this.storageRevision++;
    return { ...session };
  }

  get(token: string, now: number): PreviewSession | null {
    const session = this.findByToken(token);
    if (!session) return null;
    if (session.expiresAt <= now) {
      session.state = "EXPIRED";
      return null;
    }
    return session.state === "ACTIVE" ? { ...session } : null;
  }

  remove(token: string): PreviewSession | null {
    const session = this.findByToken(token);
    if (!session) return null;
    this.sessions.delete(session.tokenHash);
    this.storageRevision++;
    return { ...session };
  }

  removeExpired(now: number): PreviewSession[] {
    const expired: PreviewSession[] = [];
    for (const [key, session] of this.sessions) {
      if (session.expiresAt <= now) {
        session.state = "EXPIRED";
        this.sessions.delete(key);
        expired.push({ ...session });
      }
    }
    if (expired.length > 0) this.storageRevision++;
    return expired;
  }

  getActiveDirectoryIds(): ReadonlySet<string> {
    return new Set([...this.sessions.values()].map(({ sessionDirectory }) => sessionDirectory));
  }

  countForBook(bookId: string, now = Date.now()): number {
    return [...this.sessions.values()].filter(({ bookId: candidate, expiresAt }) => candidate === bookId && expiresAt > now).length;
  }

  getStorageUsage(): { packageBytes: number; reservedBytes: number } {
    let packageBytes = 0;
    let reservedBytes = 0;
    for (const session of this.sessions.values()) {
      packageBytes += session.packageBytes;
      reservedBytes += session.reservedStorageBytes;
    }
    return { packageBytes, reservedBytes };
  }

  renew(token: string, now: number, ttlMs: number): { token: string; session: PreviewSession } | null {
    const session = this.get(token, now);
    if (!session || session.state !== "ACTIVE") return null;
    const nextToken = randomBytes(32).toString("base64url");
    this.sessions.delete(session.tokenHash);
    session.tokenHash = hashPreviewToken(nextToken);
    session.expiresAt = now + ttlMs;
    this.sessions.set(session.tokenHash, session);
    return { token: nextToken, session: { ...session } };
  }

  private findByToken(token: string): PreviewSession | null {
    const candidate = Buffer.from(hashPreviewToken(token), "hex");
    for (const session of this.sessions.values()) {
      const stored = Buffer.from(session.tokenHash, "hex");
      if (candidate.length === stored.length && timingSafeEqual(candidate, stored)) return session;
    }
    return null;
  }
}

export function hashPreviewToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

const globalPreviewSessions = globalThis as typeof globalThis & { __bookmakerPreviewSessions?: InMemoryPreviewSessionRegistry };
export const previewSessions = globalPreviewSessions.__bookmakerPreviewSessions ??= new InMemoryPreviewSessionRegistry();
