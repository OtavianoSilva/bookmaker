import assert from "node:assert/strict";
import { exportContentDisposition, exportFilename } from "../src/server/exports/export-filename";

assert.equal(exportFilename("O Meu Livro: Ação & Memórias"), "O-Meu-Livro-Acao-Memorias.pdf");
assert.equal(exportFilename("../../CON\r\nInjected"), "CON-Injected.pdf");
assert.equal(exportFilename("CON"), "livro.pdf");
assert.equal(exportFilename("  /\\  "), "livro.pdf");
assert.equal(exportContentDisposition("Título seguro"), "attachment; filename=\"Titulo-seguro.pdf\"; filename*=UTF-8''Titulo-seguro.pdf");
process.stdout.write("✓ nomes de download removem caminhos, controles e nomes reservados\n");
