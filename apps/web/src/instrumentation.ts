export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startVivliostyleViewerServer } = await import("@/server/previews/viewer-server");
  await startVivliostyleViewerServer();
  const { recoverAndRunExports } = await import("@/server/exports/export-service");
  await recoverAndRunExports();
}
