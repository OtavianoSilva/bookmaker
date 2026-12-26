import "./load-test-env";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { autoSnapshotDue, resolveAutoRetention } from "../src/server/books/snapshot-policy";
import { createAutoSnapshotIfDue, createSnapshot, toInputJsonArray, toInputJsonObject } from "../src/server/books/snapshot-store";
import { prisma } from "../src/lib/prisma";
import { validatePdfBuffer } from "../../../packages/publication-engine/scripts/pdf-validation";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const screenshotDirectory = path.resolve(appDirectory, "../..", "artifacts", "preview-fixes");
const designEvidenceDirectory = path.resolve(appDirectory, "../..", "docs", "evidence", "phase-b1");
process.env.BOOKMAKER_AUTO_SNAPSHOT_RETENTION = "50";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não está definida no .env raiz.");
const testDatabaseName = new URL(process.env.DATABASE_URL).pathname.replace(/^\//, "");
if (!testDatabaseName.endsWith("_test")) throw new Error("Os fluxos exigem um banco isolado cujo nome termine em _test; recusando executar contra banco de desenvolvimento.");

async function main() {
const tenMinutes = 10 * 60 * 1000;
const sessionStart = new Date("2026-01-01T00:00:00.000Z");
assert.equal(autoSnapshotDue(null, sessionStart), true, "primeiro salvamento deve criar AUTO");
for (let save = 1; save < 20; save++) {
  assert.equal(autoSnapshotDue(sessionStart, new Date(sessionStart.getTime() + save * 20_000)), false, "edições dentro de dez minutos não devem criar AUTO");
}
assert.equal(autoSnapshotDue(sessionStart, new Date(sessionStart.getTime() + tenMinutes)), true, "depois de dez minutos deve criar AUTO");
assert.equal(resolveAutoRetention(undefined), 50);
assert.equal(resolveAutoRetention("12"), 12);
passed("política AUTO usa relógio injetado e retenção configurável");

const portProbe = createServer();
await new Promise<void>((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const port = (portProbe.address() as AddressInfo).port;
await new Promise<void>((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));

const baseUrl = `http://127.0.0.1:${port}`;
const nextCli = path.join(appDirectory, "node_modules", "next", "dist", "bin", "next");
const serverEnvironment = { ...process.env };
delete serverEnvironment.NODE_OPTIONS;
const server = spawn(process.execPath, [nextCli, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: appDirectory,
  env: serverEnvironment,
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
let concurrentBookId: string | undefined;
let browser: Browser | undefined;
async function createTestManualSnapshot(bookId: string) {
  return prisma.$transaction((tx) => createSnapshot(tx, bookId, "MANUAL"), { isolationLevel: "ReadCommitted" });
}

try {
  await waitForServer();

  const library = await jsonRequest<Array<{ id: string }>>("/api/books");
  assert.equal(library.response.status, 200);
  assert.ok(library.data.some((book) => book.id === "bookmaker-demo-book"), "seed deve aparecer na biblioteca");
  const demoDesign = await jsonRequest<{ templateId: string; formatId: string; overrides: unknown }>("/api/books/bookmaker-demo-book/design");
  assert.equal(demoDesign.response.status, 200);
  assert.deepEqual(demoDesign.data, { templateId: "classic-novel", formatId: "A5", overrides: {} }, "seed deve manter design padrao suportado");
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

  const defaultDesign = await jsonRequest<{ templateId: string; formatId: string; overrides: unknown }>(`/api/books/${createdBookId}/design`);
  assert.equal(defaultDesign.response.status, 200);
  assert.deepEqual(defaultDesign.data, { templateId: "classic-novel", formatId: "A5", overrides: {} });
  const savedDesign = await jsonRequest<{ templateId: string; formatId: string; overrides: unknown }>(`/api/books/${createdBookId}/design`, "PUT", { templateId: "modern-novel", formatId: "14x21cm" });
  assert.equal(savedDesign.response.status, 200);
  assert.deepEqual(savedDesign.data, { templateId: "modern-novel", formatId: "14x21cm", overrides: {} });
  const storedResolvedDesign = await prisma.bookDesign.findUnique({ where: { bookId: createdBookId }, select: { customOptions: true } });
  const storedDesignOptions = storedResolvedDesign?.customOptions as { schemaVersion?: number; resolvedDesign?: { templateId?: string; formatId?: string; schemaVersion?: number; widthMm?: number; themeCss?: string } } | undefined;
  assert.equal(storedDesignOptions?.schemaVersion, 3);
  assert.equal(storedDesignOptions?.resolvedDesign?.schemaVersion, 3);
  assert.equal(storedDesignOptions?.resolvedDesign?.templateId, "modern-novel");
  assert.equal(storedDesignOptions?.resolvedDesign?.formatId, "14x21cm");
  assert.equal(storedDesignOptions?.resolvedDesign?.widthMm, 140);
  assert.ok(storedDesignOptions?.resolvedDesign?.themeCss?.includes(".book-publication"), "o livro deve guardar uma cópia do CSS e das definições do template");
  const overrideSave = await jsonRequest<{ overrides: { typography: { family?: string; indentEm?: number; color?: string } } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { typography: { family: "Montserrat", indentEm: 0, color: "#123456" } } });
  assert.equal(overrideSave.response.status, 200);
  const templateSwap = await jsonRequest<{ templateId: string; overrides: { typography: { family?: string; indentEm?: number; color?: string } } }>(`/api/books/${createdBookId}/design`, "PUT", { templateId: "classic-horror" });
  assert.equal(templateSwap.response.status, 200);
  assert.equal(templateSwap.data.templateId, "classic-horror");
  assert.deepEqual(templateSwap.data.overrides, { typography: { family: "Montserrat", indentEm: 0, color: "#123456" } }, "trocar o template deve preservar os overrides do livro");
  const partialOverride = await jsonRequest<{ overrides: { typography: { family?: string; sizePt?: number; indentEm?: number; color?: string } } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { typography: { sizePt: 15 } } });
  assert.deepEqual(partialOverride.data.overrides.typography, { family: "Montserrat", sizePt: 15, indentEm: 0, color: "#123456" }, "campo omitido deve preservar a escolha anterior");
  const invalidTypographyOverride = await jsonRequest<{ error: string }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { typography: { sizePt: 8 } } });
  assert.equal(invalidTypographyOverride.response.status, 400, "API deve rejeitar diretamente número fora da faixa");
  assert.match(invalidTypographyOverride.data.error, /inválidas/i, "API retorna erro de validação coerente");
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { overrides: { typography: { extra: true } } })).response.status, 400, "chaves de override desconhecidas devem ser rejeitadas");
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { overrides: { typography: { family: "Georgia" } } })).response.status, 400, "família fora da lista deve ser rejeitada");
  const elementOverride = await jsonRequest<{ overrides: { elements: unknown } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { elements: { sceneBreak: { symbol: "rule" }, dropCap: { enabled: false } } } });
  assert.equal(elementOverride.response.status, 200);
  assert.deepEqual(elementOverride.data.overrides.elements, { dropCap: { enabled: false }, sceneBreak: { symbol: "rule" } }, "API persiste símbolos fechados e booleanos explícitos");
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { overrides: { elements: { sceneBreak: { symbol: "<script>" } } } })).response.status, 400, "API rejeita símbolo desconhecido");
  const editorialOverride = await jsonRequest<{ overrides: { elements: Record<string, Record<string, unknown>> } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { elements: { quote: { indentEm: 1.25, color: "#123456", alignment: "right" }, dialogue: { indentEm: 0.75, color: "#654321", alignment: "center" } } } });
  assert.equal(editorialOverride.response.status, 200);
  assert.deepEqual(editorialOverride.data.overrides.elements.quote, { indentEm: 1.25, color: "#123456", alignment: "right" });
  assert.deepEqual(editorialOverride.data.overrides.elements.dialogue, { indentEm: 0.75, color: "#654321", alignment: "center" });
  for (const invalid of [{ quote: { alignment: "start" } }, { dialogue: { color: "red" } }, { quote: { indentEm: 4.01 } }, { dialogue: { indentEm: 3.01 } }]) assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { overrides: { elements: invalid } })).response.status, 400, `API rejeita override inválido: ${JSON.stringify(invalid)}`);
  const partialEditorial = await jsonRequest<{ overrides: { elements: Record<string, Record<string, unknown>> } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { elements: { quote: { alignment: "left" } } } });
  assert.deepEqual(partialEditorial.data.overrides.elements.quote, { indentEm: 1.25, color: "#123456", alignment: "left" }, "patch de citação preserva os siblings existentes");
  const headingOverride = await jsonRequest<{ overrides: { headings: Record<string, Record<string, unknown>> } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { headings: { h1: { sizePt: 20, alignment: "center" }, h2: { color: "#123456" } } } });
  assert.equal(headingOverride.response.status, 200);
  const partialHeadingOverride = await jsonRequest<{ overrides: { headings: Record<string, Record<string, unknown>> } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { headings: { h2: { weight: 600 } } } });
  assert.deepEqual(partialHeadingOverride.data.overrides.headings, { h1: { sizePt: 20, alignment: "center" }, h2: { color: "#123456", weight: 600 } }, "atualização parcial de h2 preserva h1 e as outras propriedades do nível");
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { overrides: { headings: { h1: { alignment: "justify" } } } })).response.status, 400, "justify não é permitido nos títulos");
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { overrides: { headings: { h1: { color: "#12345z" } } } })).response.status, 400, "cor malformada do título deve ser rejeitada");
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { overrides: { headings: { h3: { sizePt: 37 } } } })).response.status, 400, "tamanho fora da faixa deve ser rejeitado");
  const resetHeadingProperty = await jsonRequest<{ overrides: { headings: Record<string, Record<string, unknown>> } }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: { headings: { h2: { color: null } } } });
  assert.deepEqual(resetHeadingProperty.data.overrides.headings, { h1: { sizePt: 20, alignment: "center" }, h2: { weight: 600 } }, "null restaura apenas a propriedade de h2");
  const restoredOverrides = await jsonRequest<{ overrides: unknown }>(`/api/books/${createdBookId}/design`, "PUT", { overrides: {} });
  assert.deepEqual(restoredOverrides.data.overrides, {}, "objeto vazio deve restaurar todos os valores herdados");
  const rereadDesign = await jsonRequest<{ templateId: string; formatId: string; overrides: unknown }>(`/api/books/${createdBookId}/design`);
  assert.deepEqual(rereadDesign.data, { templateId: "classic-horror", formatId: "14x21cm", overrides: {} }, "template e formato escolhidos devem persistir na API");
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { templateId: "unknown-template", formatId: "A5" })).response.status, 400);
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { templateId: "classic-novel", formatId: "A3" })).response.status, 400);
  assert.equal((await jsonRequest(`/api/books/${createdBookId}/design`, "PUT", { templateId: "classic-novel;body{color:red}", formatId: "A5" })).response.status, 400);
  passed("API persiste template/formato e rejeita IDs desconhecidos ou injetados");

  const testOwner = await prisma.book.findUnique({ where: { id: createdBookId }, select: { ownerId: true } });
  assert.ok(testOwner);
  const oldBookWithoutDesign = await prisma.book.create({ data: { ownerId: testOwner.ownerId, title: "Livro legado sem design", author: "Teste de upgrade" } });
  try {
  const oldBookDesign = await jsonRequest<{ templateId: string; formatId: string; overrides: unknown }>(`/api/books/${oldBookWithoutDesign.id}/design`);
    assert.equal(oldBookDesign.response.status, 200);
    assert.deepEqual(oldBookDesign.data, { templateId: "classic-novel", formatId: "A5", overrides: {} });
    assert.equal(await prisma.bookDesign.findUnique({ where: { bookId: oldBookWithoutDesign.id } }), null);
    const upgradedDesign = await jsonRequest<{ templateId: string; formatId: string }>(`/api/books/${oldBookWithoutDesign.id}/design`, "PUT", { templateId: "classic-horror", formatId: "16x23cm" });
    assert.equal(upgradedDesign.response.status, 200);
    assert.equal((await prisma.bookDesign.findUnique({ where: { bookId: oldBookWithoutDesign.id } }))?.themeId, "classic-horror");

    const foreignUser = await prisma.user.create({ data: { email: `design-owner-${Date.now()}@bookmaker.test`, displayName: "Usuario de teste" } });
    const foreignBook = await prisma.book.create({ data: { ownerId: foreignUser.id, title: "Livro de outra pessoa", author: "Teste" } });
    try {
      assert.equal((await jsonRequest(`/api/books/${foreignBook.id}/design`)).response.status, 404);
      assert.equal((await jsonRequest(`/api/books/${foreignBook.id}/design`, "PUT", { templateId: "modern-novel", formatId: "A4" })).response.status, 404);
    } finally {
      await prisma.book.delete({ where: { id: foreignBook.id } });
      await prisma.user.delete({ where: { id: foreignUser.id } });
    }
  } finally {
    await prisma.book.delete({ where: { id: oldBookWithoutDesign.id } });
  }
  passed("livro legado sem linha de design recebe defaults e cria design ao salvar; livro alheio retorna 404");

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

  const exportChapters = [
    { title: "Capítulo 1 — A luz do farol", marker: "MARCADOR_E2E_5D_CAPITULO_01_FAROL" },
    { title: "Capítulo 2 — A estação", marker: "MARCADOR_E2E_5D_CAPITULO_02_ESTACAO" },
  ];
  const sectionSpecs = [
    { type: "TITLE_PAGE", title: "Folha inicial" },
    { type: "TABLE_OF_CONTENTS", title: "Sumário" },
    { type: "CHAPTER", title: exportChapters[0]!.title },
  ];
  const sections: Array<{ id: string; title: string; position: number }> = [];
  for (const [position, spec] of sectionSpecs.entries()) {
    const chapterIndex = position - 2;
    const content = chapterIndex >= 0
      ? { type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: `${exportChapters[chapterIndex]!.title} abre nesta página.` }] },
        { type: "paragraph", content: [{ type: "text", text: exportChapters[chapterIndex]!.marker }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Subtítulo de teste dois" }] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Subtítulo de teste três" }] },
        { type: "sceneBreak" },
      ] }
      : { type: "doc", content: [] };
    const result: { response: Response; data: { id: string; title: string; position: number } } = await jsonRequest<{ id: string; title: string; position: number }>(`/api/books/${createdBookId}/sections`, "POST", {
      ...spec, position, content,
    });
    assert.equal(result.response.status, 201);
    sections.push(result.data);
  }
  passed("folha de rosto, sumário gerado e capítulo identificável são criados");

  const edgePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  browser = await chromium.launch({ headless: true, ...(existsSync(edgePath) ? { executablePath: edgePath } : {}) });
  const designPage = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const exportNetworkEvents: string[] = [];
  const hydrationErrors: string[] = [];
  designPage.on("request", (request) => { if (request.url().includes("/exports")) exportNetworkEvents.push(`${request.method()} ${request.url()}`); });
  designPage.on("response", (response) => { if (response.url().includes("/exports")) exportNetworkEvents.push(`RESPONSE ${response.status()} ${response.url()}`); });
  designPage.on("requestfailed", (request) => { if (request.url().includes("/exports")) exportNetworkEvents.push(`FAILED ${request.failure()?.errorText ?? "unknown"}`); });
  designPage.on("pageerror", (error) => {
    exportNetworkEvents.push(`PAGEERROR ${error.message}`);
    if (/hydration|hydrated/i.test(error.message)) hydrationErrors.push(error.message);
  });
  designPage.on("console", (message) => {
    if (message.type() !== "error") return;
    exportNetworkEvents.push(`CONSOLE ${message.text()} ${JSON.stringify(message.location())}`);
    if (/hydration|hydrated|server-rendered HTML/i.test(message.text())) hydrationErrors.push(message.text());
  });
  await designPage.goto(`${baseUrl}/books/${createdBookId}`, { waitUntil: "domcontentloaded" });
  const preview = designPage.getByTestId("publication-preview");
  await preview.waitFor();
  assert.equal(await designPage.getByLabel("Formato físico").count(), 1, "rótulo do formato deve aparecer corretamente em português");
  const templateSummary = await designPage.locator(".template-summary").innerText();
  assert.equal(templateSummary.includes("Formatos compatíveis:") && templateSummary.includes("A4"), true, templateSummary);
  assert.equal(await preview.getAttribute("data-format-id"), "14x21cm");
  assert.equal(await preview.getAttribute("data-width-mm"), "140");
  await designPage.locator("#format-selection").selectOption("A4");
  await designPage.waitForFunction(() => document.querySelector('[data-testid="publication-preview"]')?.getAttribute("data-width-mm") === "210");
  await designPage.getByTestId("design-family").selectOption("Lora");
  await designPage.getByTestId("design-size-pt").fill("13");
  const numericInputs = [
    ["design-size-pt", "9–16", "8", "17"], ["design-line-height", "1.2–2.2", "1.1", "2.3"],
    ["design-indent-em", "0–3", "-1", "4"], ["design-paragraph-spacing-em", "0–2", "-1", "3"],
    ["design-scene-spacing", "0–4", "-1", "5"], ["design-scene-tracking", "-0.1–1", "-0.2", "1.1"],
    ["design-quote-indent", "0–4", "-1", "5"], ["design-dialogue-indent", "0–3", "-1", "4"],
    ["design-footnote-size", "0.75–1", "0.7", "1.1"], ["design-footnote-line-height", "1.2–2.2", "1.1", "2.3"],
    ["design-widows", "1–3", "0", "4"], ["design-orphans", "1–3", "0", "4"],
    ...(["h1", "h2", "h3"].flatMap((level) => [
      [`heading-${level}-size-pt`, "9–36", "8", "37"], [`heading-${level}-tracking-em`, "-0.1–0.2", "-0.2", "0.3"],
      [`heading-${level}-space-before-em`, "0–4", "-1", "5"], [`heading-${level}-space-after-em`, "0–4", "-1", "5"],
    ])),
    ["design-margin-top", "8–40", "7", "41"], ["design-margin-right", "8–40", "7", "41"],
    ["design-margin-bottom", "8–40", "7", "41"], ["design-margin-left", "8–40", "7", "41"],
  ] as const;
  for (const [testId, range, below, above] of numericInputs) {
    const field = designPage.getByTestId(testId);
    const validValue = await field.inputValue();
    const before = await designPage.locator('[data-testid="publication-preview"] iframe').getAttribute("srcdoc");
    for (const invalidValue of [below, above, "", "abc", "-1", "1,5"]) {
      await field.fill(invalidValue);
      assert.equal(await designPage.getByRole("alert").filter({ hasText: range }).count(), 1, `${testId} deve explicar a faixa para ${JSON.stringify(invalidValue)}`);
      assert.equal(await designPage.getByTestId("publication-preview").count(), 1);
      assert.equal(await field.inputValue(), invalidValue);
      assert.equal(await designPage.locator('[data-testid="publication-preview"] iframe').getAttribute("srcdoc"), before, `${testId} mantém preview no último valor válido`);
    }
    if (!testId.endsWith("widows") && !testId.endsWith("orphans") && !testId.endsWith("size-pt") && !testId.endsWith("footnote-size")) {
      await field.fill(testId.startsWith("design-margin-") ? "18.5" : testId.endsWith("tracking-em") ? "0.15" : testId.endsWith("tracking") ? "0.5" : "1.5");
      assert.equal(await designPage.getByRole("alert").filter({ hasText: range }).count(), 0, `${testId} aceita decimal com ponto dentro da faixa`);
    }
    await field.fill(validValue);
    assert.equal(await designPage.getByRole("alert").filter({ hasText: range }).count(), 0);
  }
  await designPage.getByTestId("design-line-height").fill("1.8");
  await designPage.getByTestId("design-alignment").selectOption("justify");
  await designPage.getByTestId("design-indent-em").fill("0.5");
  await designPage.getByTestId("design-paragraph-spacing-em").fill("0.25");
  await designPage.getByTestId("design-widows").fill("3");
  await designPage.getByTestId("design-orphans").fill("1");
  await designPage.getByTestId("design-text-color").fill("#123456");
  const editedPreviewHtml = await designPage.locator('[data-testid="publication-preview"] iframe').getAttribute("srcdoc");
  assert.match(editedPreviewHtml ?? "", /--book-font-family: Lora/);
  assert.match(editedPreviewHtml ?? "", /--book-font-size: 13pt/);
  assert.match(editedPreviewHtml ?? "", /--book-line-height: 1\.8/);
  assert.match(editedPreviewHtml ?? "", /--book-text-alignment: justify/);
  assert.match(editedPreviewHtml ?? "", /\.book-publication \{ color: #123456; \}/);
  assert.match(editedPreviewHtml ?? "", /\.book-publication p:not\(\.chapter-opening-paragraph\):not\(\.dialogue\):not\(\.scene-break\) \{ text-indent: 0\.5em; \}/);
  assert.match(editedPreviewHtml ?? "", /\.book-publication p:not\(\.scene-break\) \{ margin-bottom: 0\.25em; \}/);
  assert.match(editedPreviewHtml ?? "", /\.book-publication p \{ widows: 3; orphans: 1; \}/);
  assert.doesNotMatch(editedPreviewHtml ?? "", /!important|html body\.book-publication/);
  const livePreviewStyles = await designPage.frameLocator('[data-testid="publication-preview"] iframe').locator(".book-publication").evaluate((root) => {
    const paragraph = root.querySelector("p:not(.chapter-opening-paragraph):not(.dialogue):not(.scene-break)")!;
    const rootStyle = getComputedStyle(root);
    const paragraphStyle = getComputedStyle(paragraph);
    return {
      family: rootStyle.fontFamily,
      size: rootStyle.fontSize,
      lineHeight: parseFloat(rootStyle.lineHeight) / parseFloat(rootStyle.fontSize),
      alignment: rootStyle.textAlign,
      color: paragraphStyle.color,
      indent: parseFloat(paragraphStyle.textIndent) / parseFloat(paragraphStyle.fontSize),
      spacing: parseFloat(paragraphStyle.marginBottom) / parseFloat(paragraphStyle.fontSize),
      widows: paragraphStyle.widows,
      orphans: paragraphStyle.orphans,
    };
  });
  assert.match(livePreviewStyles.family, /Lora/);
  assert.ok(Math.abs(parseFloat(livePreviewStyles.size) - 17.3333) < 0.01);
  assert.ok(Math.abs(livePreviewStyles.lineHeight - 1.8) < 0.01);
  assert.equal(livePreviewStyles.alignment, "justify");
  assert.equal(livePreviewStyles.color, "rgb(18, 52, 86)");
  assert.ok(Math.abs(livePreviewStyles.indent - 0.5) < 0.01);
  assert.ok(Math.abs(livePreviewStyles.spacing - 0.25) < 0.01);
  assert.equal(livePreviewStyles.widows, "3");
  assert.equal(livePreviewStyles.orphans, "1");
  await designPage.getByTestId("design-quote-indent").fill("1.25");
  await designPage.getByTestId("design-quote-color").fill("#123456");
  await designPage.getByTestId("design-quote-alignment").selectOption("right");
  await designPage.getByTestId("design-dialogue-indent").fill("0.75");
  await designPage.getByTestId("design-dialogue-color").fill("#654321");
  await designPage.getByTestId("design-dialogue-alignment").selectOption("center");
  await designPage.frameLocator('[data-testid="publication-preview"] iframe').locator(".book-publication").evaluate((root) => {
    const quote = document.createElement("blockquote"); quote.textContent = "Citação de teste"; root.append(quote);
    const dialogue = document.createElement("p"); dialogue.className = "dialogue"; dialogue.textContent = "— Diálogo de teste"; root.append(dialogue);
  });
  const liveEditorialStyles = await designPage.frameLocator('[data-testid="publication-preview"] iframe').locator(".book-publication").evaluate((root) => {
    const quote = getComputedStyle(root.querySelector("blockquote")!); const dialogue = getComputedStyle(root.querySelector("p.dialogue")!);
    return { quote: { left: Math.round(parseFloat(quote.marginLeft) / parseFloat(quote.fontSize) * 100) / 100, color: quote.color, alignment: quote.textAlign }, dialogue: { left: Math.round(parseFloat(dialogue.marginLeft) / parseFloat(dialogue.fontSize) * 100) / 100, color: dialogue.color, alignment: dialogue.textAlign } };
  });
  assert.deepEqual(liveEditorialStyles, { quote: { left: 1.25, color: "rgb(18, 52, 86)", alignment: "right" }, dialogue: { left: 0.75, color: "rgb(101, 67, 33)", alignment: "center" } }, "overrides de citação/diálogo atualizam o computed style no iframe do Preview");
  assert.equal(await designPage.getByTestId("design-option-state-quote-indent").innerText(), "Valor personalizado");
  await designPage.getByTestId("design-scene-symbol").selectOption("asterisk");
  const scenePreview = await designPage.frameLocator('[data-testid="publication-preview"] iframe').locator(".scene-break").evaluate((node) => {
    const style = getComputedStyle(node);
    return { text: node.textContent?.trim(), alignment: style.textAlign, indent: parseFloat(style.textIndent) / parseFloat(style.fontSize) };
  });
  assert.deepEqual(scenePreview, { text: "*", alignment: "center", indent: 0 }, "símbolo selecionado aparece imediatamente no Preview com estilo do template");
  await designPage.getByTestId("design-drop-cap").selectOption("false");
  const disabledDropCap = await designPage.frameLocator('[data-testid="publication-preview"] iframe').locator(".chapter-opening-paragraph").evaluate((node) => {
    const paragraph = getComputedStyle(node); const first = getComputedStyle(node, "::first-letter");
    return { indent: parseFloat(paragraph.textIndent) / parseFloat(paragraph.fontSize), float: first.float, ratio: parseFloat(first.fontSize) / parseFloat(paragraph.fontSize) };
  });
  assert.equal(disabledDropCap.indent, 0);
  assert.equal(disabledDropCap.float, "none");
  assert.ok(Math.abs(disabledDropCap.ratio - 1) < 0.01);
  assert.equal(await designPage.getByTestId("heading-h1-alignment").inputValue(), "inherit");
  assert.equal(await designPage.getByTestId("heading-h2-family").inputValue(), "inherit");
  for (const [level, values] of Object.entries({
    h1: { family: "Lora", sizePt: "18", weight: "700", case: "uppercase", trackingEm: "0.1", alignment: "center", before: "1.3", after: "0.7", color: "#123456" },
    h2: { family: "Montserrat", sizePt: "20", weight: "600", case: "none", trackingEm: "0.05", alignment: "right", before: "0.4", after: "1.2", color: "#654321" },
    h3: { family: "Cormorant Garamond", sizePt: "14", weight: "400", case: "uppercase", trackingEm: "-0.05", alignment: "left", before: "0.5", after: "0.6", color: "#abcdef" },
  })) {
    await designPage.getByTestId(`heading-${level}-family`).selectOption(values.family);
    await designPage.getByTestId(`heading-${level}-size-pt`).fill(values.sizePt);
    await designPage.getByTestId(`heading-${level}-weight`).selectOption(values.weight);
    await designPage.getByTestId(`heading-${level}-case`).selectOption(values.case);
    await designPage.getByTestId(`heading-${level}-tracking-em`).fill(values.trackingEm);
    await designPage.getByTestId(`heading-${level}-alignment`).selectOption(values.alignment);
    await designPage.getByTestId(`heading-${level}-space-before-em`).fill(values.before);
    await designPage.getByTestId(`heading-${level}-space-after-em`).fill(values.after);
    await designPage.getByTestId(`heading-${level}-color`).fill(values.color);
  }
  await designPage.getByTestId("heading-h2-alignment").selectOption("inherit");
  const liveHeadingStyles = await designPage.frameLocator('[data-testid="publication-preview"] iframe').locator(".book-publication").evaluate((root) => {
    const h1 = getComputedStyle(root.querySelector("h1")!);
    const h2 = getComputedStyle(root.querySelector("h2")!);
    const h3 = getComputedStyle(root.querySelector("h3")!);
    return [h1, h2, h3].map((style) => ({ family: style.fontFamily, sizePt: parseFloat(style.fontSize) * 0.75, weight: style.fontWeight, casing: style.textTransform,
      trackingEm: style.letterSpacing === "normal" ? 0 : parseFloat(style.letterSpacing) / parseFloat(style.fontSize), alignment: style.textAlign,
      before: parseFloat(style.marginTop) / parseFloat(style.fontSize), after: parseFloat(style.marginBottom) / parseFloat(style.fontSize), color: style.color }));
  });
  const expectedHeadingStyles = [
    { family: /Lora/, sizePt: 18, weight: "700", casing: "uppercase", trackingEm: 0.1, alignment: "center", before: 1.3, after: 0.7, color: "rgb(18, 52, 86)" },
    { family: /Montserrat/, sizePt: 20, weight: "600", casing: "none", trackingEm: 0.05, alignment: "justify", before: 0.4, after: 1.2, color: "rgb(101, 67, 33)" },
    { family: /Cormorant Garamond/, sizePt: 14, weight: "400", casing: "uppercase", trackingEm: -0.05, alignment: "left", before: 0.5, after: 0.6, color: "rgb(171, 205, 239)" },
  ];
  for (const [index, expected] of expectedHeadingStyles.entries()) {
    const actual = liveHeadingStyles[index]!;
    assert.match(actual.family, expected.family);
    assert.ok(Math.abs(actual.sizePt - expected.sizePt) < 0.02);
    assert.equal(actual.weight, expected.weight);
    assert.equal(actual.casing, expected.casing);
    assert.ok(Math.abs(actual.trackingEm - expected.trackingEm) < 0.01);
    assert.equal(actual.alignment, expected.alignment);
    assert.ok(Math.abs(actual.before - expected.before) < 0.01);
    assert.ok(Math.abs(actual.after - expected.after) < 0.01);
    assert.equal(actual.color, expected.color);
  }
  assert.match(editedPreviewHtml ?? "", /fonts\/lora\//, "prévia deve solicitar os assets da família escolhida");
  await designPage.getByTestId("restore-design-option-indent").click();
  assert.equal(await designPage.getByTestId("design-option-state-indent").innerText(), "Herdado: 1.15 em");
  await designPage.getByTestId("restore-all-design-overrides").click();
  assert.equal(await designPage.getByTestId("design-option-state-family").innerText(), "Herdado: Cormorant Garamond, serif");
  await designPage.getByTestId("design-family").selectOption("Lora");
  await designPage.getByTestId("design-size-pt").fill("13");
  await designPage.getByTestId("design-line-height").fill("1.8");
  await designPage.getByTestId("design-alignment").selectOption("justify");
  await designPage.getByTestId("design-indent-em").fill("0.5");
  await designPage.getByTestId("design-paragraph-spacing-em").fill("0.25");
  await designPage.getByTestId("design-widows").fill("3");
  await designPage.getByTestId("design-orphans").fill("1");
  await designPage.getByTestId("design-text-color").fill("#123456");
  await designPage.getByTestId("design-scene-symbol").selectOption("asterisk");
  await designPage.getByTestId("design-quote-indent").fill("1.25");
  await designPage.getByTestId("design-quote-color").fill("#123456");
  await designPage.getByTestId("design-quote-alignment").selectOption("right");
  await designPage.getByTestId("design-dialogue-indent").fill("0.75");
  await designPage.getByTestId("design-dialogue-color").fill("#654321");
  await designPage.getByTestId("design-dialogue-alignment").selectOption("center");
  for (const [level, values] of Object.entries({
    h1: { family: "Lora", sizePt: "18", weight: "700", case: "uppercase", trackingEm: "0.1", alignment: "center", before: "1.3", after: "0.7", color: "#123456" },
    h2: { family: "Montserrat", sizePt: "20", weight: "600", case: "none", trackingEm: "0.05", alignment: "inherit", before: "0.4", after: "1.2", color: "#654321" },
    h3: { family: "Cormorant Garamond", sizePt: "14", weight: "400", case: "uppercase", trackingEm: "-0.05", alignment: "left", before: "0.5", after: "0.6", color: "#abcdef" },
  })) {
    await designPage.getByTestId(`heading-${level}-family`).selectOption(values.family);
    await designPage.getByTestId(`heading-${level}-size-pt`).fill(values.sizePt);
    await designPage.getByTestId(`heading-${level}-weight`).selectOption(values.weight);
    await designPage.getByTestId(`heading-${level}-case`).selectOption(values.case);
    await designPage.getByTestId(`heading-${level}-tracking-em`).fill(values.trackingEm);
    await designPage.getByTestId(`heading-${level}-alignment`).selectOption(values.alignment);
    await designPage.getByTestId(`heading-${level}-space-before-em`).fill(values.before);
    await designPage.getByTestId(`heading-${level}-space-after-em`).fill(values.after);
    await designPage.getByTestId(`heading-${level}-color`).fill(values.color);
  }
  await designPage.getByTestId("design-margin-top").fill("28");
  await designPage.getByTestId("design-margin-right").fill("24");
  await designPage.getByTestId("design-margin-bottom").fill("26");
  await designPage.getByTestId("design-margin-left").fill("30");
  assert.deepEqual(hydrationErrors, [], `a renderização inicial não deve gerar erros de hidratação: ${hydrationErrors.join(" | ")}`);
  await mkdir(screenshotDirectory, { recursive: true });
  await mkdir(designEvidenceDirectory, { recursive: true });
  await designPage.screenshot({ path: path.join(designEvidenceDirectory, "publication-designer-1280x900.png"), fullPage: true });
  await designPage.setViewportSize({ width: 1366, height: 768 });
  await designPage.screenshot({ path: path.join(designEvidenceDirectory, "publication-designer-1366x768.png"), fullPage: true });
  await designPage.getByLabel("Template editorial").selectOption("classic-horror");
  await designPage.locator(".publication-controls .primary-button").click();
  await designPage.getByRole("status").waitFor();
  const persistedTextDesign = await jsonRequest<{ overrides: { typography: Record<string, unknown>; headings: Record<string, Record<string, unknown>>; elements: Record<string, Record<string, unknown>>; marginsMm: Record<string, unknown> } }>(`/api/books/${createdBookId}/design`);
  assert.deepEqual(persistedTextDesign.data.overrides.marginsMm, { top: 28, right: 24, bottom: 26, left: 30 }, "salvar deve persistir overrides de margens");
  assert.deepEqual(persistedTextDesign.data.overrides.typography, {
    family: "Lora", sizePt: 13, lineHeight: 1.8, alignment: "justify", indentEm: 0.5,
    paragraphSpacingEm: 0.25, widows: 3, orphans: 1, color: "#123456",
  }, "salvar deve persistir os overrides da interface mesmo ao trocar template");
  assert.deepEqual(persistedTextDesign.data.overrides.headings, {
    h1: { family: "Lora", sizePt: 18, weight: 700, case: "uppercase", trackingEm: 0.1, alignment: "center", spaceBeforeEm: 1.3, spaceAfterEm: 0.7, color: "#123456" },
    h2: { family: "Montserrat", sizePt: 20, weight: 600, case: "none", trackingEm: 0.05, spaceBeforeEm: 0.4, spaceAfterEm: 1.2, color: "#654321" },
    h3: { family: "Cormorant Garamond", sizePt: 14, weight: 400, case: "uppercase", trackingEm: -0.05, alignment: "left", spaceBeforeEm: 0.5, spaceAfterEm: 0.6, color: "#abcdef" },
  }, "a API deve persistir overrides independentes e remover o alinhamento herdado de h2");
  assert.deepEqual(persistedTextDesign.data.overrides.elements.quote, { indentEm: 1.25, color: "#123456", alignment: "right" });
  assert.deepEqual(persistedTextDesign.data.overrides.elements.dialogue, { indentEm: 0.75, color: "#654321", alignment: "center" });
  assert.deepEqual(persistedTextDesign.data.overrides.elements.sceneBreak, { symbol: "asterisk" }, "o símbolo sobrescrito persiste para o toolbar do editor");
  await designPage.getByTestId("preview-tab").click();
  await designPage.getByTestId("preview-idle").waitFor({ timeout: 10_000 });
  const previewDesignSummary = await designPage.locator(".preview-summary").innerText();
  assert.ok(previewDesignSummary.includes("A4"), `Preview deve refletir o formato persistido após salvar: ${previewDesignSummary}`);
  assert.equal(previewDesignSummary.includes("14 × 21"), false, "Preview não deve exibir o design anterior após salvar");
  await designPage.getByTestId("project-tab").click();
  await designPage.reload({ waitUntil: "domcontentloaded" });
  assert.equal(await designPage.getByLabel("Template editorial").inputValue(), "classic-horror");
  assert.equal(await designPage.locator("#format-selection").inputValue(), "A4");
  assert.equal(await preview.getAttribute("data-width-mm"), "210");
  passed("template e formato persistem apos recarregar; a previa muda de dimensao");

  const designOptionsBeforeCorruption = await prisma.bookDesign.findUniqueOrThrow({ where: { bookId: createdBookId }, select: { customOptions: true } });
  const preservedOverrides = (designOptionsBeforeCorruption.customOptions as { overrides?: unknown }).overrides ?? {};
  for (const schemaVersion of [2, 3] as const) {
    const corruptedOptions = { schemaVersion, resolvedDesign: { schemaVersion }, overrides: preservedOverrides };
    await prisma.bookDesign.update({
      where: { bookId: createdBookId },
      data: { customOptions: corruptedOptions as never },
    });
    const corruptedPage = await designPage.goto(`${baseUrl}/books/${createdBookId}`, { waitUntil: "domcontentloaded" });
    assert.equal(corruptedPage?.status(), 200, `página não deve responder 500 para design v${schemaVersion} corrompido`);
    await designPage.getByTestId("design-corrupt-warning").waitFor();
    assert.equal(await designPage.getByRole("button", { name: "Salvar diagramação" }).isEnabled(), true);
    const unchangedOptions: { customOptions: unknown } = await prisma.bookDesign.findUniqueOrThrow({
      where: { bookId: createdBookId },
      select: { customOptions: true },
    });
    assert.deepEqual(unchangedOptions.customOptions, corruptedOptions, "abrir o livro não deve substituir o design corrompido");
    const repairResponse = designPage.waitForResponse((response) =>
      response.url().endsWith(`/api/books/${createdBookId}/design`) && response.request().method() === "PUT");
    await designPage.getByRole("button", { name: "Salvar diagramação" }).click();
    assert.equal((await repairResponse).status(), 200);
    await designPage.getByRole("status").filter({ hasText: "Configurações salvas." }).waitFor();
    const repairedOptions: { customOptions: unknown } = await prisma.bookDesign.findUniqueOrThrow({
      where: { bookId: createdBookId },
      select: { customOptions: true },
    });
    assert.equal((repairedOptions.customOptions as { schemaVersion?: number }).schemaVersion, 3);
  }
  passed("design v2/v3 corrompido mantém a página acessível e só é substituído ao salvar explicitamente");

  const previewPage = await browser.newPage();
  const previewErrors: string[] = [];
  const previewExternalRequests: string[] = [];
  const baseHost = new URL(baseUrl).host;
  const viewerOrigin = process.env.BOOKMAKER_PREVIEW_VIEWER_ORIGIN ?? "http://127.0.0.1:4173";
  const viewerHost = new URL(viewerOrigin).host;
  const redactPreviewToken = (message: string) => message.replace(/(\/api\/previews\/)[^/\s]+/g, "$1[redacted]");
  previewPage.on("pageerror", (error) => previewErrors.push(`pageerror: ${redactPreviewToken(error.message)}`));
  previewPage.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/Failed to load resource: the server responded with a status of (404|409|503) \(/.test(text)) return;
    if (/Failed to fetch a source document from [\s\S]* \(404 Not Found\)/.test(text)) return;
    previewErrors.push(`console: ${redactPreviewToken(text)}`);
  });
  previewPage.on("request", (request) => {
    try {
      const url = new URL(request.url());
      if ((url.protocol === "http:" || url.protocol === "https:") && url.host !== baseHost && url.host !== viewerHost) {
        previewExternalRequests.push(request.url());
      }
    } catch { /* URLs não HTTP não se comunicam com serviços externos. */ }
  });

  await previewPage.goto(`${baseUrl}/books/${createdBookId}`, { waitUntil: "domcontentloaded" });
  const previewTab = previewPage.getByRole("tab", { name: "Prévia" });
  await previewTab.waitFor();
  assert.equal(await previewTab.getAttribute("aria-selected"), "false");
  await previewPage.getByLabel("Formato físico").selectOption("A5");
  await previewTab.click();
  await previewPage.getByTestId("preview-idle").waitFor({ timeout: 10_000 });
  assert.equal(await previewPage.getByTestId("project-tabpanel").isVisible(), false);
  assert.equal(await previewPage.getByTestId("preview-tabpanel").isVisible(), true);
  await previewPage.getByTestId("preview-saved-content-note").waitFor();
  const previewSavedDesign = await jsonRequest<{ templateId: string; formatId: string; overrides: unknown }>(`/api/books/${createdBookId}/design`);
  assert.deepEqual(previewSavedDesign.data, {
    templateId: "classic-horror", formatId: "A4", overrides: { typography: {
      family: "Lora", sizePt: 13, lineHeight: 1.8, alignment: "justify", indentEm: 0.5,
      paragraphSpacingEm: 0.25, widows: 3, orphans: 1, color: "#123456",
    }, headings: {
      h1: { family: "Lora", sizePt: 18, weight: 700, case: "uppercase", trackingEm: 0.1, alignment: "center", spaceBeforeEm: 1.3, spaceAfterEm: 0.7, color: "#123456" },
      h2: { family: "Montserrat", sizePt: 20, weight: 600, case: "none", trackingEm: 0.05, spaceBeforeEm: 0.4, spaceAfterEm: 1.2, color: "#654321" },
      h3: { family: "Cormorant Garamond", sizePt: 14, weight: 400, case: "uppercase", trackingEm: -0.05, alignment: "left", spaceBeforeEm: 0.5, spaceAfterEm: 0.6, color: "#abcdef" },
    }, elements: {
      quote: { indentEm: 1.25, color: "#123456", alignment: "right" },
      dialogue: { indentEm: 0.75, color: "#654321", alignment: "center" },
      sceneBreak: { symbol: "asterisk" },
    }, marginsMm: { top: 28, right: 24, bottom: 26, left: 30 } },
  }, "abrir a aba Preview não pode salvar automaticamente alterações de design");
  passed("aba Prévia integra o Viewer ao projeto e mantém apenas conteúdo e design salvos");

  await previewPage.route(`${viewerOrigin}/`, (route) => route.fulfill({ status: 503 }));
  await previewPage.getByTestId("preview-open").click();
  await previewPage.getByTestId("preview-viewer-unavailable").filter({ hasText: "Viewer está indisponível" }).waitFor({ timeout: 10_000 });
  await previewPage.unroute(`${viewerOrigin}/`);

  await previewPage.route(`**/api/books/${createdBookId}/previews`, (route) => route.fulfill({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({ error: "PREVIEW_UNAVAILABLE", requestId: "test-request" }),
  }));
  await previewPage.getByTestId("preview-open").click();
  await previewPage.getByTestId("preview-error").filter({ hasText: "indisponível" }).waitFor({ timeout: 10_000 });
  await previewPage.unroute(`**/api/books/${createdBookId}/previews`);

  const createPreviewWait = previewPage.waitForResponse((response) =>
    response.url().endsWith(`/api/books/${createdBookId}/previews`) && response.request().method() === "POST");
  await previewPage.getByTestId("preview-open").click();
  const createPreviewResponse = await createPreviewWait;
  assert.equal(createPreviewResponse.status(), 201);
  const createdPreview = await createPreviewResponse.json() as { documentUrl: string };
  const paginatedCssResponse = await fetch(`${baseUrl}/api/previews/${createdPreview.documentUrl.split("/")[3]}/document/publication.css`);
  assert.equal(paginatedCssResponse.status, 200);
  const paginatedCss = await paginatedCssResponse.text();
  assert.match(paginatedCss, /--book-font-family: Lora/);
  assert.match(paginatedCss, /--book-font-size: 13pt/);
  assert.match(paginatedCss, /--book-line-height: 1\.8/);
  assert.match(paginatedCss, /--book-text-alignment: justify/);
  assert.match(paginatedCss, /\.book-publication \{ color: #123456; \}/);
  assert.match(paginatedCss, /\.book-publication p:not\(\.chapter-opening-paragraph\):not\(\.dialogue\):not\(\.scene-break\) \{ text-indent: 0\.5em; \}/);
  assert.match(paginatedCss, /\.book-publication p:not\(\.scene-break\) \{ margin-bottom: 0\.25em; \}/);
  assert.match(paginatedCss, /\.book-publication p \{ widows: 3; orphans: 1; \}/);
  assert.doesNotMatch(paginatedCss, /!important|html body\.book-publication/);
  const initialToken = createdPreview.documentUrl.split("/")[3]!;
  const viewerFrame = previewPage.frameLocator('[data-testid="preview-iframe"]');
  await viewerFrame.locator("#vivliostyle-viewer-viewport").waitFor({ timeout: 30_000 });
  await viewerFrame.locator("#vivliostyle-page-slider").waitFor({ timeout: 30_000 });
  let totalPreviewPages = 0;
  for (let attempt = 0; attempt < 120 && totalPreviewPages < 2; attempt++) {
    totalPreviewPages = Number(await viewerFrame.locator("#vivliostyle-page-slider").getAttribute("max").catch(() => "0"));
    if (totalPreviewPages < 2) await previewPage.waitForTimeout(250);
  }
  assert.ok(totalPreviewPages >= 2, `Viewer deve paginar o documento, observado max=${totalPreviewPages}`);
  const viewerText = await viewerFrame.locator("#vivliostyle-viewer-viewport").innerText();
  assert.match(viewerText, /fluxo revisado|capítulo 1|sumário/i, `conteúdo salvo deve aparecer no Viewer: ${viewerText.slice(0, 200)}`);
  const viewerPageNumber = viewerFrame.locator("#vivliostyle-page-number");
  const initialPageNumber = await viewerPageNumber.inputValue();
  await viewerFrame.locator("#vivliostyle-page-navigation-right").click();
  let secondPageNumber = initialPageNumber;
  for (let attempt = 0; attempt < 40 && secondPageNumber === initialPageNumber; attempt++) {
    await previewPage.waitForTimeout(100);
    secondPageNumber = await viewerPageNumber.inputValue();
  }
  assert.notEqual(secondPageNumber, initialPageNumber, "o controle nativo do Viewer deve avançar a página");

  await previewPage.setViewportSize({ width: 390, height: 844 });
  assert.equal(await previewPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "a aba Prévia não deve alargar o viewport móvel");
  const mobileStage = await previewPage.getByTestId("preview-iframe").boundingBox();
  assert.ok(mobileStage && mobileStage.x >= 0 && mobileStage.x + mobileStage.width <= 390, "iframe do Viewer deve caber no viewport móvel");
  const mobileViewerUrl = await previewPage.getByTestId("preview-iframe").getAttribute("src");
  await previewPage.setViewportSize({ width: 1280, height: 900 });
  await previewPage.waitForFunction((previousUrl) =>
    document.querySelector<HTMLIFrameElement>('[data-testid="preview-iframe"]')?.src !== previousUrl, mobileViewerUrl);
  const desktopViewer = previewPage.frameLocator('[data-testid="preview-iframe"]');
  await desktopViewer.locator("#vivliostyle-page-slider").waitFor({ timeout: 30_000 });
  const readDesktopGeometry = () => desktopViewer.locator("#vivliostyle-viewer-viewport").evaluate((viewport) => {
    const viewportRect = viewport.getBoundingClientRect();
    const pages = Array.from(document.querySelectorAll("[data-vivliostyle-page-container]"), (page) => {
      const rect = page.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }).filter((page) => page.width > 0 && page.height > 0);
    return { viewport: { y: viewportRect.y, height: viewportRect.height }, pages };
  });
  let desktopGeometry = await readDesktopGeometry();
  for (let attempt = 0; attempt < 120 && desktopGeometry.pages.length === 0; attempt++) {
    await previewPage.waitForTimeout(100);
    desktopGeometry = await readDesktopGeometry();
  }
  await desktopViewer.locator("#vivliostyle-loading-overlay").waitFor({ state: "hidden", timeout: 30_000 });
  assert.ok(desktopGeometry.pages.some((page) => page.y >= desktopGeometry.viewport.y
    && page.y + page.height <= desktopGeometry.viewport.y + desktopGeometry.viewport.height),
  `página inteira deve caber na área visível do Viewer em 1280x900: ${JSON.stringify(desktopGeometry)}`);
  const desktopViewerUrl = await previewPage.getByTestId("preview-iframe").getAttribute("src");
  await previewPage.getByTestId("preview-iframe").screenshot({ path: path.join(screenshotDirectory, "preview-viewer-1280x900.png") });
  await previewPage.setViewportSize({ width: 1366, height: 768 });
  await previewPage.waitForFunction((previousUrl) =>
    document.querySelector<HTMLIFrameElement>('[data-testid="preview-iframe"]')?.src !== previousUrl, desktopViewerUrl);
  const compactViewer = previewPage.frameLocator('[data-testid="preview-iframe"]');
  await compactViewer.locator("#vivliostyle-viewer-viewport").waitFor({ timeout: 30_000 });
  const readCompactGeometry = () => compactViewer.locator("#vivliostyle-viewer-viewport").evaluate((viewport) => {
    const viewportRect = viewport.getBoundingClientRect();
    const pages = Array.from(document.querySelectorAll("[data-vivliostyle-page-container]"), (page) => {
      const rect = page.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }).filter((page) => page.width > 0 && page.height > 0);
    return { viewport: { y: viewportRect.y, height: viewportRect.height }, pages };
  });
  let compactGeometry = await readCompactGeometry();
  for (let attempt = 0; attempt < 120 && compactGeometry.pages.length === 0; attempt++) {
    await previewPage.waitForTimeout(100);
    compactGeometry = await readCompactGeometry();
  }
  await compactViewer.locator("#vivliostyle-loading-overlay").waitFor({ state: "hidden", timeout: 30_000 });
  assert.ok(compactGeometry.pages.some((page) => page.y >= compactGeometry.viewport.y
    && page.y + page.height <= compactGeometry.viewport.y + compactGeometry.viewport.height),
  `página inteira deve caber na área visível do Viewer em 1366x768: ${JSON.stringify(compactGeometry)}`);
  await previewPage.getByTestId("preview-iframe").screenshot({ path: path.join(screenshotDirectory, "preview-viewer-1366x768.png") });
  passed("Viewer mostra uma página inteira em 1280x900 e 1366x768 e permanece contido no viewport móvel");

  const renewPreviewWait = previewPage.waitForResponse((response) =>
    response.url().endsWith(`/api/previews/${initialToken}/renew`) && response.request().method() === "POST");
  await previewPage.getByTestId("preview-renew").click();
  const renewPreviewResponse = await renewPreviewWait;
  assert.equal(renewPreviewResponse.status(), 200);
  const renewedPreview = await renewPreviewResponse.json() as { documentUrl: string };
  const renewedToken = renewedPreview.documentUrl.split("/")[3]!;
  assert.notEqual(renewedToken, initialToken);
  await previewPage.getByTestId("preview-notice").filter({ hasText: "Sessão renovada" }).waitFor({ timeout: 10_000 });
  assert.equal((await fetch(`${baseUrl}${createdPreview.documentUrl}`)).status, 404, "token anterior à renovação deve ser invalidado");
  await previewPage.frameLocator('[data-testid="preview-iframe"]').locator("#vivliostyle-viewer-viewport").waitFor({ timeout: 30_000 });
  assert.ok((await previewPage.getByTestId("preview-iframe").getAttribute("src") ?? "").includes(renewedPreview.documentUrl));
  passed("UI renova a sessão, rotaciona token e recarrega o Viewer");

  const revokePreviewWait = previewPage.waitForResponse((response) =>
    response.url().endsWith(`/api/previews/${renewedToken}`) && response.request().method() === "DELETE");
  await previewPage.getByTestId("preview-revoke").click();
  const revokePreviewResponse = await revokePreviewWait;
  assert.equal(revokePreviewResponse.status(), 204);
  await previewPage.getByTestId("preview-revoked").waitFor({ timeout: 10_000 });
  assert.equal(await previewPage.getByTestId("preview-iframe").count(), 0);
  assert.equal((await fetch(`${baseUrl}${renewedPreview.documentUrl}`)).status, 404, "revogar deve bloquear os assets no servidor");
  passed("UI encerra e revoga a sessão");

  const limitTokens: string[] = [];
  for (let index = 0; index < 3; index++) {
    const limitedSession: { response: Response; data: { documentUrl: string } } =
      await jsonRequest<{ documentUrl: string }>(`/api/books/${createdBookId}/previews`, "POST");
    assert.equal(limitedSession.response.status, 201);
    limitTokens.push(limitedSession.data.documentUrl.split("/")[3]!);
  }
  await previewPage.getByTestId("preview-open").click();
  await previewPage.getByTestId("preview-error").filter({ hasText: "limite de sessões" }).waitFor({ timeout: 10_000 });
  for (const tokenToDelete of limitTokens) {
    assert.equal((await jsonRequest(`/api/previews/${tokenToDelete}`, "DELETE")).response.status, 204);
  }
  passed("UI comunica o limite real de sessões simultâneas");

  let expiringServerToken = "";
  await previewPage.route(`**/api/books/${createdBookId}/previews`, async (route) => {
    const response = await route.fetch();
    const payload = await response.json() as { documentUrl: string; expiresAt: string };
    expiringServerToken = payload.documentUrl.split("/")[3]!;
    payload.expiresAt = new Date(Date.now() + 5_000).toISOString();
    await route.fulfill({ response, json: payload });
  });
  await previewPage.getByTestId("preview-open").click();
  await previewPage.frameLocator('[data-testid="preview-iframe"]').locator("#vivliostyle-viewer-viewport").waitFor({ timeout: 30_000 });
  await previewPage.route(`**/api/previews/${expiringServerToken}/document/**`, (route) => route.fulfill({ status: 404 }));
  await previewPage.getByTestId("preview-expired").waitFor({ timeout: 10_000 });
  assert.equal(await previewPage.getByTestId("preview-iframe").count(), 0, "a UI deve encerrar a sessão quando o servidor confirmar expiração");
  await previewPage.unroute(`**/api/previews/${expiringServerToken}/document/**`);
  if (expiringServerToken) await jsonRequest(`/api/previews/${expiringServerToken}`, "DELETE");
  await previewPage.unroute(`**/api/books/${createdBookId}/previews`);
  passed("expiração confirmada pelo servidor remove o Viewer e exige uma nova sessão");

  const exitSessionWait = previewPage.waitForResponse((response) =>
    response.url().endsWith(`/api/books/${createdBookId}/previews`) && response.request().method() === "POST");
  await previewPage.getByTestId("preview-open").click();
  const exitSessionResponse = await exitSessionWait;
  assert.equal(exitSessionResponse.status(), 201);
  const exitSession = await exitSessionResponse.json() as { documentUrl: string };
  await previewPage.getByTestId("preview-iframe").waitFor({ state: "attached", timeout: 10_000 });
  await previewPage.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
  let exitRevocationStatus = 200;
  for (let attempt = 0; attempt < 20 && exitRevocationStatus !== 404; attempt++) {
    exitRevocationStatus = (await fetch(`${baseUrl}${exitSession.documentUrl}`)).status;
    if (exitRevocationStatus !== 404) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(exitRevocationStatus, 404, "sair do projeto deve revogar a sessão ativa");
  const relevantPreviewErrors = previewErrors.filter((message) => !/favicon\.ico|ResizeObserver loop/i.test(message));
  assert.deepEqual(relevantPreviewErrors, [], `erros durante Preview: ${relevantPreviewErrors.join(" | ")}`);
  assert.deepEqual(previewExternalRequests, [], `Preview não deve fazer requisições externas: ${previewExternalRequests.join(" | ")}`);
  passed("sair do projeto revoga a sessão e a UI não solicita recursos externos");
  await previewPage.close();

  const editorPage = await browser.newPage();
  await editorPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  const editorListStyles = await editorPage.locator(".tiptap-surface").evaluate((surface) => {
    const list = document.createElement("ul");
    const item = document.createElement("li");
    item.textContent = "item de medição";
    list.append(item);
    surface.append(list);
    const style = getComputedStyle(list);
    const itemStyle = getComputedStyle(item);
    const result = { listStyle: style.listStyleType, padding: parseFloat(style.paddingLeft), itemDisplay: itemStyle.display };
    list.remove();
    return result;
  });
  assert.deepEqual(editorListStyles, { listStyle: "disc", padding: 27, itemDisplay: "list-item" }, "lista do editor deve exibir marcador, recuo e item de lista");
  const sceneButton = editorPage.getByTestId("insert-scene-break");
  await sceneButton.waitFor();
  assert.equal(await sceneButton.innerText(), "*", "o botão reflete o símbolo efetivo salvo para o livro");
  await editorPage.locator(".tiptap-surface p").last().click();
  await editorPage.locator(".tiptap-surface p").last().press("End");
  const sceneCountBeforeInsert = await editorPage.locator(".tiptap-surface hr[data-scene-break]").count();
  await sceneButton.click();
  assert.equal(await editorPage.locator(".tiptap-surface hr[data-scene-break]").count(), sceneCountBeforeInsert + 1, "o botão insere o node sceneBreak existente no documento");
  const sceneGlyph = await editorPage.locator(".tiptap-surface hr[data-scene-break]").last().evaluate((node) => getComputedStyle(node, "::after").content);
  assert.equal(sceneGlyph, '"*"', "o node sceneBreak no editor deve exibir o glifo efetivo salvo para o livro");
  assert.equal(await editorPage.locator(".manuscript-nav-item").count(), 3);
  assert.equal(await editorPage.locator(".manuscript-nav-item.is-current").innerText().then((value) => value.includes(exportChapters[0]!.title)), true);
  await editorPage.locator(".manuscript-nav-item").first().click();
  await editorPage.waitForURL(`**/books/${createdBookId}/write/${sections[0].id}`);
  assert.equal(await editorPage.getByTestId("generated-content-notice").innerText().then((text) => text.includes("Gerado automaticamente") && text.includes("metadados do livro")), true);
  await editorPage.locator(".manuscript-nav-item").nth(1).click();
  await editorPage.waitForURL(`**/books/${createdBookId}/write/${sections[1].id}`);
  assert.equal(await editorPage.getByTestId("generated-content-notice").innerText().then((text) => text.includes("Gerado automaticamente") && text.includes("títulos dos capítulos")), true);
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
  assert.ok(JSON.stringify(browserSaved.data.sections.find(({ id }) => id === sections[2].id)?.content).includes('"type":"sceneBreak"'), "inserção mantém o formato de documento sceneBreak existente");
  passed("debounce do editor salva alterações feitas no navegador e o PostgreSQL as recupera");
  const secondExportChapter = await jsonRequest<{ id: string }>(`/api/books/${createdBookId}/sections`, "POST", {
    type: "CHAPTER",
    title: exportChapters[1]!.title,
    position: 3,
    content: { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: `${exportChapters[1]!.title} abre nesta página.` }] },
      { type: "paragraph", content: [{ type: "text", text: exportChapters[1]!.marker }] },
    ] },
  });
  assert.equal(secondExportChapter.response.status, 201);
  const directExportHistory = await jsonRequest<{ error?: string }>(`/api/books/${createdBookId}/exports`);
  assert.equal(directExportHistory.response.status, 200, `history API: ${JSON.stringify(directExportHistory.data)}`);
  await designPage.getByTestId("export-empty").waitFor({ timeout: 10_000 });
  await designPage.waitForFunction(() => {
    const button = document.querySelector<HTMLButtonElement>('[data-testid="export-request"]');
    return button !== null && !button.disabled;
  }, undefined, { timeout: 10_000 });
  await designPage.bringToFront();
  const exportButton = designPage.getByTestId("export-request");
  await exportButton.scrollIntoViewIfNeeded();
  const hitTarget = await exportButton.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return target?.closest('[data-testid="export-request"]') ? "export-request" : target?.outerHTML.slice(0, 180) ?? "none";
  });
  assert.equal(hitTarget, "export-request", `alvo no centro do botão: ${hitTarget}`);
  const exportRequestResponse = designPage.waitForResponse((response) => response.url().includes(`/api/books/${createdBookId}/exports`) && response.request().method() === "POST");
  await exportButton.click();
  const exportResponse = await exportRequestResponse.catch(async (error: unknown) => {
    const buttonState = await designPage.getByTestId("export-request").evaluate((element) => ({
      text: element.textContent, disabled: (element as HTMLButtonElement).disabled,
    }));
    const panelText = await designPage.getByTestId("export-panel").innerText();
    throw new Error(`${String(error)}\nBotão: ${JSON.stringify(buttonState)}\nPainel: ${panelText}\nExportação no navegador: ${exportNetworkEvents.join(" | ")}`);
  });
  assert.equal(exportResponse.status(), 202);
  await designPage.getByTestId("export-status").filter({ hasText: "Concluída" }).waitFor({ timeout: 180_000 });
  const downloadLink = designPage.getByTestId("export-download").first();
  const downloadWait = designPage.waitForEvent("download");
  await downloadLink.scrollIntoViewIfNeeded();
  await downloadLink.click();
  const download = await downloadWait;
  assert.equal(download.suggestedFilename(), "Fluxo-revisado.pdf");
  const downloadStream = await download.createReadStream();
  assert.ok(downloadStream);
  const downloadChunks: Buffer[] = [];
  for await (const chunk of downloadStream) downloadChunks.push(Buffer.from(chunk));
  const downloadedPdf = Buffer.concat(downloadChunks);
  const exportPdfReport = await validatePdfBuffer(downloadedPdf, {
    widthMm: 210,
    heightMm: 297,
    expectedFontFamily: "Lora",
    chapters: exportChapters,
  });
  assert.ok(exportPdfReport.pageCount > 0);
  const removeSecondExportChapter = await jsonRequest(`/api/books/${createdBookId}/sections/${secondExportChapter.data.id}`, "DELETE");
  assert.equal(removeSecondExportChapter.response.status, 204);
  passed(`E2E exporta e baixa PDF real A4 íntegro: ${exportPdfReport.pageCount} páginas, fonte ${exportPdfReport.fontFamily} incorporada, texto e sumário conferidos`);
  editorPage.once("dialog", (dialog) => void dialog.accept("Ponto manual de teste"));
  await editorPage.getByRole("button", { name: "Criar ponto de restauração" }).click();
  await editorPage.getByText("Ponto de restauração criado.", { exact: true }).waitFor();
  await editorPage.getByLabel("Filtrar tipo de versão").selectOption("MANUAL");
  await editorPage.locator(".version-history > summary").click();
  await editorPage.getByText("Ponto manual de teste", { exact: false }).waitFor();
  let partialRestoreSummary = "";
  editorPage.once("dialog", (dialog) => { partialRestoreSummary = dialog.message(); void dialog.accept(); });
  await editorPage.getByRole("button", { name: "Só esta seção" }).first().click();
  await editorPage.getByRole("status").filter({ hasText: /recuperada/ }).waitFor();
  assert.ok(partialRestoreSummary.includes("esta seção"), "confirmação deve resumir a restauração parcial");
  let fullRestoreSummary = "";
  editorPage.once("dialog", (dialog) => { fullRestoreSummary = dialog.message(); void dialog.accept(); });
  const fullRestoreResponse = editorPage.waitForResponse((response) => response.url().includes(`/api/books/${createdBookId}/versions`) && response.request().method() === "POST");
  await editorPage.getByRole("button", { name: "Recuperar" }).first().click();
  assert.equal((await fullRestoreResponse).status(), 200);
  await editorPage.getByRole("status").filter({ hasText: /recuperada/ }).waitFor();
  assert.ok(fullRestoreSummary.startsWith("Restaurar o livro?"), `confirmação deve resumir a restauração do livro; recebido: ${fullRestoreSummary}`);
  await editorPage.getByLabel("Filtrar tipo de versão").selectOption("");
  passed("interface cria, lista e restaura ponto manual com resumo do escopo da mudança");
  let largeRequestBodySize = 0;
  let largeRequestStatus = 0;
  let resolveLargeRequest: (() => void) | undefined;
  const largeRequestObserved = new Promise<void>((resolve) => { resolveLargeRequest = resolve; });
  await editorPage.route(`**/api/books/${createdBookId}/content`, async (route) => {
    if (route.request().method() === "PATCH" && (route.request().postData()?.length ?? 0) > 70_000) {
      largeRequestBodySize = route.request().postData()?.length ?? 0;
      const response = await route.fetch();
      largeRequestStatus = response.status();
      await route.fulfill({ response });
      resolveLargeRequest?.();
    } else await route.continue();
  });
  await editable.click();
  await editorPage.keyboard.insertText("x".repeat(70_000));
  await Promise.race([largeRequestObserved, new Promise((_, reject) => setTimeout(() => reject(new Error("PATCH de 70 KB digitados não foi observado")), 15_000))]);
  assert.ok(largeRequestBodySize > 70_000, "PATCH deve enviar o documento digitado de 70 KB");
  assert.equal(largeRequestStatus, 200, "PATCH de 70 KB digitados deve concluir sem falha de transporte");
  const scrollColumn = editorPage.getByTestId("document-scroll-column");
  await scrollColumn.evaluate((element) => { element.scrollTop = 0; });
  const desktopBefore = await editorPage.evaluate(() => ({ navTop: document.querySelector('[data-testid="chapter-navigation"]')!.getBoundingClientRect().top, toolbarTop: document.querySelector('[data-testid="editor-toolbar"]')!.getBoundingClientRect().top }));
  await scrollColumn.hover();
  await editorPage.mouse.wheel(0, 650);
  await editorPage.waitForFunction(() => (document.querySelector('[data-testid="document-scroll-column"]')?.scrollTop ?? 0) > 0);
  const desktopAfter = await editorPage.evaluate(() => ({ scrollTop: document.querySelector<HTMLElement>('[data-testid="document-scroll-column"]')?.scrollTop ?? 0, navTop: document.querySelector('[data-testid="chapter-navigation"]')!.getBoundingClientRect().top, toolbarTop: document.querySelector('[data-testid="editor-toolbar"]')!.getBoundingClientRect().top, pageScrollTop: document.documentElement.scrollTop }));
  assert.ok(desktopAfter.scrollTop > 0, "roda deve rolar a coluna do documento no desktop");
  assert.equal(desktopAfter.navTop, desktopBefore.navTop, "navegação de capítulos deve manter a posição no desktop");
  assert.equal(desktopAfter.toolbarTop, desktopBefore.toolbarTop, "barra de ferramentas sticky deve manter a posição no desktop");
  assert.equal(desktopAfter.pageScrollTop, 0, "a página externa não deve rolar junto com o documento");
  await editorPage.setViewportSize({ width: 390, height: 844 });
  await scrollColumn.evaluate((element) => { element.scrollTop = 0; });
  const mobileBefore = await editorPage.evaluate(() => ({ navTop: document.querySelector('[data-testid="chapter-navigation"]')!.getBoundingClientRect().top, toolbarTop: document.querySelector('[data-testid="editor-toolbar"]')!.getBoundingClientRect().top }));
  await scrollColumn.hover();
  await editorPage.mouse.wheel(0, 650);
  await editorPage.waitForFunction(() => (document.querySelector('[data-testid="document-scroll-column"]')?.scrollTop ?? 0) > 0);
  const mobileAfter = await editorPage.evaluate(() => ({ scrollTop: document.querySelector<HTMLElement>('[data-testid="document-scroll-column"]')?.scrollTop ?? 0, navTop: document.querySelector('[data-testid="chapter-navigation"]')!.getBoundingClientRect().top, toolbarTop: document.querySelector('[data-testid="editor-toolbar"]')!.getBoundingClientRect().top, pageScrollTop: document.documentElement.scrollTop, documentWidth: document.documentElement.scrollWidth }));
  assert.ok(mobileAfter.scrollTop > 0, "toque/roda deve rolar a coluna do documento no móvel");
  assert.equal(mobileAfter.navTop, mobileBefore.navTop, "painel de capítulos deve permanecer ancorado no móvel");
  assert.equal(mobileAfter.toolbarTop, mobileBefore.toolbarTop, "barra de ferramentas sticky deve manter a posição no móvel");
  assert.equal(mobileAfter.pageScrollTop, 0, "a página externa não deve rolar no móvel");
  assert.ok(mobileAfter.documentWidth <= 390, "o documento não deve alargar a tela móvel");
  await editorPage.setViewportSize({ width: 1280, height: 900 });
  await editorPage.getByTestId("chapter-navigation").locator(".manuscript-nav-item").first().click();
  await editorPage.waitForURL(`**/books/${createdBookId}/write/${sections[0].id}`);
  assert.equal(await scrollColumn.evaluate((element) => element.scrollTop), 0, "trocar de capítulo deve voltar a rolagem ao topo");
  await editorPage.getByTestId("chapter-navigation").locator(".manuscript-nav-item").nth(2).click();
  await editorPage.waitForURL(`**/books/${createdBookId}/write/${sections[2].id}`);
  await editable.evaluate((element) => (element as HTMLElement).focus());
  assert.notEqual(await editable.evaluate((element) => getComputedStyle(element).caretColor), "rgba(0, 0, 0, 0)", "cursor de texto deve ter cor visível");
  passed("roda desktop e móvel rola somente o documento; navegação e barra ficam fixas e capítulo novo abre no topo");
  await editorPage.unroute(`**/api/books/${createdBookId}/content`);
  await editable.fill("Autosave verificado no navegador.");
  await editorPage.waitForFunction(async ({ bookId, sectionId }: { bookId: string; sectionId: string }) => {
    const response = await fetch(`/api/books/${bookId}`);
    const book = await response.json() as { sections: Array<{ id: string; content: unknown }> };
    return JSON.stringify(book.sections.find(({ id }) => id === sectionId)?.content).includes("Autosave verificado no navegador.");
  }, { bookId: createdBookId, sectionId: sections[2].id }, { timeout: 10_000 });
  passed("autosave do navegador envia capítulo de 70 KB digitados sem Failed to fetch");
  let releaseDelayedSave: (() => void) | undefined;
  let signalDelayedSave: (() => void) | undefined;
  const delayedSaveIntercepted = new Promise<void>((resolve) => { signalDelayedSave = resolve; });
  await editorPage.route(`**/api/books/${createdBookId}/content`, async (route) => {
    if (!releaseDelayedSave) {
      signalDelayedSave?.();
      await new Promise<void>((resolve) => { releaseDelayedSave = resolve; });
    }
    await route.continue();
  });
  await editable.click();
  await editable.pressSequentially(" PRIMEIRO");
  await delayedSaveIntercepted;
  await editable.pressSequentially(" SEGUNDO");
  await editorPage.locator(".manuscript-nav-item").first().click();
  releaseDelayedSave?.();
  await editorPage.waitForURL(`**/books/${createdBookId}/write/${sections[0].id}`, { timeout: 10_000 });
  await editorPage.unroute(`**/api/books/${createdBookId}/content`);
  const latestWhileSaving = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(latestWhileSaving.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("PRIMEIRO SEGUNDO"));
  passed("edição durante requisição atrasada persiste a versão mais recente no PostgreSQL");
  await editorPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  const chapterTitle = editorPage.locator(".document-title");
  let rejectTitleSave = true;
  await editorPage.route(`**/api/books/${createdBookId}/sections/${sections[2].id}`, async (route) => {
    if (rejectTitleSave && route.request().method() === "PATCH") { rejectTitleSave = false; await route.abort(); return; }
    await route.continue();
  });
  await chapterTitle.fill("Título com falha de rede");
  await chapterTitle.press("Tab");
  await editorPage.locator(".editor-footer p.save-error").waitFor();
  const titleDraft = await editorPage.evaluate((sectionId) => localStorage.getItem(`bookmaker:title-draft:${location.pathname.split("/")[2]}:${sectionId}`), sections[2].id);
  assert.equal(titleDraft, "Título com falha de rede");
  const beforeBlockedSwitch = editorPage.url();
  await editorPage.locator(".manuscript-nav-item").first().click();
  assert.equal(editorPage.url(), beforeBlockedSwitch, "troca de seção deve aguardar título que não foi salvo");
  await editorPage.unroute(`**/api/books/${createdBookId}/sections/${sections[2].id}`);
  await chapterTitle.click();
  await chapterTitle.press("Tab");
  await editorPage.locator(".manuscript-nav-item").filter({ hasText: "Título com falha de rede" }).waitFor();
  const titleSaved = await jsonRequest<{ sections: Array<{ id: string; title: string }> }>(`/api/books/${createdBookId}`);
  assert.equal(titleSaved.data.sections.find(({ id }) => id === sections[2].id)?.title, "Título com falha de rede");
  passed("falha ao salvar título preserva rascunho, bloqueia navegação e permite nova tentativa");
  const noteText = [
    "Trecho da primeira nota editorial.",
    "Trecho da segunda nota editorial.",
    ...Array.from({ length: 50 }, (_, index) => `Parágrafo de teste ${index + 1}: texto suficiente para provocar rolagem e reflow sem alterar a estrutura do manuscrito.`),
  ];
  await editable.fill(noteText.join("\n"));
  await editorPage.getByText(noteText[0], { exact: true }).waitFor();
  await editorPage.getByText(noteText[1], { exact: true }).waitFor();
  await editorPage.getByText("Salvo no PostgreSQL.", { exact: true }).waitFor({ timeout: 10_000 });
  await editorPage.getByText(noteText[0], { exact: true }).click();
  await editable.press("Home");
  await editable.press("Shift+End");
  editorPage.once("dialog", (dialog) => void dialog.accept("Checar continuidade desta passagem."));
  await editorPage.getByRole("button", { name: "Inserir nota na seleção" }).click();
  await editorPage.getByText("Checar continuidade desta passagem.", { exact: true }).waitFor();
  await editorPage.getByText(noteText[1], { exact: true }).click();
  await editable.press("Home");
  await editable.press("Shift+End");
  editorPage.once("dialog", (dialog) => void dialog.accept("Verificar espaçamento entre notas."));
  await editorPage.getByRole("button", { name: "Inserir nota na seleção" }).click();
  await editorPage.getByText("Verificar espaçamento entre notas.", { exact: true }).waitFor();
  await editorPage.getByText("Salvo no PostgreSQL.", { exact: true }).waitFor({ timeout: 10_000 });
  const noted = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(noted.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("editorialNote"));
  const noteCards = editorPage.getByTestId("editorial-note-card");
  assert.equal(await noteCards.count(), 2, "as notas permanecem no DOM ainda que suas âncoras saiam da janela");
  const noteGeometry = async () => editorPage.evaluate(() => {
    const anchors = [...document.querySelectorAll<HTMLElement>('[data-testid="editorial-note-anchor"]')];
    return [...document.querySelectorAll<HTMLElement>('[data-testid="editorial-note-card"]')].map((card) => {
      const anchor = anchors.find((item) => item.dataset.editorialNote === card.dataset.noteId);
      const cardRect = card.getBoundingClientRect();
      const anchorRect = anchor?.getBoundingClientRect();
      return {
        top: cardRect.top,
        bottom: cardRect.bottom,
        anchorTop: anchorRect?.top ?? Number.NaN,
        inlineTop: card.style.top,
      };
    });
  });
  const editorialDesktopBefore = await noteGeometry();
  assert.equal(editorialDesktopBefore.length, 2);
  assert.ok(editorialDesktopBefore[0].bottom <= editorialDesktopBefore[1].top, "notas próximas não devem se sobrepor");
  for (const note of editorialDesktopBefore) assert.ok(Math.abs(note.top - note.anchorTop) < 100, "cada nota deve ficar próxima à sua âncora");
  await scrollColumn.evaluate((element) => { element.scrollTop = 180; });
  await editorPage.waitForFunction(() => (document.querySelector<HTMLElement>('[data-testid="document-scroll-column"]')?.scrollTop ?? 0) >= 180);
  const editorialDesktopAfter = await noteGeometry();
  assert.equal(await noteCards.count(), 2, "notas fora da janela visível continuam preservadas");
  assert.deepEqual(editorialDesktopAfter.map(({ inlineTop }) => inlineTop), editorialDesktopBefore.map(({ inlineTop }) => inlineTop), "rolagem não recalcula posições nem provoca estado React");
  for (let index = 0; index < editorialDesktopAfter.length; index++) {
    assert.ok(Math.abs((editorialDesktopAfter[index].top - editorialDesktopAfter[index].anchorTop) - (editorialDesktopBefore[index].top - editorialDesktopBefore[index].anchorTop)) < 2, "a nota deve acompanhar a âncora durante a rolagem desktop");
  }
  await scrollColumn.evaluate((element) => { element.scrollTop = 0; });
  await editorPage.setViewportSize({ width: 900, height: 900 });
  await editorPage.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const resizedNotes = await noteGeometry();
  assert.ok(resizedNotes[0].bottom <= resizedNotes[1].top, "notas devem continuar separadas após reflow");
  for (const note of resizedNotes) assert.ok(Math.abs(note.top - note.anchorTop) < 100, "o reflow não deve desalinhar a nota de sua âncora");
  await editorPage.setViewportSize({ width: 390, height: 844 });
  await scrollColumn.evaluate((element) => { element.scrollTop = 0; });
  await editorPage.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const editorialMobileBefore = await noteGeometry();
  await scrollColumn.evaluate((element) => { element.scrollTop = 180; });
  await editorPage.waitForFunction(() => {
    const scrollTop = document.querySelector<HTMLElement>('[data-testid="document-scroll-column"]')?.scrollTop ?? 0;
    const noteLayer = document.querySelector<HTMLElement>('[data-testid="editorial-notes-layer"]');
    return scrollTop >= 180 && Number(noteLayer?.style.getPropertyValue("--notes-scroll-top").replace("px", "")) === scrollTop;
  });
  const editorialMobileAfter = await noteGeometry();
  assert.equal(await noteCards.count(), 2);
  for (let index = 0; index < editorialMobileAfter.length; index++) {
    const beforeOffset = editorialMobileBefore[index].top - editorialMobileBefore[index].anchorTop;
    const afterOffset = editorialMobileAfter[index].top - editorialMobileAfter[index].anchorTop;
    assert.ok(Math.abs(afterOffset - beforeOffset) < 2, `a nota deve acompanhar a âncora durante a rolagem móvel: antes=${beforeOffset}, depois=${afterOffset}`);
  }
  passed("notas editoriais acompanham as âncoras sem re-render por rolagem, sem perda e sem sobreposição após reflow");
  await editorPage.setViewportSize({ width: 390, height: 844 });
  await editorPage.getByTestId("chapter-panel-toggle").click();
  assert.ok((await editorPage.getByTestId("writing-layout").getAttribute("class"))?.includes("sidebar-open"));
  // O scrim cobre o documento por desenho; force atravessa o hit target coberto pelo overlay.
  await editorPage.getByTestId("writing-scrim").click({ force: true });
  await editorPage.waitForFunction(() => !document.querySelector('[data-testid="writing-layout"]')?.classList.contains("sidebar-open"));
  await editorPage.getByTestId("notes-panel-toggle").click();
  assert.ok((await editorPage.getByTestId("writing-layout").getAttribute("class"))?.includes("notes-open"));
  assert.equal(await editorPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  // O scrim cobre o documento por desenho; force atravessa o hit target coberto pelo overlay.
  await editorPage.getByTestId("writing-scrim").click({ force: true });
  await editorPage.waitForFunction(() => !document.querySelector('[data-testid="writing-layout"]')?.classList.contains("notes-open"));
  await editorPage.setViewportSize({ width: 1280, height: 900 });
  passed("em tela estreita, navegação e notas abrem em painéis sem comprimir ou alargar a escrita");
  editorPage.once("dialog", (dialog) => void dialog.accept("Nota revisada."));
  await noteCards.nth(0).getByRole("button", { name: "Editar" }).click();
  await editorPage.getByText("Nota revisada.", { exact: true }).waitFor();
  await editorPage.getByText("Salvo no PostgreSQL.", { exact: true }).waitFor({ timeout: 10_000 });
  const editedNote = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(editedNote.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("Nota revisada."));
  passed("nota editorial pode ser editada no painel lateral");
  editorPage.once("dialog", (dialog) => void dialog.accept());
  await noteCards.nth(0).getByRole("button", { name: "Excluir" }).click();
  await editorPage.getByText("Nota revisada.", { exact: true }).waitFor({ state: "detached" });
  editorPage.once("dialog", (dialog) => void dialog.accept());
  await noteCards.first().getByRole("button", { name: "Excluir" }).click();
  await editorPage.getByText("Selecione um trecho e use", { exact: false }).waitFor();
  passed("nota editorial pode ser removida sem alterar o fluxo de autosave");
  editorPage.once("dialog", (dialog) => void dialog.accept("Consulta acessível no manuscrito."));
  await editorPage.getByRole("button", { name: "Inserir nota de rodapé" }).click();
  const footnoteMarker = editorPage.getByTestId("footnote-marker");
  await footnoteMarker.waitFor();
  assert.equal(await footnoteMarker.innerText(), "[nota]");
  await footnoteMarker.click();
  const footnoteContent = editorPage.getByTestId("footnote-content");
  await footnoteContent.waitFor();
  assert.equal(await footnoteContent.innerText(), "Consulta acessível no manuscrito.");
  assert.equal(await footnoteMarker.getAttribute("aria-expanded"), "true");
  await editorPage.getByText("Salvo no PostgreSQL.", { exact: true }).waitFor({ timeout: 10_000 });
  const footnoteSaved = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(footnoteSaved.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("Consulta acessível no manuscrito."));
  await editorPage.reload({ waitUntil: "networkidle" });
  const reopenedMarker = editorPage.getByTestId("footnote-marker");
  await reopenedMarker.waitFor();
  await reopenedMarker.click();
  await editorPage.getByTestId("footnote-content").getByText("Consulta acessível no manuscrito.", { exact: true }).waitFor();
  await reopenedMarker.click();
  await editorPage.setViewportSize({ width: 390, height: 844 });
  await reopenedMarker.click();
  const mobileFootnote = editorPage.getByTestId("footnote-content");
  await mobileFootnote.waitFor();
  const mobileFootnoteBox = await mobileFootnote.boundingBox();
  assert.ok(mobileFootnoteBox && mobileFootnoteBox.x >= 0 && mobileFootnoteBox.x + mobileFootnoteBox.width <= 390 && mobileFootnoteBox.y >= 0 && mobileFootnoteBox.y + mobileFootnoteBox.height <= 844, "nota de rodapé deve caber no viewport móvel");
  assert.equal(await editable.getAttribute("contenteditable"), "true", "a interação com a nota não deve desativar a edição");
  await reopenedMarker.press("Escape");
  assert.equal(await reopenedMarker.getAttribute("aria-expanded"), "false", "Escape fecha a nota de rodapé");
  passed("nota de rodapé mantém marcador e conteúdo após reabertura e pode ser consultada no desktop e móvel");
  await editorPage.setViewportSize({ width: 1280, height: 900 });
  await editorPage.route(`**/api/books/${createdBookId}/sections`, async (route) => {
    if (route.request().method() === "POST") await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Falha controlada ao criar capítulo." }) });
    else await route.continue();
  });
  editorPage.once("dialog", (dialog) => void dialog.accept("Capítulo que falhará"));
  await editorPage.locator(".add-chapter-button").click();
  await editorPage.getByText("Falha controlada ao criar capítulo.", { exact: true }).waitFor();
  await editorPage.unroute(`**/api/books/${createdBookId}/sections`);
  editorPage.once("dialog", (dialog) => void dialog.accept("Capítulo criado na escrita"));
  await editorPage.locator(".add-chapter-button").click();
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
  const multiTabContext = await browser.newContext();
  const firstTab = await multiTabContext.newPage();
  const secondTab = await multiTabContext.newPage();
  await Promise.all([
    firstTab.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" }),
    secondTab.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" }),
  ]);
  const firstTabEditor = firstTab.locator(".tiptap-surface [contenteditable='true']");
  const secondTabEditor = secondTab.locator(".tiptap-surface [contenteditable='true']");
  await firstTab.locator(".tiptap-surface p").first().click({ position: { x: 20, y: 8 } });
  await firstTabEditor.press("Control+A");
  await firstTabEditor.pressSequentially("TAB VERSION A");
  await firstTab.waitForFunction(async ({ bookId, sectionId, target }: { bookId: string; sectionId: string; target: string }) => {
    const response = await fetch(`/api/books/${bookId}`);
    const book = await response.json() as { sections: Array<{ id: string; content: unknown }> };
    return JSON.stringify(book.sections.find(({ id }) => id === sectionId)?.content).includes(target);
  }, { bookId: createdBookId, sectionId: sections[2].id, target: "TAB VERSION A" }, { timeout: 10_000 });
  await secondTab.locator(".tiptap-surface p").first().click({ position: { x: 20, y: 8 } });
  await secondTabEditor.press("Control+A");
  await secondTabEditor.pressSequentially("TAB VERSION B");
  await secondTab.getByRole("region", { name: "Conflito entre versões" }).waitFor({ timeout: 10_000 });
  const visibleConflict = await secondTab.getByRole("region", { name: "Conflito entre versões" }).innerText();
  assert.ok(visibleConflict.includes("TAB VERSION A") && visibleConflict.includes("TAB VERSION B"));
  assert.equal(visibleConflict.includes('{"type":"doc"'), false, "conflito deve exibir texto legível em vez de JSON");
  const conflictDraftBeforeRestore = await secondTab.evaluate((sectionId) => localStorage.getItem(`bookmaker:draft:${location.pathname.split("/")[2]}:${sectionId}`), sections[2].id);
  await secondTab.locator(".version-history > summary").click();
  await secondTab.getByRole("button", { name: "Recuperar" }).first().click();
  await secondTab.getByText("Resolva o conflito antes de recuperar uma versão.", { exact: true }).waitFor();
  const conflictDraftAfterRestore = await secondTab.evaluate((sectionId) => localStorage.getItem(`bookmaker:draft:${location.pathname.split("/")[2]}:${sectionId}`), sections[2].id);
  assert.equal(conflictDraftAfterRestore, conflictDraftBeforeRestore, "tentativa de restore em conflito deve preservar o rascunho local");
  const tabConflict = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(tabConflict.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("TAB VERSION A"));
  await secondTab.getByRole("button", { name: "Manter meu rascunho" }).click();
  await secondTab.getByText("Salvo", { exact: true }).waitFor({ timeout: 10_000 });
  const resolvedTabs = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(resolvedTabs.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("TAB VERSION B"));
  const archivedOtherSide = await jsonRequest<Array<{ id: string; kind: string; content?: unknown }>>(`/api/books/${createdBookId}/versions`);
  assert.equal(archivedOtherSide.data.some(({ content }) => content !== undefined), false, "lista não deve incluir conteúdo");
  assert.ok(archivedOtherSide.data.some(({ kind }) => kind === "CONFLICT"), "rascunho rejeitado deve ser um snapshot CONFLICT");
  const archivedText = await jsonRequest<{ content: unknown }>(`/api/books/${createdBookId}/versions/${archivedOtherSide.data[0]?.id}`);
  assert.ok(JSON.stringify(archivedText.data.content).includes("TAB VERSION A"), "texto arquivado deve ser buscável sob demanda");
  await secondTab.close();
  await firstTab.close();
  await multiTabContext.close();
  passed("two tabs resolve conflict and preserve the non-selected version in history");

  const oldDraftPage = await browser.newPage();
  await oldDraftPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  const beforeOldDraft = await jsonRequest<{ sections: Array<{ id: string; revision: number }> }>(`/api/books/${createdBookId}`);
  const oldDraftRevision = beforeOldDraft.data.sections.find(({ id }) => id === sections[2].id)?.revision;
  assert.ok(typeof oldDraftRevision === "number");
  await oldDraftPage.evaluate(({ sectionId, revision }) => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "DRAFT OLDER THAN SEVEN DAYS" }] }] };
    localStorage.setItem(`bookmaker:draft:${location.pathname.split("/")[2]}:${sectionId}`, JSON.stringify({ content, revision, savedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString() }));
  }, { sectionId: sections[2].id, revision: Math.max(0, (oldDraftRevision ?? 0) - 1) });
  await oldDraftPage.reload({ waitUntil: "networkidle" });
  await oldDraftPage.locator(".tiptap-surface").getByText("DRAFT OLDER THAN SEVEN DAYS").waitFor();
  await oldDraftPage.getByRole("region", { name: "Conflito entre versões" }).waitFor();
  const retainedOldDraft = await oldDraftPage.evaluate((sectionId) => localStorage.getItem(`bookmaker:draft:${location.pathname.split("/")[2]}:${sectionId}`), sections[2].id);
  assert.ok(retainedOldDraft?.includes("DRAFT OLDER THAN SEVEN DAYS"));
  const retainedDraftRevision = JSON.parse(retainedOldDraft!).revision;
  let recoveryTriggeredPatch = false;
  await oldDraftPage.route(`**/api/books/${createdBookId}/content`, async (route) => { if (route.request().method() === "PATCH") recoveryTriggeredPatch = true; await route.continue(); });
  await oldDraftPage.waitForTimeout(1_500);
  assert.equal(recoveryTriggeredPatch, false, "carregar um rascunho não pode disparar autosave");
  const unchangedDraft = await oldDraftPage.evaluate((sectionId) => localStorage.getItem(`bookmaker:draft:${location.pathname.split("/")[2]}:${sectionId}`), sections[2].id);
  assert.equal(JSON.parse(unchangedDraft!).revision, retainedDraftRevision, "recuperação não pode reescrever a revisão base");
  await oldDraftPage.unroute(`**/api/books/${createdBookId}/content`);
  await oldDraftPage.getByRole("button", { name: "Manter meu rascunho" }).click();
  await oldDraftPage.getByText("Salvo", { exact: true }).waitFor({ timeout: 10_000 });
  await oldDraftPage.close();
  passed("draft with an old revision is recovered as a conflict and retained until synchronization");

  const missingRevisionDraftPage = await browser.newPage();
  await missingRevisionDraftPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  await missingRevisionDraftPage.evaluate((sectionId) => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "DRAFT WITHOUT REVISION" }] }] };
    localStorage.setItem(`bookmaker:draft:${location.pathname.split("/")[2]}:${sectionId}`, JSON.stringify({ content, savedAt: new Date().toISOString() }));
  }, sections[2].id);
  await missingRevisionDraftPage.reload({ waitUntil: "networkidle" });
  await missingRevisionDraftPage.locator(".tiptap-surface").getByText("DRAFT WITHOUT REVISION").waitFor();
  await missingRevisionDraftPage.close();
  passed("draft without a revision is recovered");

  const blockedStoragePage = await browser.newPage();
  await blockedStoragePage.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("blocked", "SecurityError"); } });
  });
  await blockedStoragePage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  const blockedStorageEditor = blockedStoragePage.locator(".tiptap-surface [contenteditable='true']");
  await blockedStorageEditor.click();
  await blockedStorageEditor.press("Control+A");
  await blockedStorageEditor.pressSequentially("LOCAL STORAGE BLOCKED");
  await blockedStoragePage.getByRole("button", { name: "Salvar agora" }).click();
  await blockedStoragePage.getByText("Salvo", { exact: true }).waitFor({ timeout: 10_000 });
  const savedWithBlockedStorage = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(savedWithBlockedStorage.data.sections.find(({ id }) => id === sections[2].id)?.content).includes("LOCAL STORAGE BLOCKED"));
  await blockedStoragePage.close();
  passed("blocked localStorage does not interrupt saving to PostgreSQL");
  await editorPage.close();

  const contentUrl = `/api/books/${createdBookId}/content`;
  const versionsUrl = `/api/books/${createdBookId}/versions`;
  const firstDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Rascunho inicial do capítulo." }] }] };
  const versionBeforeSave = await jsonRequest<{ sections: Array<{ id: string; revision: number }> }>(`/api/books/${createdBookId}`);
  let baseRevision = versionBeforeSave.data.sections.find(({ id }) => id === sections[2].id)?.revision;
  assert.ok(typeof baseRevision === "number");
  const unsafeLinkUrls = ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "data:text/html,hello"];
  for (const href of unsafeLinkUrls) {
    const apiResult: { response: Response; data: unknown } = await jsonRequest<unknown>(contentUrl, "PATCH", { sectionId: sections[2].id, revision: baseRevision, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "unsafe", marks: [{ type: "link", attrs: { href } }] }] }] } });
    assert.equal(apiResult.response.status, 400, `API must reject link URL ${JSON.stringify(href)}`);
  }
  for (const src of ["http://example.test/image.png", "data:image/png;base64,AAAA"]) {
    const apiResult: { response: Response; data: unknown } = await jsonRequest<unknown>(contentUrl, "PATCH", { sectionId: sections[2].id, revision: baseRevision, content: { type: "doc", content: [{ type: "image", attrs: { src } }] } });
    assert.equal(apiResult.response.status, 400, `API must reject image URL ${JSON.stringify(src)}`);
  }
  passed("API rejects unsafe link and image URLs during persistence");
  const validLegacyDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Documento legado válido." }] }] };
  await prisma.bookSection.update({ where: { id: sections[2].id }, data: { content: toInputJsonObject(validLegacyDocument) } });
  const validLegacyBook = await jsonRequest<{ sections: Array<{ id: string; revision: number; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(validLegacyBook.data.sections.find(({ id }) => id === sections[2].id)?.content, validLegacyDocument);
  const validLegacyPage = await browser.newPage();
  await validLegacyPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  assert.ok((await validLegacyPage.locator(".tiptap-surface [contenteditable='true']").innerText()).includes("Documento legado válido."));
  await validLegacyPage.close();
  const validLegacyRevision = validLegacyBook.data.sections.find(({ id }) => id === sections[2].id)?.revision;
  const validLegacySave = await jsonRequest(contentUrl, "PATCH", { sectionId: sections[2].id, revision: validLegacyRevision, content: validLegacyDocument });
  assert.equal(validLegacySave.response.status, 200, "documento legado válido deve abrir e salvar");
  passed("documento legado válido abre e salva");

  const invalidLegacyDocument = { type: "doc", content: [{ type: "unknownLegacyNode", content: [{ type: "text", text: "Rascunho legado preservado." }] }] };
  await prisma.bookSection.update({ where: { id: sections[2].id }, data: { content: toInputJsonObject(invalidLegacyDocument), revision: { increment: 1 } } });
  const invalidLegacyBook = await jsonRequest<{ sections: Array<{ id: string; revision: number; content: unknown }> }>(`/api/books/${createdBookId}`);
  const invalidLegacySection = invalidLegacyBook.data.sections.find(({ id }) => id === sections[2].id);
  assert.ok(JSON.stringify(invalidLegacySection?.content).includes("Rascunho legado preservado."), "leitura tolerante deve manter o texto legado");
  const invalidLegacyPage = await browser.newPage();
  const localDraftKey = `bookmaker:draft:${createdBookId}:${sections[2].id}`;
  const localDraftValue = JSON.stringify({ content: invalidLegacyDocument, revision: invalidLegacySection?.revision, savedAt: new Date().toISOString() });
  await invalidLegacyPage.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: localDraftKey, value: localDraftValue });
  await invalidLegacyPage.goto(`${baseUrl}/books/${createdBookId}/write/${sections[2].id}`, { waitUntil: "networkidle" });
  const invalidLegacyEditor = invalidLegacyPage.locator(".tiptap-surface [contenteditable='true']");
  assert.ok((await invalidLegacyEditor.innerText()).includes("Rascunho legado preservado."), "editor deve abrir documento legado inválido com seu texto");
  await invalidLegacyPage.getByRole("button", { name: "Salvar agora" }).click();
  await invalidLegacyPage.getByRole("alert").filter({ hasText: "$.content[0]" }).waitFor({ timeout: 10_000 });
  assert.equal(await invalidLegacyPage.evaluate((key) => localStorage.getItem(key), localDraftKey), localDraftValue, "rascunho local inválido deve permanecer intacto após a recusa do servidor");
  await invalidLegacyPage.evaluate((key) => localStorage.removeItem(key), localDraftKey);
  await invalidLegacyPage.close();
  await prisma.bookSection.update({ where: { id: sections[2].id }, data: { content: toInputJsonObject(validLegacyDocument), revision: { increment: 1 } } });
  passed("documento legado inválido abre, erro de gravação indica caminho e preserva o rascunho local");

  const readyForLargeDocument = await jsonRequest<{ sections: Array<{ id: string; revision: number }> }>(`/api/books/${createdBookId}`);
  baseRevision = readyForLargeDocument.data.sections.find(({ id }) => id === sections[2].id)?.revision;
  assert.ok(typeof baseRevision === "number");
  const largeDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(300_000) }] }] };
  const largeSave = await jsonRequest<{ revision: number }>(contentUrl, "PATCH", { sectionId: sections[2].id, revision: baseRevision, content: largeDocument });
  assert.equal(largeSave.response.status, 200, "documento de 300 mil caracteres deve ser salvo sem falha de transporte");
  const largeReload = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(largeReload.data.sections.find(({ id }) => id === sections[2].id)?.content, largeDocument);
  passed("PATCH salva e reabre capítulo de 300 mil caracteres");
  baseRevision = largeSave.data.revision;
  const firstSave = await jsonRequest<{ revision: number }>(contentUrl, "PATCH", { sectionId: sections[2].id, revision: baseRevision, content: firstDocument });
  assert.equal(firstSave.response.status, 200);
  const staleSave = await jsonRequest(contentUrl, "PATCH", { sectionId: sections[2].id, revision: baseRevision, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto antigo" }] }] } });
  assert.equal(staleSave.response.status, 409, "revisão antiga deve gerar conflito sem sobrescrever texto confirmado");
  const persistedDraft = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(persistedDraft.data.sections.find(({ id }) => id === sections[2].id)?.content, firstDocument);
  passed("autosave HTTP persiste conteúdo JSON no PostgreSQL e a reabertura o recupera");

  const restoreCheckpoint = await jsonRequest<{ id: string }>(`${versionsUrl}/manual`, "POST", {});
  assert.equal(restoreCheckpoint.response.status, 201);

  const sameContentBefore = await jsonRequest<Array<{ id: string; revision: number }>>(versionsUrl);
  const reorderedKeys = { content: [{ content: [{ text: "Rascunho inicial do capítulo.", type: "text" }], type: "paragraph" }], type: "doc" };
  const equivalentSave = await jsonRequest<{ revision: number }>(contentUrl, "PATCH", { sectionId: sections[2].id, revision: firstSave.data.revision, content: reorderedKeys });
  assert.equal(equivalentSave.response.status, 200);
  assert.equal(equivalentSave.data.revision, firstSave.data.revision, "conteúdo JSON equivalente não deve incrementar a revisão");
  const sameContentAfter = await jsonRequest<Array<{ id: string; revision: number }>>(versionsUrl);
  assert.equal(sameContentAfter.data.length, sameContentBefore.data.length, "conteúdo idêntico com chaves reordenadas não deve criar snapshot");
  passed("conteúdo igual com chaves JSON em outra ordem não cria versão");

  const simultaneous = await Promise.all(Array.from({ length: 6 }, (_, index) => jsonRequest<{ revision?: number }>(contentUrl, "PATCH", {
    sectionId: sections[2].id, revision: equivalentSave.data.revision,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Concorrente ${index}` }] }] },
  })));
  assert.equal(simultaneous.filter(({ response }) => response.status === 200).length, 1, "uma gravação concorrente deve vencer");
  assert.equal(simultaneous.filter(({ response }) => response.status === 409).length, 5, "as demais gravações simultâneas devem virar conflito 409");
  assert.equal(simultaneous.some(({ response }) => response.status === 500 || response.status === 503), false, "colisões não devem aparecer como 500/503");
  const winnerIndex = simultaneous.findIndex(({ response }) => response.status === 200);
  const concurrentFinal = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(concurrentFinal.data.sections.find(({ id }) => id === sections[2].id)?.content, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Concorrente ${winnerIndex}` }] }] });
  passed("seis PATCH na mesma revisão produzem um sucesso e cinco conflitos sem erro de servidor");

  const secondDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Versão revisada do capítulo." }] }] };
  const secondSave = await jsonRequest(contentUrl, "PATCH", { sectionId: sections[2].id, revision: equivalentSave.data.revision + 1, content: secondDocument });
  assert.equal(secondSave.response.status, 200);
  const restoreCandidates = await jsonRequest<Array<{ id: string; revision: number }>>(versionsUrl);
  assert.ok(restoreCandidates.data.some(({ id }) => id === restoreCheckpoint.data.id));
  const sixtyKbDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "v".repeat(60_000) }] }] };
  const invalidArchive = await jsonRequest(versionsUrl + "/archive", "POST", { sectionId: sections[2].id, content: { type: "paragraph", content: [] } });
  assert.equal(invalidArchive.response.status, 400, "arquivamento deve validar o documento com BookDocumentSchema");
  const archiveOnRestoreRoute = await jsonRequest(versionsUrl, "POST", { archive: { sectionId: sections[2].id, content: firstDocument } });
  assert.equal(archiveOnRestoreRoute.response.status, 400, "POST /versions deve aceitar somente restauração");
  const parallelArchives = await Promise.all(Array.from({ length: 5 }, (_, index) => jsonRequest<{ revision: number }>(`/api/books/${createdBookId}/versions/archive`, "POST", { sectionId: sections[2].id, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `parallel ${index}` }] }] } })));
  assert.deepEqual(parallelArchives.map(({ response }) => response.status), [201, 201, 201, 201, 201]);
  assert.equal(new Set(parallelArchives.map(({ data }) => data.revision)).size, 5);
  for (let index = 0; index < 20; index++) {
    const archiveResult: { response: Response; data: { revision: number } } = await jsonRequest<{ revision: number }>(`/api/books/${createdBookId}/versions/archive`, "POST", { sectionId: sections[2].id, content: sixtyKbDocument });
    assert.equal(archiveResult.response.status, 201);
  }
  const versions = await jsonRequest<Array<{ id: string; revision: number }>>(versionsUrl);
  assert.equal(versions.response.status, 200);
  assert.ok(versions.data.length >= 2);
  assert.ok(Buffer.byteLength(JSON.stringify(versions.data), "utf8") < 10_000, "20 versões de 60 KB devem produzir lista inferior a 10 KB");
  const beforeRestore = await jsonRequest<{ sections: Array<{ id: string; revision: number }> }>(`/api/books/${createdBookId}`);
  const oldTabRevision = beforeRestore.data.sections.find(({ id }) => id === sections[2].id)?.revision;
  const recovered = await jsonRequest<{ sections: Array<{ id: string; revision: number }> }>(versionsUrl, "POST", { snapshotId: restoreCheckpoint.data.id });
  assert.equal(recovered.response.status, 200);
  const preRestoreVersions = await jsonRequest<Array<{ kind: string }>>(`${versionsUrl}?kind=PRE_RESTORE`);
  assert.ok(preRestoreVersions.data.length >= 1, "restore deve registrar o estado anterior como PRE_RESTORE");
  const afterRestoreRevision = recovered.data.sections.find(({ id }) => id === sections[2].id)?.revision;
  assert.equal(afterRestoreRevision, (oldTabRevision ?? -1) + 1, "restore deve incrementar a revisão da seção alterada");
  const oldTabSave = await jsonRequest(contentUrl, "PATCH", { sectionId: sections[2].id, revision: oldTabRevision, content: secondDocument });
  assert.equal(oldTabSave.response.status, 409, "aba aberta antes do restore deve detectar conflito de revisão");
  const afterRecovery = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(afterRecovery.data.sections.find(({ id }) => id === sections[2].id)?.content, firstDocument);
  passed("snapshot mantém versão anterior e a recuperação restaura o conteúdo persistido");

  const legacyText = "Texto legado que precisa ser preservado.";
  const legacySnapshot = await prisma.$transaction((tx) => createSnapshot(tx, createdBookId!, "MANUAL", { content: toInputJsonArray([{
    id: sections[2].id, type: "CHAPTER", title: "Snapshot legado", position: 0,
    content: { type: "doc", content: [{ type: "legacyUnknown", content: [{ type: "text", text: legacyText }] }] },
  }]) }));
  const audit = spawnSync(process.execPath, [path.join(appDirectory, "node_modules", "tsx", "dist", "cli.mjs"), path.join(appDirectory, "scripts", "audit-documents.ts"), "--test"], { cwd: appDirectory, env: process.env, encoding: "utf8", timeout: 30_000 });
  assert.equal(audit.status, 0, audit.stderr);
  assert.ok(audit.stdout.includes(legacySnapshot.id), "auditoria no banco _test deve encontrar snapshot inválido");
  assert.ok(!audit.stdout.includes(legacyText), "auditoria não deve imprimir texto do manuscrito");
  const legacyDetail = await jsonRequest<{ content: Array<{ content: unknown }> }>(`${versionsUrl}/${legacySnapshot.id}`);
  assert.equal(legacyDetail.response.status, 200, "leitura de versão antiga inválida não deve falhar");
  const restoreLegacy = await jsonRequest<{ normalizationChanges: Array<{ sectionId: string; changes: unknown[] }> }>(versionsUrl, "POST", { snapshotId: legacySnapshot.id });
  assert.equal(restoreLegacy.response.status, 200, "restauração deve normalizar snapshot antigo inválido");
  assert.ok(restoreLegacy.data.normalizationChanges.some(({ sectionId, changes }) => sectionId === sections[2].id && changes.length > 0));
  const legacyReload = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${createdBookId}`);
  assert.ok(JSON.stringify(legacyReload.data.sections.find(({ id }) => id === sections[2].id)?.content).includes(legacyText));
  passed("auditoria _test não expõe manuscrito e restauração tolerante preserva texto e registra normalizações");

  const order = [sections[2].id, sections[1].id, sections[0].id];
  const beforeCheckpoint = await jsonRequest<{ sections: Array<{ id: string; revision: number }> }>(`/api/books/${createdBookId}`);
  const deletedText = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto que precisa sobreviver à exclusão." }] }] };
  const deletedSectionRevision = beforeCheckpoint.data.sections.find(({ id }) => id === order[1])?.revision;
  const checkpointSections = await prisma.bookSection.findMany({ where: { bookId: createdBookId }, orderBy: { position: "asc" }, select: { id: true, title: true } });
  const saveDeletedText = await jsonRequest(contentUrl, "PATCH", { sectionId: order[1], revision: deletedSectionRevision, content: deletedText });
  assert.equal(saveDeletedText.response.status, 200);
  const manualCheckpoint = await jsonRequest<{ id: string; kind: string }>(`${versionsUrl}/manual`, "POST", { label: "Antes de reorganizar" });
  assert.equal(manualCheckpoint.response.status, 201);
  assert.equal(manualCheckpoint.data.kind, "MANUAL");
  const [concurrentReorder, concurrentRestore] = await Promise.all([
    jsonRequest(`/api/books/${createdBookId}/sections`, "PATCH", { order }),
    jsonRequest(versionsUrl, "POST", { snapshotId: manualCheckpoint.data.id }),
  ]);
  assert.equal(concurrentReorder.response.status, 200);
  assert.equal(concurrentRestore.response.status, 200);
  passed("reordenação concorrente com restauração serializa as escritas do mesmo livro");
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
  const rejectReorderThroughSection = await jsonRequest(`/api/books/${createdBookId}/sections/${order[0]}`, "PATCH", { position: 0 });
  assert.equal(rejectReorderThroughSection.response.status, 400);
  const rejectContentThroughSection = await jsonRequest(`/api/books/${createdBookId}/sections/${order[0]}`, "PATCH", { content: { type: "doc", content: [] } });
  assert.equal(rejectContentThroughSection.response.status, 400);
  persisted = await jsonRequest<{ sections: Array<{ id: string; title: string; position: number }> }>(`/api/books/${createdBookId}`);
  assert.equal(persisted.data.sections[0].title, "Capítulo renomeado");
  passed("renomeação de elemento editorial persiste");

  const newChapter = await jsonRequest<{ id: string }>(`/api/books/${createdBookId}/sections`, "POST", {
    type: "CHAPTER", title: "Capítulo criado depois", position: 3,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto novo preservado." }] }] },
  });
  assert.equal(newChapter.response.status, 201);
  const lockOrderRaceSection = await jsonRequest<{ id: string }>(`/api/books/${createdBookId}/sections`, "POST", {
    type: "CHAPTER", title: "Seção de teste de concorrência", position: 4,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Conteúdo temporário." }] }] },
  });
  assert.equal(lockOrderRaceSection.response.status, 201);
  const [concurrentRename, concurrentDelete] = await Promise.all([
    jsonRequest(`/api/books/${createdBookId}/sections/${lockOrderRaceSection.data.id}`, "PATCH", { title: "Renomeada concorrentemente" }),
    jsonRequest(`/api/books/${createdBookId}/sections/${lockOrderRaceSection.data.id}`, "DELETE"),
  ]);
  assert.ok([200, 404].includes(concurrentRename.response.status), `renomear antes ou depois da exclusão deve terminar sem deadlock; recebido ${concurrentRename.response.status}`);
  assert.equal(concurrentDelete.response.status, 204);
  assert.equal(await prisma.bookSection.findUnique({ where: { id: lockOrderRaceSection.data.id } }), null);
  passed("renomeação concorrente com exclusão mantém a ordem de locks do livro");

  await prisma.$executeRaw`CREATE OR REPLACE FUNCTION fail_pre_delete_snapshot() RETURNS trigger AS $$ BEGIN IF NEW."kind"::text = 'PRE_DELETE' THEN RAISE EXCEPTION 'simulated PRE_DELETE failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`;
  await prisma.$executeRaw`CREATE TRIGGER fail_pre_delete_snapshot BEFORE INSERT ON "ManuscriptSnapshot" FOR EACH ROW EXECUTE FUNCTION fail_pre_delete_snapshot()`;
  try {
    const blockedDelete = await jsonRequest(`/api/books/${createdBookId}/sections/${newChapter.data.id}`, "DELETE");
    assert.equal(blockedDelete.response.status, 500, "falha ao criar PRE_DELETE deve impedir a exclusão");
    assert.ok((await prisma.bookSection.findUnique({ where: { id: newChapter.data.id } })), "seção deve permanecer após falha do snapshot");
  } finally {
    await prisma.$executeRaw`DROP TRIGGER IF EXISTS fail_pre_delete_snapshot ON "ManuscriptSnapshot"`;
    await prisma.$executeRaw`DROP FUNCTION IF EXISTS fail_pre_delete_snapshot()`;
  }
  passed("falha simulada ao criar PRE_DELETE bloqueia a exclusão da seção");

  const removeSection = await jsonRequest(`/api/books/${createdBookId}/sections/${order[1]}`, "DELETE");
  assert.equal(removeSection.response.status, 204);
  persisted = await jsonRequest<{ sections: Array<{ id: string; title: string; position: number }> }>(`/api/books/${createdBookId}`);
  assert.deepEqual(persisted.data.sections.map(({ id }) => id), [order[0], order[2], newChapter.data.id]);
  assert.deepEqual(persisted.data.sections.map(({ position }) => position), [0, 1, 2]);
  const preDeleteVersions = await jsonRequest<Array<{ id: string; kind: string }>>(`${versionsUrl}?kind=PRE_DELETE`);
  assert.ok(preDeleteVersions.data.length > 0, "exclusão deve guardar uma versão PRE_DELETE");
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

  const restorePreDelete = await jsonRequest<{ sections: Array<{ id: string; title: string; position: number; content: unknown }> }>(versionsUrl, "POST", { snapshotId: preDeleteVersions.data[0]?.id });
  assert.equal(restorePreDelete.response.status, 200);
  const restoredDeleted = restorePreDelete.data.sections.find(({ id }) => id === order[1]);
  assert.ok(restoredDeleted, "restaurar PRE_DELETE deve recriar a seção excluída com o mesmo ID");
  assert.equal(restoredDeleted.position, 1);
  assert.deepEqual(restoredDeleted.content, deletedText);
  assert.ok(restorePreDelete.data.sections.some(({ id }) => id === newChapter.data.id), "seção criada depois do snapshot deve continuar presente");
  const restoreBeforeReorder = await jsonRequest<{ sections: Array<{ id: string; title: string; position: number }> }>(versionsUrl, "POST", { snapshotId: manualCheckpoint.data.id });
  assert.equal(restoreBeforeReorder.response.status, 200);
  assert.deepEqual(restoreBeforeReorder.data.sections.map(({ id }) => id), [...checkpointSections.map(({ id }) => id), newChapter.data.id]);
  assert.deepEqual(restoreBeforeReorder.data.sections.map(({ position }) => position), [0, 1, 2, 3]);
  assert.equal(restoreBeforeReorder.data.sections.find(({ id }) => id === sections[2].id)?.title, checkpointSections.find(({ id }) => id === sections[2].id)?.title);
  assert.ok(restoreBeforeReorder.data.sections.some(({ id }) => id === newChapter.data.id), "seção adicionada depois continua presente após restaurar livro");
  passed("restauração sobre renomeação, reordenação, exclusão e capítulo novo recupera texto e preserva o novo capítulo");

  const renameForSectionRestore = await jsonRequest(`/api/books/${createdBookId}/sections/${sections[2].id}`, "PATCH", { title: "Título somente nesta revisão" });
  assert.equal(renameForSectionRestore.response.status, 200);
  const restoreOneSection = await jsonRequest<{ sections: Array<{ id: string; title: string }> }>(versionsUrl, "POST", { snapshotId: manualCheckpoint.data.id, sectionId: sections[2].id });
  assert.equal(restoreOneSection.response.status, 200);
  assert.equal(restoreOneSection.data.sections.find(({ id }) => id === sections[2].id)?.title, checkpointSections.find(({ id }) => id === sections[2].id)?.title);
  assert.ok(restoreOneSection.data.sections.some(({ id }) => id === newChapter.data.id), "restauração parcial deve preservar as outras seções");
  passed("restauração parcial recupera uma seção e mantém as demais");

  const missingVersion = await jsonRequest(`${versionsUrl}`, "POST", { snapshotId: "snapshot-que-nao-existe" });
  assert.equal(missingVersion.response.status, 404);
  await prisma.$executeRaw`CREATE OR REPLACE FUNCTION fail_pre_restore_snapshot() RETURNS trigger AS $$ BEGIN IF NEW."kind"::text = 'PRE_RESTORE' THEN RAISE EXCEPTION 'simulated PRE_RESTORE failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`;
  await prisma.$executeRaw`CREATE TRIGGER fail_pre_restore_snapshot BEFORE INSERT ON "ManuscriptSnapshot" FOR EACH ROW EXECUTE FUNCTION fail_pre_restore_snapshot()`;
  try {
    const failedRestore = await jsonRequest(versionsUrl, "POST", { snapshotId: manualCheckpoint.data.id });
    assert.equal(failedRestore.response.status, 500, "erro real ao preservar o estado anterior não deve virar 404");
  } finally {
    await prisma.$executeRaw`DROP TRIGGER IF EXISTS fail_pre_restore_snapshot ON "ManuscriptSnapshot"`;
    await prisma.$executeRaw`DROP FUNCTION IF EXISTS fail_pre_restore_snapshot()`;
  }
  passed("versão ausente retorna 404 e erro inesperado na restauração retorna 500");

  const snapshotTestBookId = createdBookId;
  if (!snapshotTestBookId) throw new Error("Test book was not created.");
  const orderedSectionsBeforeConcurrency = await prisma.bookSection.findMany({
    where: { bookId: snapshotTestBookId },
    orderBy: { position: "asc" },
    select: { id: true, type: true, title: true, position: true, content: true },
  });
  const expectedSnapshotContent = orderedSectionsBeforeConcurrency.map(({ id, type, title, position, content }) => ({
    id, type, title, position, content,
  }));
  const initialSnapshotRevision = (await prisma.manuscriptSnapshot.aggregate({
    where: { bookId: snapshotTestBookId },
    _max: { revision: true },
  }))._max.revision ?? 0;
  const simultaneousPair = await Promise.all([
    createTestManualSnapshot(snapshotTestBookId),
    createTestManualSnapshot(snapshotTestBookId),
  ]);
  assert.deepEqual(simultaneousPair.map(({ revision }) => revision).sort((a, b) => a - b), [
    initialSnapshotRevision + 1,
    initialSnapshotRevision + 2,
  ]);
  for (const snapshot of simultaneousPair) {
    assert.equal(snapshot.kind, "MANUAL");
    assert.deepEqual(snapshot.content, expectedSnapshotContent);
  }

  const afterPairRevision = initialSnapshotRevision + simultaneousPair.length;
  const simultaneousBatch = await Promise.all(Array.from({ length: 8 }, () => createTestManualSnapshot(snapshotTestBookId)));
  assert.deepEqual(simultaneousBatch.map(({ revision }) => revision).sort((a, b) => a - b),
    Array.from({ length: 8 }, (_, index) => afterPairRevision + index + 1));
  for (const snapshot of simultaneousBatch) {
    assert.equal(snapshot.kind, "MANUAL");
    assert.deepEqual(snapshot.content, expectedSnapshotContent);
  }
  passed("duas e oito criações simultâneas no mesmo livro preservam conteúdo e revisões únicas");

  const snapshotOwner = await prisma.book.findUnique({ where: { id: snapshotTestBookId }, select: { ownerId: true } });
  assert.ok(snapshotOwner);
  const otherSnapshotBook = await prisma.book.create({
    data: { ownerId: snapshotOwner.ownerId, title: `Livro de concorrência ${Date.now()}`, author: "Bookmaker Flow Test" },
  });
  concurrentBookId = otherSnapshotBook.id;

  let releaseBookLock!: () => void;
  let signalBookLock!: () => void;
  const waitForRelease = new Promise<void>((resolve) => { releaseBookLock = resolve; });
  const bookLockAcquired = new Promise<void>((resolve) => { signalBookLock = resolve; });
  const lockHolder = prisma.$transaction(async (tx) => {
    const snapshot = await createSnapshot(tx, snapshotTestBookId, "MANUAL");
    signalBookLock();
    await waitForRelease;
    return snapshot;
  }, { isolationLevel: "ReadCommitted" });
  await bookLockAcquired;
  const sameBookWaiter = createTestManualSnapshot(snapshotTestBookId);
  let otherBookSnapshot: Awaited<ReturnType<typeof createTestManualSnapshot>> | undefined;
  let otherBookError: unknown;
  let lockWaitTimeout: ReturnType<typeof setTimeout> | undefined;
  try {
    otherBookSnapshot = await Promise.race([
      createTestManualSnapshot(concurrentBookId),
      new Promise<never>((_, reject) => {
        lockWaitTimeout = setTimeout(() => reject(new Error("Um livro não deve aguardar o lock de snapshots de outro livro.")), 5_000);
      }),
    ]);
  } catch (error) {
    otherBookError = error;
  } finally {
    if (lockWaitTimeout) clearTimeout(lockWaitTimeout);
    releaseBookLock();
  }
  const [heldSnapshot, waitingSnapshot] = await Promise.all([lockHolder, sameBookWaiter]);
  if (otherBookError) throw otherBookError;
  assert.equal(otherBookSnapshot?.bookId, concurrentBookId);
  assert.equal(heldSnapshot.revision + 1, waitingSnapshot.revision);
  assert.equal(otherBookSnapshot?.revision, 1);
  passed("lock de snapshot serializa por livro sem bloquear livros diferentes");

  const baselineBook = await jsonRequest<{ sections: Array<{ id: string; type: string; title: string; position: number; content: unknown }> }>(`/api/books/${snapshotTestBookId}`);
  assert.equal(baselineBook.response.status, 200);
  const checkpointBeforeSnapshotConcurrency = await jsonRequest<{ id: string; revision: number; kind: string }>(`${versionsUrl}/manual`, "POST", { label: "Antes da concorrência de snapshots" });
  assert.equal(checkpointBeforeSnapshotConcurrency.response.status, 201);
  const revisionBeforeAutosaveRace = (await prisma.manuscriptSnapshot.aggregate({
    where: { bookId: snapshotTestBookId },
    _max: { revision: true },
  }))._max.revision ?? 0;
  const autoSections = await prisma.bookSection.findMany({
    where: { bookId: snapshotTestBookId, id: { in: [sections[1].id, sections[2].id] } },
    select: { id: true, revision: true },
  });
  assert.equal(autoSections.length, 2);
  await prisma.manuscriptSnapshot.updateMany({
    where: { bookId: snapshotTestBookId, kind: "AUTO" },
    data: { createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  });
  const autosBeforeRace = await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } });
  const [manualDuringAutosave, firstSectionSave, secondSectionSave] = await Promise.all([
    jsonRequest<{ id: string; revision: number; kind: string }>(`${versionsUrl}/manual`, "POST", { label: "Manual concorrente com autosave" }),
    jsonRequest<{ revision: number }>(contentUrl, "PATCH", {
      sectionId: autoSections[0]!.id,
      revision: autoSections[0]!.revision,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "AUTOSAVE-CONCORRENTE-A" }] }] },
    }),
    jsonRequest<{ revision: number }>(contentUrl, "PATCH", {
      sectionId: autoSections[1]!.id,
      revision: autoSections[1]!.revision,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "AUTOSAVE-CONCORRENTE-B" }] }] },
    }),
  ]);
  assert.equal(manualDuringAutosave.response.status, 201);
  assert.equal(manualDuringAutosave.data.kind, "MANUAL");
  assert.equal(firstSectionSave.response.status, 200);
  assert.equal(secondSectionSave.response.status, 200);
  assert.equal(await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } }), autosBeforeRace + 1);
  const raceSnapshots = await prisma.manuscriptSnapshot.findMany({
    where: { bookId: snapshotTestBookId, revision: { gt: revisionBeforeAutosaveRace } },
    orderBy: { revision: "asc" },
    select: { revision: true, kind: true, label: true },
  });
  assert.deepEqual(raceSnapshots.map(({ revision }) => revision), [revisionBeforeAutosaveRace + 1, revisionBeforeAutosaveRace + 2]);
  assert.equal(raceSnapshots.filter(({ kind }) => kind === "AUTO").length, 1);
  assert.ok(raceSnapshots.some(({ kind, label }) => kind === "MANUAL" && label === "Manual concorrente com autosave"));
  const concurrentContent = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${snapshotTestBookId}`);
  assert.ok(JSON.stringify(concurrentContent.data.sections.find(({ id }) => id === autoSections[0]!.id)?.content).includes("AUTOSAVE-CONCORRENTE-A"));
  assert.ok(JSON.stringify(concurrentContent.data.sections.find(({ id }) => id === autoSections[1]!.id)?.content).includes("AUTOSAVE-CONCORRENTE-B"));
  passed("autosaves em seções distintas e ponto manual concorrente criam um AUTO sem perder conteúdo");

  const restoredAfterConcurrency = await jsonRequest<{ sections: Array<{ id: string; type: string; title: string; position: number; content: unknown }> }>(
    versionsUrl,
    "POST",
    { snapshotId: checkpointBeforeSnapshotConcurrency.data.id },
  );
  assert.equal(restoredAfterConcurrency.response.status, 200);
  assert.deepEqual(
    restoredAfterConcurrency.data.sections.map(({ id, type, title, position, content }) => ({ id, type, title, position, content })),
    baselineBook.data.sections.map(({ id, type, title, position, content }) => ({ id, type, title, position, content })),
  );
  assert.ok(await prisma.manuscriptSnapshot.findFirst({ where: { bookId: snapshotTestBookId, kind: "PRE_RESTORE" } }));
  const orderedSnapshotRevisions = (await prisma.manuscriptSnapshot.findMany({
    where: { bookId: snapshotTestBookId },
    orderBy: { revision: "asc" },
    select: { revision: true },
  })).map(({ revision }) => revision);
  assert.equal(new Set(orderedSnapshotRevisions).size, orderedSnapshotRevisions.length);
  assert.ok(orderedSnapshotRevisions.every((revision, index) => index === 0 || revision > orderedSnapshotRevisions[index - 1]!));
  passed("restauração após concorrência recupera conteúdo e ordem; PRE_RESTORE também é único");

  const parallelSections: Array<{ id: string }> = [];
  for (let index = 0; index < 10; index++) {
    const added: { response: Response; data: { id: string } } = await jsonRequest<{ id: string }>(`/api/books/${createdBookId}/sections`, "POST", {
      type: "CHAPTER", title: `Concorrência ${index}`, position: index, content: { type: "doc", content: [{ type: "paragraph" }] },
    });
    assert.equal(added.response.status, 201);
    parallelSections.push(added.data);
  }
  await prisma.manuscriptSnapshot.updateMany({
    where: { bookId: snapshotTestBookId, kind: "AUTO" },
    data: { createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  });
  const autosBeforeParallelSaves = await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } });
  const parallelSectionSaves = await Promise.all(parallelSections.map(({ id }, index) => jsonRequest<{ revision: number }>(contentUrl, "PATCH", {
    sectionId: id, revision: 0, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Seção paralela ${index}` }] }] },
  })));
  assert.ok(parallelSectionSaves.every(({ response }) => response.status === 200), "dez seções diferentes devem salvar em paralelo");
  assert.equal(await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } }), autosBeforeParallelSaves + 1);
  const parallelSavedBook = await jsonRequest<{ sections: Array<{ id: string; content: unknown }> }>(`/api/books/${snapshotTestBookId}`);
  for (const [index, section] of parallelSections.entries()) {
    assert.ok(JSON.stringify(parallelSavedBook.data.sections.find(({ id }) => id === section.id)?.content).includes(`Seção paralela ${index}`));
  }
  const parallelVersionList = await jsonRequest<Array<{ revision: number }>>(`${versionsUrl}?page=1&pageSize=100`);
  assert.equal(new Set(parallelVersionList.data.map(({ revision }) => revision)).size, parallelVersionList.data.length, "revisões de snapshot devem ser únicas");
  passed("dez autosaves simultâneos em seções diferentes criam um AUTO e preservam todo o conteúdo");

  const autoBefore = await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } });
  const latestAuto = await prisma.manuscriptSnapshot.findFirst({ where: { bookId: snapshotTestBookId, kind: "AUTO" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const sessionStart = new Date((latestAuto?.createdAt.getTime() ?? Date.now()) + 10 * 60 * 1000);
  for (let index = 0; index < 20; index++) {
    const now = new Date(sessionStart.getTime() + index * 20_000);
    await prisma.$transaction((tx) => createAutoSnapshotIfDue(tx, snapshotTestBookId, now), { isolationLevel: "ReadCommitted" });
  }
  const autoDuringSession = await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } });
  assert.equal(autoDuringSession, autoBefore + 1, "vinte salvamentos em menos de dez minutos devem criar só um AUTO");
  await prisma.$transaction((tx) => createAutoSnapshotIfDue(tx, snapshotTestBookId, new Date(sessionStart.getTime() + 10 * 60 * 1000)), { isolationLevel: "ReadCommitted" });
  const autoAfterInterval = await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } });
  assert.equal(autoAfterInterval, autoBefore + 2, "após dez minutos deve ser criado outro AUTO");
  passed("AUTO respeita vinte salvamentos por sessão e cria novo snapshot após dez minutos simulados");

  const protectedKinds = ["MANUAL", "PRE_DELETE", "PRE_RESTORE", "CONFLICT"] as const;
  const protectedBefore = new Map<(typeof protectedKinds)[number], number>();
  for (const kind of protectedKinds) protectedBefore.set(kind, await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind } }));
  for (let index = 0; index < 60; index++) {
    const now = new Date(sessionStart.getTime() + 24 * 60 * 60 * 1000 + index * 10 * 60 * 1000);
    await prisma.$transaction((tx) => createSnapshot(tx, snapshotTestBookId, "AUTO", { now }), { isolationLevel: "ReadCommitted" });
  }
  assert.equal(await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind: "AUTO" } }), 50);
  for (const kind of protectedKinds) {
    assert.ok((protectedBefore.get(kind) ?? 0) > 0, `o teste precisa ter uma versão ${kind}`);
    assert.equal(await prisma.manuscriptSnapshot.count({ where: { bookId: snapshotTestBookId, kind } }), protectedBefore.get(kind));
  }
  const firstVersionPage = await jsonRequest<Array<{ id: string; content?: unknown }>>(`${versionsUrl}?page=1&pageSize=50`);
  const secondVersionPage = await jsonRequest<Array<{ id: string; content?: unknown }>>(`${versionsUrl}?page=2&pageSize=50`);
  assert.equal(firstVersionPage.data.length, 50);
  assert.ok(secondVersionPage.data.length > 0, "histórico deve permitir abrir páginas seguintes");
  assert.equal(firstVersionPage.data.some(({ content }) => content !== undefined), false);
  assert.equal(secondVersionPage.data.some(({ content }) => content !== undefined), false);
  assert.equal(new Set([...firstVersionPage.data, ...secondVersionPage.data].map(({ id }) => id)).size, firstVersionPage.data.length + secondVersionPage.data.length);
  passed("retenção deixa 50 AUTO e não remove MANUAL, PRE_DELETE, PRE_RESTORE ou CONFLICT");

  const legacySections = await prisma.bookSection.findMany({ where: { bookId: snapshotTestBookId }, orderBy: { position: "asc" } });
  const latestRevision = await prisma.manuscriptSnapshot.aggregate({ where: { bookId: snapshotTestBookId }, _max: { revision: true } });
  const legacySnapshotRecord = await prisma.manuscriptSnapshot.create({ data: {
    bookId: snapshotTestBookId,
    revision: (latestRevision._max.revision ?? 0) + 1,
    content: legacySections.map(({ id, type, title, position, content }) => ({ id, type, title, position, content: toInputJsonObject(content) })),
  } });
  assert.equal(legacySnapshotRecord.kind, "AUTO", "registro legado sem kind deve receber o padrão AUTO");
  const visibleLegacy = await jsonRequest<Array<{ id: string; kind: string }>>(`${versionsUrl}?kind=AUTO&page=1&pageSize=100`);
  assert.ok(visibleLegacy.data.some(({ id }) => id === legacySnapshotRecord.id), "snapshot legado deve continuar listado");
  const restoredLegacy = await jsonRequest<{ sections: Array<{ id: string }> }>(versionsUrl, "POST", { snapshotId: legacySnapshotRecord.id });
  assert.equal(restoredLegacy.response.status, 200, "snapshot legado deve continuar restaurável");
  passed("snapshot legado sem kind continua listado e restaurável");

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
  if (concurrentBookId) await prisma.book.delete({ where: { id: concurrentBookId } }).catch(() => undefined);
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
