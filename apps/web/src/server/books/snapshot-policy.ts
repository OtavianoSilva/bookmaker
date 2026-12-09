export const AUTO_SNAPSHOT_INTERVAL_MS = 10 * 60 * 1000;

export function autoSnapshotDue(lastSnapshotAt: Date | null, now: Date): boolean {
  return lastSnapshotAt === null || now.getTime() - lastSnapshotAt.getTime() >= AUTO_SNAPSHOT_INTERVAL_MS;
}

export function resolveAutoRetention(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 50;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 50;
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
