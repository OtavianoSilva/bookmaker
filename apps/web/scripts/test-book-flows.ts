import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { chromium, type Browser } from "playwright";
import { existsSync } from "node:fs";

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
let browser: Browser | undefined;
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

  const edgePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  browser = await chromium.launch({ headless: true, ...(existsSync(edgePath) ? { executablePath: edgePath } : {}) });
  const editorPage = await browser.newPage();
  await editorPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  assert.equal(await editorPage.locator(".manuscript-nav-item").count(), 3);
  assert.equal(await editorPage.locator(".manuscript-nav-item.is-current").innerText().then((value) => value.includes("Primeiro capítulo")), true);
  await editorPage.locator(".manuscript-nav-item").first().click();
  await editorPage.waitForURL(`**/books/${createdBookId}/write/${sections[0].id}`);
  await editorPage.locator(".manuscript-nav-item").nth(2).click();
  await editorPage.waitForURL(`**/books/${createdBookId}/write/${sections[2].id}`);
  passed("rota dedicada abre o capítulo e a navegação lateral troca entre elementos sem voltar ao projeto");
  const editable = editorPage.locator(".tiptap-surface [contenteditable='true']");
  await editable.click();
  await editable.pressSequentially("Autosave verificado no navegador.");
  await editorPage.getByText("Alterações pendentes").waitFor({ timeout: 5_000 });
  await editorPage.getByText("Salvo", { exact: true }).waitFor({ timeout: 10_000 });
  const browserSaved = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(browserSaved.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("Autosave verificado no navegador."));
  passed("debounce do editor salva alterações feitas no navegador e o PostgreSQL as recupera");
  await editable.press("Control+A");
  editorPage.once("dialog", (dialog) => void dialog.accept("Checar continuidade desta passagem."));
  await editorPage.getByRole("button", { name: "Inserir nota na seleção" }).click();
  await editorPage.getByText("Checar continuidade desta passagem.", { exact: true }).waitFor();
  await editorPage.getByText("Salvo no PostgreSQL.", { exact: true }).waitFor({ timeout: 10_000 });
  const noted = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(noted.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("editorialNote"));
  passed("nota editorial é associada ao trecho selecionado, salva no JSON e aparece na margem");
  await editorPage.setViewportSize({ width: 390, height: 844 });
  await editorPage.getByRole("button", { name: "☰ Capítulos" }).click();
  assert.ok((await editorPage.locator(".writing-layout").getAttribute("class"))?.includes("sidebar-open"));
  await editorPage.locator(".writing-scrim").click();
  await editorPage.getByRole("button", { name: /Notas/ }).click();
  assert.ok((await editorPage.locator(".writing-layout").getAttribute("class"))?.includes("notes-open"));
  assert.equal(await editorPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await editorPage.locator(".writing-scrim").click();
  await editorPage.setViewportSize({ width: 1280, height: 900 });
  passed("em tela estreita, navegação e notas abrem em painéis sem comprimir ou alargar a escrita");
  editorPage.once("dialog", (dialog) => void dialog.accept("Nota revisada."));
  await editorPage.getByRole("button", { name: "Editar" }).click();
  await editorPage.getByText("Nota revisada.", { exact: true }).waitFor();
  await editorPage.getByText("Salvo no PostgreSQL.", { exact: true }).waitFor({ timeout: 10_000 });
  const editedNote = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(editedNote.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("Nota revisada."));
  passed("nota editorial pode ser editada no painel lateral");
  editorPage.once("dialog", (dialog) => void dialog.accept());
  await editorPage.getByRole("button", { name: "Excluir" }).click();
  await editorPage.getByText("Selecione um trecho e use", { exact: false }).waitFor();
  passed("nota editorial pode ser removida sem alterar o fluxo de autosave");
  editorPage.once("dialog", (dialog) => void dialog.accept("Capítulo criado na escrita"));
  await editorPage.getByRole("button", { name: "+ Novo capítulo" }).click();
  await editorPage.waitForFunction(() => (document.querySelector(".document-title") as HTMLInputElement | null)?.value === "Capítulo criado na escrita", null, { timeout: 10_000 });
  assert.equal(await editorPage.locator(".manuscript-nav-item").count(), 4);
  const createdInEditor = await jsonRequest<{ sections: Array<{ id: string; title: string }> }>(`/api/books/${createdBookId}`);
  const inlineChapter = createdInEditor.data.sections.find(({ title }) => title === "Capítulo criado na escrita");
  assert.ok(inlineChapter);
  await jsonRequest(`/api/books/${createdBookId}/sections/${inlineChapter.id}`, "DELETE");
  passed("novo capítulo pode ser criado pela navegação do editor");
  await editorPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  await editorPage.context().setOffline(true);
  await editable.pressSequentially(" Rascunho offline preservado.");
  await editorPage.getByText("Erro ao salvar", { exact: true }).waitFor({ timeout: 10_000 });
  const localDraft = await editorPage.evaluate((sectionId) => localStorage.getItem(`bookmaker:draft:${location.pathname.split("/")[2]}:${sectionId}`), sections[2].id);
  assert.ok(localDraft?.includes("Rascunho offline preservado."));
  await editorPage.context().setOffline(false);
  await editorPage.getByRole("button", { name: "Salvar agora" }).click();
  await editorPage.getByText("Salvo no PostgreSQL.", { exact: true }).waitFor({ timeout: 10_000 });
  const reconnectedSave = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(reconnectedSave.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("Rascunho offline preservado."));
  passed("falha de conexão preserva o rascunho local e permite sincronizar após reconexão");
  await editorPage.reload({ waitUntil: "networkidle" });
  await editorPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  await editorPage.waitForFunction(() => document.querySelector(".tiptap-surface")?.textContent?.includes("Rascunho offline preservado."), { timeout: 5_000 });
  passed("reabrir o editor recupera do PostgreSQL o conteúdo sincronizado");
  await editorPage.close();

  const contentUrl = `/api/books/${createdBookId}/content`;
  const versionsUrl = `/api/books/${createdBookId}/versions`;
  const firstDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Rascunho inicial do capítulo." }] }] };
  const firstSave = await jsonRequest(contentUrl, "PATCH", { sectionId: sections[2].id, content: firstDocument });
  assert.equal(firstSave.response.status, 200);
  const persistedDraft = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(persistedDraft.data.sections.find(({ id }) => id === sections[2].id)?.content, firstDocument);
  passed("autosave HTTP persiste conteúdo JSON no PostgreSQL e a reabertura o recupera");

  const secondDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Versão revisada do capítulo." }] }] };
  const secondSave = await jsonRequest(contentUrl, "PATCH", { sectionId: sections[2].id, content: secondDocument });
  assert.equal(secondSave.response.status, 200);
  const versions = await jsonRequest<Array<{ id: string; revision: number }>>(versionsUrl);
  assert.equal(versions.response.status, 200);
  assert.ok(versions.data.length >= 2);
  const recovered = await jsonRequest(versionsUrl, "POST", { snapshotId: versions.data[0]?.id });
  assert.equal(recovered.response.status, 200);
  const afterRecovery = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(afterRecovery.data.sections.find(({ id }) => id === sections[2].id)?.content, firstDocument);
  passed("snapshot mantém versão anterior e a recuperação restaura o conteúdo persistido");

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
  const writingPage = await fetch(`${baseUrl}/books/${createdBookId}/write/${order[0]}`);
  assert.equal(writingPage.status, 200);
  const writingHtml = await writingPage.text();
  assert.ok(writingHtml.includes("Navegação do manuscrito"));
  assert.ok(writingHtml.includes("Notas editoriais"));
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
  await browser?.close();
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
