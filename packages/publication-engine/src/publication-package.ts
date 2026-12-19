import { copyFile, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ResolvedDesignSchema, compileBookToHtml, generatePublicationCss, listPublicationFontAssets } from "./index";

export type PublicationPackageInput = {
  book: unknown;
  design: unknown;
  outputRoot: string;
  fontSourceDirectory: string;
  signal?: AbortSignal;
  maxPackageBytes?: number;
};

export type PublicationPackage = {
  directory: string;
  htmlPath: string;
  cssPath: string;
};

export async function createPublicationPackage(input: PublicationPackageInput): Promise<PublicationPackage> {
  throwIfAborted(input.signal);
  if (!path.isAbsolute(input.outputRoot) || !path.isAbsolute(input.fontSourceDirectory)) {
    throw new Error("Os diretórios do pacote de publicação precisam ser absolutos e controlados pelo servidor.");
  }
  const css = generatePublicationCss(input.design);
  if (!css.success) throw new Error(css.error);
  const design = ResolvedDesignSchema.parse(input.design);
  const sceneBreakSymbol = design.bookOverrides?.elements?.sceneBreak?.symbol ?? design.manifest.elements?.sceneBreak.symbol ?? "asterisks-3";
  const html = compileBookToHtml(input.book, sceneBreakSymbol);
  throwIfAborted(input.signal);
  const fontAssets = listPublicationFontAssets(input.design);
  if (input.maxPackageBytes !== undefined) {
    const bookBytes = Buffer.byteLength(JSON.stringify(input.book) ?? "", "utf8");
    if (bookBytes > input.maxPackageBytes) throw packageTooLarge();
    let estimatedBytes = Buffer.byteLength(html, "utf8") + Buffer.byteLength(css.css, "utf8");
    for (const fontAsset of fontAssets) {
      const sourcePath = path.resolve(input.fontSourceDirectory, fontAsset);
      if (!isInside(input.fontSourceDirectory, sourcePath)) throw new Error("O pacote de publicação contém um caminho de fonte inválido.");
      estimatedBytes += (await stat(sourcePath)).size;
      if (estimatedBytes > input.maxPackageBytes) throw packageTooLarge();
    }
    if (estimatedBytes > input.maxPackageBytes) throw packageTooLarge();
  }
  await mkdir(input.outputRoot, { recursive: true });
  const directory = await mkdtemp(path.join(path.resolve(input.outputRoot), "bookmaker-publication-"));
  try {
    const fontsDirectory = path.join(directory, "fonts");
    await mkdir(fontsDirectory, { recursive: true });
    for (const fontAsset of fontAssets) {
      throwIfAborted(input.signal);
      const sourcePath = path.resolve(input.fontSourceDirectory, fontAsset);
      const destinationPath = path.resolve(fontsDirectory, fontAsset);
      if (!isInside(input.fontSourceDirectory, sourcePath) || !isInside(fontsDirectory, destinationPath)) {
        throw new Error("O pacote de publicação contém um caminho de fonte inválido.");
      }
      await mkdir(path.dirname(destinationPath), { recursive: true });
      await copyFile(sourcePath, destinationPath);
    }
    throwIfAborted(input.signal);
    const htmlPath = path.join(directory, "index.html");
    const cssPath = path.join(directory, "publication.css");
    const linkedHtml = html.replace("</head>", '<link rel="stylesheet" href="./publication.css"></head>');
    await Promise.all([
      writeFile(htmlPath, linkedHtml, "utf8"),
      writeFile(cssPath, css.css, "utf8"),
    ]);
    throwIfAborted(input.signal);
    return { directory, htmlPath, cssPath };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("A geração do pacote foi cancelada.");
}

function packageTooLarge(): Error {
  return Object.assign(new Error("O pacote de publicação excede o limite configurado."), { code: "PACKAGE_TOO_LARGE" });
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}
