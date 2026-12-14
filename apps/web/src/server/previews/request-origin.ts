export function isRequestOriginAllowed(request: Request, additionalOrigins: string[] = []): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (additionalOrigins.includes(origin)) return true;

  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    if (originUrl.origin !== origin || originUrl.username || originUrl.password) return false;
    if (originUrl.origin === requestUrl.origin) return true;
    const requestHost = request.headers.get("host");
    return Boolean(
      requestHost
      && originUrl.protocol === requestUrl.protocol
      && originUrl.host.toLowerCase() === requestHost.toLowerCase(),
    );
  } catch {
    return false;
  }
}
