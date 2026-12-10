export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recoverAndRunExports } = await import("@/server/exports/export-service");
  await recoverAndRunExports();
}
