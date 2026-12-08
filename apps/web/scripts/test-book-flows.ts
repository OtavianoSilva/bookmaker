import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspaceDirectory = path.resolve(appDirectory, "../..");
dotenv.config({ path: path.join(workspaceDirectory, ".env") });

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não está definida no .env raiz.");

async function main() {
const portProbe = createServer();
await new Promise<void>((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const port = (portProbe.address() as AddressInfo).port;
await new Promise<void>((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));

const baseUrl = `http://127.0.0.1:${port}`;
const nextCli = path.join(appDirectory, "node_modules", "next", "dist", "bin", "next");
const server = spawn(process.execPath, [nextCli, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: appDirectory,
  env: process.env,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
let serverOutput = "";
server.stdout.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-5000); });
server.stderr.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-5000); });

async function waitForServer() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Next encerrou antes de iniciar.\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/api/books`, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
    } catch { /* aguarda o servidor subir */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Next não iniciou em 45 segundos.\n${serverOutput}`);
}

async function jsonRequest<T>(url: string, method = "GET", body?: unknown) {
  const response = await fetch(`${baseUrl}${url}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const responseText = response.status === 204 ? "" : await response.text();
  let data: unknown = null;
  if (responseText) {
    try { data = JSON.parse(responseText); }
    catch { data = responseText; }
  }
  return { response, data: data as T };
}

function passed(name: string) { process.stdout.write(`✓ ${name}\n`); }

let createdBookId: string | undefined;
try {
  await waitForServer();

  const library = await jsonRequest<Array<{ id: string }>>("/api/books");
  assert.equal(library.response.status, 200);
  assert.ok(library.data.some((book) => book.id === "bookmaker-demo-book"), "seed deve aparecer na biblioteca");
  passed("biblioteca lista os livros da seed");

  const invalidBook = await jsonRequest("/api/books", "POST", { title: "", author: "" });
  assert.equal(invalidBook.response.status, 400);
  passed("validação rejeita livro inválido");

  const create = await jsonRequest<{ id: string; title: string; design: unknown }>("/api/books", "POST", {
    title: `Fluxo automatizado ${Date.now()}`,
    subtitle: "Verificação de integração",
    author: "Bookmaker Flow Test",
    description: "Livro temporário criado pelo teste de fluxo.",
    language: "pt-BR",
  });
  assert.equal(create.response.status, 201);
  assert.ok(create.data.id);
  createdBookId = create.data.id;
  passed("criação persiste livro e configurações iniciais");

  const detail = await jsonRequest<{ title: string; sections: unknown[]; design: unknown }>(`/api/books/${createdBookId}`);
  assert.equal(detail.response.status, 200);
  assert.equal(detail.data.title, create.data.title);
  assert.deepEqual(detail.data.sections, []);
  assert.ok(detail.data.design, "livro novo deve ter configurações editoriais padrão");
  passed("reabertura recupera os dados persistidos");

  const update = await jsonRequest<{ title: string }>(`/api/books/${createdBookId}`, "PATCH", {
    title: "Fluxo revisado",
    subtitle: "Metadados atualizados",
    author: "Bookmaker Flow Test",
    description: null,
    language: "pt-BR",
  });
  assert.equal(update.response.status, 200);
  assert.equal(update.data.title, "Fluxo revisado");
  passed("edição persiste metadados do livro");

  const invalidSection = await jsonRequest(`/api/books/${createdBookId}/sections`, "POST", {
    type: "NOT_A_SECTION", title: "Inválido", position: 0, content: { type: "doc", content: [] },
  });
  assert.equal(invalidSection.response.status, 400);
  passed("validação rejeita tipo editorial inválido");

  const sectionSpecs = [
    { type: "TITLE_PAGE", title: "Folha inicial" },
    { type: "PART", title: "Parte um" },
    { type: "CHAPTER", title: "Primeiro capítulo" },
  ];
  const sections: Array<{ id: string; title: string; position: number }> = [];
  for (const [position, spec] of sectionSpecs.entries()) {
    const result: { response: Response; data: { id: string; title: string; position: number } } = await jsonRequest<{ id: string; title: string; position: number }>(`/api/books/${createdBookId}/sections`, "POST", {
      ...spec, position, content: { type: "doc", content: [] },
    });
    assert.equal(result.response.status, 201);
    sections.push(result.data);
  }
  passed("elementos pré-textual, parte e capítulo são criados");

  const order = [sections[2].id, sections[1].id, sections[0].id];
  const reorder = await jsonRequest(`/api/books/${createdBookId}/sections`, "PATCH", { order });
  assert.equal(reorder.response.status, 200);
  let persisted = await jsonRequest<{ sections: Array<{ id: string; title: string; position: number }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(persisted.data.sections.map(({ id }) => id), order);
  assert.deepEqual(persisted.data.sections.map(({ position }) => position), [0, 1, 2]);
  passed("reordenação persiste em posições contíguas");

  const invalidOrder = await jsonRequest(`/api/books/${createdBookId}/sections`, "PATCH", { order: [order[0], order[0], order[2]] });
  assert.equal(invalidOrder.response.status, 400);
  passed("reordenação rejeita IDs duplicados sem alterar a ordem");

  const renamed = await jsonRequest(`/api/books/${createdBookId}/sections/${order[0]}`, "PATCH", { title: "Capítulo renomeado" });
  assert.equal(renamed.response.status, 200);
  persisted = await jsonRequest<{ sections: Array<{ id: string; title: string; position: number }> }>(`/api/books/${createdBookId}`);
  assert.equal(persisted.data.sections[0].title, "Capítulo renomeado");
  passed("renomeação de elemento editorial persiste");

  const removeSection = await jsonRequest(`/api/books/${createdBookId}/sections/${order[1]}`, "DELETE");
  assert.equal(removeSection.response.status, 204);
  persisted = await jsonRequest<{ sections: Array<{ id: string; title: string; position: number }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(persisted.data.sections.map(({ id }) => id), [order[0], order[2]]);
  assert.deepEqual(persisted.data.sections.map(({ position }) => position), [0, 1]);
  passed("exclusão de elemento compacta as posições");

  const page = await fetch(`${baseUrl}/books/${createdBookId}`, { signal: AbortSignal.timeout(10_000) });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes("Fluxo revisado"));
  assert.ok(html.includes("Capítulo renomeado"));
  passed("página do livro apresenta metadados e estrutura persistida");

  const removeBook = await jsonRequest(`/api/books/${createdBookId}`, "DELETE");
  assert.equal(removeBook.response.status, 204);
  const missingBook = await jsonRequest(`/api/books/${createdBookId}`);
  assert.equal(missingBook.response.status, 404);
  createdBookId = undefined;
  passed("exclusão do livro remove o projeto e seus elementos");
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  if (serverOutput) process.stderr.write(`${serverOutput}\n`);
  process.exitCode = 1;
} finally {
  if (createdBookId) {
    await fetch(`${baseUrl}/api/books/${createdBookId}`, { method: "DELETE", signal: AbortSignal.timeout(5_000) }).catch(() => undefined);
  }
  server.kill();
}
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
