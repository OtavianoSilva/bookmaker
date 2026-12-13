import { lstat, mkdir, readFile, readdir, realpath, rm, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { PreviewConfig } from "./preview-config";

export type PreviewFile = { name: string; path: string; size: number };

export interface PreviewStorage {
  initialize(activeIds: ReadonlySet<string>): Promise<void>;
  createSessionDirectory(): Promise<{ id: string; directory: string }>;
  measureStorageBytes(): Promise<number>;
  removeSessionDirectory(id: string): Promise<void>;
  listPackageFiles(packageDirectory: string): Promise<PreviewFile[]>;
  readPackageFile(packageDirectory: string, assetPath: string): Promise<Buffer>;
  removeExpiredDirectories(activeIds: ReadonlySet<string>, olderThan: number): Promise<void>;
}

export class LocalPreviewStorage implements PreviewStorage {
  constructor(private readonly config: Pick<PreviewConfig, "storageRoot">) {}

  async initialize(activeIds: ReadonlySet<string>): Promise<void> {
    const rootKey = path.resolve(this.config.storageRoot);
    const initialized = globalPreviewStorageRoots.__bookmakerPreviewStorageRoots ??= new Map<string, Promise<void>>();
    let initialization = initialized.get(rootKey);
    if (!initialization) {
      initialization = this.removeOrphanDirectories(activeIds);
      initialized.set(rootKey, initialization);
      void initialization.catch(() => initialized.delete(rootKey));
    }
    await initialization;
  }

  async createSessionDirectory() {
    await mkdir(this.config.storageRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(this.config.storageRoot);
    const id = randomUUID();
    const directory = path.join(root, `session-${id}`);
    await mkdir(directory, { mode: 0o700 });
    return { id, directory };
  }

  async measureStorageBytes(): Promise<number> {
    await mkdir(this.config.storageRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(this.config.storageRoot);
    let total = 0;
    const visit = async (directory: string): Promise<void> => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name);
        const info = await lstat(candidate);
        if (info.isDirectory() && !info.isSymbolicLink()) {
          if (!isInside(root, candidate)) throw new Error("PREVIEW_STORAGE_INVALID");
          await visit(candidate);
        } else {
          total += info.size;
          if (!Number.isSafeInteger(total)) throw new Error("PREVIEW_STORAGE_INVALID");
        }
      }
    };
    await visit(root);
    return total;
  }

  async removeSessionDirectory(id: string): Promise<void> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    const root = await realpath(this.config.storageRoot).catch(() => null);
    if (!root) return;
    const candidate = path.join(root, `session-${id}`);
    if (!isInside(root, candidate)) return;
    await rm(candidate, { recursive: true, force: true });
  }

  async listPackageFiles(packageDirectory: string): Promise<PreviewFile[]> {
    const root = await realpath(packageDirectory);
    const files: PreviewFile[] = [];
    const visit = async (directory: string) => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name);
        const info = await lstat(candidate);
        if (info.isSymbolicLink()) throw new Error("PREVIEW_PACKAGE_INVALID");
        if (entry.isDirectory()) await visit(candidate);
        else if (entry.isFile()) {
          const resolved = await realpath(candidate);
          if (!isInside(root, resolved)) throw new Error("PREVIEW_PACKAGE_INVALID");
          files.push({ name: path.relative(root, candidate).split(path.sep).join("/"), path: resolved, size: info.size });
        } else throw new Error("PREVIEW_PACKAGE_INVALID");
      }
    };
    await visit(root);
    return files.sort((left, right) => left.name.localeCompare(right.name));
  }

  async readPackageFile(packageDirectory: string, assetPath: string): Promise<Buffer> {
    if (!isAllowedPreviewAsset(assetPath)) throw new Error("PREVIEW_ASSET_NOT_FOUND");
    const root = await realpath(packageDirectory);
    const candidate = path.resolve(root, ...assetPath.split("/"));
    if (!isInside(root, candidate)) throw new Error("PREVIEW_ASSET_NOT_FOUND");
    const info = await lstat(candidate);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("PREVIEW_ASSET_NOT_FOUND");
    const resolved = await realpath(candidate);
    if (!isInside(root, resolved) || resolved !== candidate) throw new Error("PREVIEW_ASSET_NOT_FOUND");
    const finalInfo = await stat(resolved);
    if (!finalInfo.isFile()) throw new Error("PREVIEW_ASSET_NOT_FOUND");
    return readFile(resolved);
  }

  async removeExpiredDirectories(activeIds: ReadonlySet<string>, olderThan: number): Promise<void> {
    await mkdir(this.config.storageRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(this.config.storageRoot);
    for (const entry of await readdir(root, { withFileTypes: true })) {
      const match = /^session-([0-9a-f-]{36})$/i.exec(entry.name);
      if (!entry.isDirectory() || entry.isSymbolicLink() || !match || activeIds.has(match[1]!)) continue;
      const candidate = path.join(root, entry.name);
      const info = await lstat(candidate);
      if (info.mtimeMs < olderThan && isInside(root, candidate)) await rm(candidate, { recursive: true, force: true });
    }
  }

  private async removeOrphanDirectories(activeIds: ReadonlySet<string>): Promise<void> {
    await mkdir(this.config.storageRoot, { recursive: true, mode: 0o700 });
    const root = await realpath(this.config.storageRoot);
    for (const entry of await readdir(root, { withFileTypes: true })) {
      const match = /^session-([0-9a-f-]{36})$/i.exec(entry.name);
      if (!entry.isDirectory() || entry.isSymbolicLink() || !match || activeIds.has(match[1]!)) continue;
      const candidate = path.join(root, entry.name);
      const info = await lstat(candidate);
      if (info.isDirectory() && !info.isSymbolicLink() && isInside(root, candidate)) {
        await rm(candidate, { recursive: true, force: true });
      }
    }
  }
}

const globalPreviewStorageRoots = globalThis as typeof globalThis & { __bookmakerPreviewStorageRoots?: Map<string, Promise<void>> };

export function isAllowedPreviewAsset(assetPath: string): boolean {
  return assetPath === "index.html" || assetPath === "publication.css" || /^fonts\/(?:cormorant-garamond|lora|montserrat)\/(?:latin|latin-ext)-(?:400|700)-(?:normal|italic)\.woff2$/.test(assetPath);
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}
