import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { compileBookToHtml, generatePublicationCss, listPublicationFontAssets } from "./index";

export type PublicationPackageInput = {
  book: unknown;
  design: unknown;
  outputRoot: string;
  fontSourceDirectory: string;
};

export type PublicationPackage = {
  directory: string;
  htmlPath: string;
  cssPath: string;
};

export async function createPublicationPackage(input: PublicationPackageInput): Promise<PublicationPackage> {
  if (!path.isAbsolute(input.outputRoot) || !path.isAbsolute(input.fontSourceDirectory)) {
    throw new Error("Os diretórios do pacote de publicação precisam ser absolutos e controlados pelo servidor.");
  }
  const css = generatePublicationCss(input.design);
  if (!css.success) throw new Error(css.error);
  const html = compileBookToHtml(input.book);
  const fontAssets = listPublicationFontAssets(input.design);
  await mkdir(input.outputRoot, { recursive: true });
  const directory = await mkdtemp(path.join(path.resolve(input.outputRoot), "bookmaker-publication-"));
  try {
    const fontsDirectory = path.join(directory, "fonts");
    await mkdir(fontsDirectory, { recursive: true });
    await Promise.all(fontAssets.map(async (fontAsset) => {
      const sourcePath = path.resolve(input.fontSourceDirectory, fontAsset);
      const destinationPath = path.resolve(fontsDirectory, fontAsset);
      if (!isInside(input.fontSourceDirectory, sourcePath) || !isInside(fontsDirectory, destinationPath)) {
        throw new Error("O pacote de publicação contém um caminho de fonte inválido.");
      }
      await mkdir(path.dirname(destinationPath), { recursive: true });
      await copyFile(sourcePath, destinationPath);
    }));
    const htmlPath = path.join(directory, "index.html");
    const cssPath = path.join(directory, "publication.css");
    const linkedHtml = html.replace("</head>", '<link rel="stylesheet" href="./publication.css"></head>');
    await Promise.all([
      writeFile(htmlPath, linkedHtml, "utf8"),
      writeFile(cssPath, css.css, "utf8"),
    ]);
    return { directory, htmlPath, cssPath };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}
