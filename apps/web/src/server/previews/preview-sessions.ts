import { createHash, randomBytes, timingSafeEqual, randomUUID } from "node:crypto";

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
  sessionDirectory: string;
  packageDirectory: string | null;
  createdAt: number;
  expiresAt: number;
  state: PreviewSessionState;
};

export interface PreviewSessionRegistry {
  reserve(input: Omit<PreviewSession, "id" | "tokenHash" | "packageHash" | "packageDirectory" | "state">, maxPerBook: number): { token: string; session: PreviewSession };
  activate(token: string, packageDirectory: string, packageHash: string): PreviewSession;
  get(token: string, now: number): PreviewSession | null;
  remove(token: string): PreviewSession | null;
  removeExpired(now: number): PreviewSession[];
  getActiveDirectoryIds(): ReadonlySet<string>;
  countForBook(bookId: string): number;
}

export class InMemoryPreviewSessionRegistry implements PreviewSessionRegistry {
  private readonly sessions = new Map<string, PreviewSession>();

  reserve(input: Omit<PreviewSession, "id" | "tokenHash" | "packageHash" | "packageDirectory" | "state">, maxPerBook: number) {
    if (this.countForBook(input.bookId) >= maxPerBook) throw new Error("PREVIEW_LIMIT");
    const token = randomBytes(32).toString("base64url");
    const session: PreviewSession = {
      ...input,
      id: randomUUID(),
      tokenHash: hashPreviewToken(token),
      packageHash: null,
      packageDirectory: null,
      state: "CREATING",
    };
    this.sessions.set(session.tokenHash, session);
    return { token, session };
  }

  activate(token: string, packageDirectory: string, packageHash: string): PreviewSession {
    const session = this.findByToken(token);
    if (!session || session.state !== "CREATING") throw new Error("PREVIEW_SESSION_UNAVAILABLE");
    session.packageDirectory = packageDirectory;
    session.packageHash = packageHash;
    session.state = "ACTIVE";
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
    return expired;
  }

  getActiveDirectoryIds(): ReadonlySet<string> {
    return new Set([...this.sessions.values()].map(({ sessionDirectory }) => sessionDirectory));
  }

  countForBook(bookId: string): number {
    return [...this.sessions.values()].filter(({ bookId: candidate, expiresAt }) => candidate === bookId && expiresAt > Date.now()).length;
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
