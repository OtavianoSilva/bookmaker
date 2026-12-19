import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOOK_TEMPLATE_IDS, TemplateManifestSchema, parseTemplateManifest } from "@bookmaker/book-schema";
import { applyBookDesignOverrides, BookDesignOverridesSchema, compileBookToHtml, generatePublicationCss, listPublicationFontAssets, resolveDesign } from "../src/index";
import { resolveFidelityEnvironment } from "./fidelity-harness";

const engineDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templatesDirectory = path.resolve(engineDirectory, "../../templates");
const env = await resolveFidelityEnvironment();
const browser = await env.chromium.launch({ headless: true, executablePath: env.browserPath });
const b1 = { indentEm: 2, paragraphSpacingEm: 1.25, widows: 3, orphans: 3, color: "#123456" };
const headingValues = {
  h1: { family: "Montserrat", sizePt: 18, weight: 400, case: "uppercase", trackingEm: 0.12, alignment: "center", spaceBeforeEm: 1.2, spaceAfterEm: 0.6, color: "#123456" },
  h2: { family: "Lora", sizePt: 20, weight: 600, case: "none", trackingEm: -0.05, alignment: "right", spaceBeforeEm: 0.4, spaceAfterEm: 1.1, color: "#654321" },
  h3: { family: "Cormorant Garamond", sizePt: 14, weight: 700, case: "uppercase", trackingEm: 0.08, alignment: "left", spaceBeforeEm: 0.8, spaceAfterEm: 1.3, color: "#abcdef" },
};
const book = {
  title: "Computed headings", author: "Teste", language: "pt-BR",
  sections: [{ id: "chapter", type: "CHAPTER", title: "Título do capítulo", position: 0, content: { type: "doc", content: [
    { type: "paragraph", content: [{ type: "text", text: "Abertura do capítulo com capitular." }] },
    { type: "paragraph", content: [{ type: "text", text: "Parágrafo comum de regressão." }] },
    { type: "paragraph", content: [{ type: "text", text: "— Diálogo de regressão." }] },
    { type: "sceneBreak" },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Citação de regressão." }] }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Lista de regressão." }] }] }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Subtítulo dois" }] },
    { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Subtítulo três" }] },
    { type: "paragraph", content: [{ type: "text", text: "Texto com nota " }, { type: "footnote", attrs: { text: "Nota de regressão." } }] },
  ] } }],
};

type HeadingStyle = { family: string; sizePt: number; weight: string; casing: string; trackingEm: number; alignment: string; before: number; after: number; color: string };
type RegressionStyles = Record<string, unknown>;
const baselines = new Map<string, { headings: HeadingStyle[]; regressions: RegressionStyles }>();
const unsupportedManifests: string[] = [];
const rgbColor = (hex: string) => {
  const value = hex.slice(1);
  return `rgb(${Number.parseInt(value.slice(0, 2), 16)}, ${Number.parseInt(value.slice(2, 4), 16)}, ${Number.parseInt(value.slice(4, 6), 16)})`;
};

try {
  for (const templateId of BOOK_TEMPLATE_IDS) {
    const directory = path.join(templatesDirectory, templateId);
    const [manifestText, themeCss] = await Promise.all([
      readFile(path.join(directory, "template.json"), "utf8"), readFile(path.join(directory, "theme.css"), "utf8"),
    ]);
    const rawManifest = JSON.parse(manifestText) as Record<string, unknown>;
    const manifest = parseTemplateManifest(rawManifest);
    const baseDesign = applyBookDesignOverrides(resolveDesign({ manifest, themeCss, formatId: "A5" }), { typography: b1 });
    const baseCss = generatePublicationCss(baseDesign);
    assert.equal(baseCss.success, true);
    if (!baseCss.success) throw new Error(baseCss.error);
    const basePage = await browser.newPage();
    await basePage.setContent(compileBookToHtml(book));
    await basePage.addStyleTag({ content: `${themeCss}\n${baseCss.css}` });
    const baseline = await basePage.evaluate(() => {
      const h1 = getComputedStyle(document.querySelector(".book-publication h1")!);
      const h2 = getComputedStyle(document.querySelector(".book-publication h2")!);
      const h3 = getComputedStyle(document.querySelector(".book-publication h3")!);
      const root = document.querySelector(".book-publication")!;
      const common = getComputedStyle(root.querySelector("p:not(.chapter-opening-paragraph):not(.dialogue):not(.scene-break)")!);
      const opening = getComputedStyle(root.querySelector("p.chapter-opening-paragraph")!);
      const dialogue = getComputedStyle(root.querySelector("p.dialogue")!);
      const scene = getComputedStyle(root.querySelector("p.scene-break")!);
      const quote = getComputedStyle(root.querySelector("blockquote")!);
      const list = getComputedStyle(root.querySelector("li")!);
      const footnote = getComputedStyle(root.querySelector(".footnote")!);
      const openingLetter = getComputedStyle(root.querySelector("p.chapter-opening-paragraph")!, "::first-letter");
      return {
        headings: [h1, h2, h3].map((style) => ({
          family: style.fontFamily, sizePt: parseFloat(style.fontSize) * 0.75,
          weight: style.fontWeight, casing: style.textTransform,
          trackingEm: style.letterSpacing === "normal" ? 0 : parseFloat(style.letterSpacing) / parseFloat(style.fontSize), alignment: style.textAlign,
          before: parseFloat(style.marginTop) / parseFloat(style.fontSize), after: parseFloat(style.marginBottom) / parseFloat(style.fontSize), color: style.color,
        })),
        regressions: {
          common: { indent: parseFloat(common.textIndent) / parseFloat(common.fontSize), spacing: parseFloat(common.marginBottom) / parseFloat(common.fontSize), widows: common.widows, orphans: common.orphans, color: common.color },
          opening: { indent: parseFloat(opening.textIndent) / parseFloat(opening.fontSize), color: opening.color },
          dialogue: { indent: parseFloat(dialogue.textIndent) / parseFloat(dialogue.fontSize), color: dialogue.color },
          scene: { indent: parseFloat(scene.textIndent) / parseFloat(scene.fontSize), margin: parseFloat(scene.marginTop) / parseFloat(scene.fontSize), align: scene.textAlign, color: scene.color },
          quote: { color: quote.color }, list: { color: list.color }, footnote: { color: footnote.color },
          dropcap: { float: openingLetter.float, ratio: parseFloat(openingLetter.fontSize) / parseFloat(opening.fontSize) },
        },
      };
    });
    process.stdout.write(`${templateId} baseline ${JSON.stringify(baseline)}\n`);
    baselines.set(templateId, baseline as { headings: HeadingStyle[]; regressions: RegressionStyles });
    if (manifest.headings) {
      const levels = ["h1", "h2", "h3"] as const;
      for (const [index, level] of levels.entries()) {
        const declared = manifest.headings[level];
        const actual = (baseline as { headings: HeadingStyle[] }).headings[index]!;
        assert.ok(Math.abs(actual.sizePt - declared.sizePt) < 0.02, `${templateId} ${level}: tamanho do inventário`);
        assert.equal(actual.weight, String(declared.weight), `${templateId} ${level}: peso do inventário`);
        assert.equal(actual.casing, declared.case === "none" ? "none" : "uppercase", `${templateId} ${level}: caixa do inventário`);
        assert.ok(Math.abs(actual.trackingEm - declared.trackingEm) < 0.01, `${templateId} ${level}: tracking do inventário`);
        assert.equal(actual.alignment, declared.alignment === "inherit" ? manifest.typography.alignment : declared.alignment, `${templateId} ${level}: alinhamento do inventário`);
        assert.ok(Math.abs(actual.before - declared.spaceBeforeEm) < 0.01, `${templateId} ${level}: espaço antes do inventário`);
        assert.ok(Math.abs(actual.after - declared.spaceAfterEm) < 0.01, `${templateId} ${level}: espaço depois do inventário`);
        assert.equal(actual.color, declared.color === "inherit" ? rgbColor(manifest.typography.color ?? "#000000") : rgbColor(declared.color), `${templateId} ${level}: cor do inventário`);
        if (declared.family === "inherit") assert.match(actual.family, new RegExp(manifest.typography.family.split(",")[0]!.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      }
    }
    await basePage.close();

    const candidateManifest = TemplateManifestSchema.safeParse({ ...rawManifest, headings: {
      h1: { family: "inherit", sizePt: 22, weight: 400, case: "none", trackingEm: 0, alignment: "inherit", spaceBeforeEm: 2.2, spaceAfterEm: 1.8, color: "#29231d" },
      h2: { family: "inherit", sizePt: 16.5, weight: 700, case: "none", trackingEm: 0, alignment: "inherit", spaceBeforeEm: 1.8, spaceAfterEm: 1, color: "#29231d" },
      h3: { family: "inherit", sizePt: 12.87, weight: 700, case: "none", trackingEm: 0, alignment: "inherit", spaceBeforeEm: 1, spaceAfterEm: 1, color: "#29231d" },
    } });
    if (!candidateManifest.success) unsupportedManifests.push(`${templateId}: ${candidateManifest.error.issues.map(({ path }) => path.join(".")).join(", ")}`);
  }

  assert.deepEqual(unsupportedManifests, [], `manifestos devem aceitar o schema opcional headings: ${unsupportedManifests.join(" | ")}`);

  for (const templateId of BOOK_TEMPLATE_IDS) {
    const directory = path.join(templatesDirectory, templateId);
    const [manifestText, themeCss] = await Promise.all([
      readFile(path.join(directory, "template.json"), "utf8"), readFile(path.join(directory, "theme.css"), "utf8"),
    ]);
    const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
    assert.ok(manifest.headings, `${templateId}: manifesto inclui defaults h1-h3`);
    const inherited = resolveDesign({ manifest, themeCss, formatId: "A5" });
    const headingDesign = applyBookDesignOverrides(inherited, { typography: b1, headings: headingValues });
    const headingCss = generatePublicationCss(headingDesign);
    assert.equal(headingCss.success, true);
    if (!headingCss.success) throw new Error(headingCss.error);
    const headingFontAssets = listPublicationFontAssets(headingDesign);
    assert.equal(headingFontAssets.length, 24, `${templateId}: pacote deve incluir família corporal e as três famílias dos títulos`);
    assert.ok(headingFontAssets.some((asset) => asset.startsWith("lora/")));
    assert.ok(headingFontAssets.some((asset) => asset.startsWith("montserrat/")));
    assert.ok(headingFontAssets.some((asset) => asset.startsWith("cormorant-garamond/")));
    const page = await browser.newPage();
    await page.setContent(compileBookToHtml(book));
    await page.addStyleTag({ content: `${themeCss}\n${headingCss.css}` });
    const computed = await page.evaluate(() => {
      const h1 = getComputedStyle(document.querySelector(".book-publication h1")!);
      const h2 = getComputedStyle(document.querySelector(".book-publication h2")!);
      const h3 = getComputedStyle(document.querySelector(".book-publication h3")!);
      return [h1, h2, h3].map((style) => ({
        family: style.fontFamily, sizePt: parseFloat(style.fontSize) * 0.75,
        weight: style.fontWeight, casing: style.textTransform,
        trackingEm: style.letterSpacing === "normal" ? 0 : parseFloat(style.letterSpacing) / parseFloat(style.fontSize), alignment: style.textAlign,
        before: parseFloat(style.marginTop) / parseFloat(style.fontSize), after: parseFloat(style.marginBottom) / parseFloat(style.fontSize), color: style.color,
      }));
    });
    console.log(`${templateId} headings overrides ${JSON.stringify(computed)}`);
    for (const level of ["h1", "h2", "h3"] as const) {
      const expected = headingValues[level];
      const actual = computed[Number(level[1]) - 1]!;
      assert.match(actual.family, new RegExp(expected.family));
      assert.ok(Math.abs(actual.sizePt - expected.sizePt) < 0.02, `${templateId} ${level}: size`);
      assert.equal(actual.weight, String(expected.weight), `${templateId} ${level}: weight`);
      assert.equal(actual.casing, expected.case === "none" ? "none" : "uppercase", `${templateId} ${level}: case`);
      assert.ok(Math.abs(actual.trackingEm - expected.trackingEm) < 0.01, `${templateId} ${level}: tracking`);
      assert.equal(actual.alignment, expected.alignment, `${templateId} ${level}: alignment`);
      assert.ok(Math.abs(actual.before - expected.spaceBeforeEm) < 0.01, `${templateId} ${level}: before`);
      assert.ok(Math.abs(actual.after - expected.spaceAfterEm) < 0.01, `${templateId} ${level}: after`);
      assert.equal(actual.color, expected.color === "#123456" ? "rgb(18, 52, 86)" : expected.color === "#654321" ? "rgb(101, 67, 33)" : "rgb(171, 205, 239)", `${templateId} ${level}: color`);
    }
    await page.close();

    const h2Only = applyBookDesignOverrides(inherited, { typography: b1, headings: { h2: headingValues.h2 } });
    const h2Css = generatePublicationCss(h2Only);
    assert.equal(h2Css.success, true);
    if (!h2Css.success) throw new Error(h2Css.error);
    const isolatedPage = await browser.newPage();
    await isolatedPage.setContent(compileBookToHtml(book));
    await isolatedPage.addStyleTag({ content: `${themeCss}\n${h2Css.css}` });
    const isolated = await isolatedPage.evaluate(() => {
      const h1 = getComputedStyle(document.querySelector(".book-publication h1")!);
      const h2 = getComputedStyle(document.querySelector(".book-publication h2")!);
      const h3 = getComputedStyle(document.querySelector(".book-publication h3")!);
      return [h1, h2, h3].map((style) => ({ family: style.fontFamily, sizePt: parseFloat(style.fontSize) * 0.75, weight: style.fontWeight, casing: style.textTransform,
        trackingEm: style.letterSpacing === "normal" ? 0 : parseFloat(style.letterSpacing) / parseFloat(style.fontSize), alignment: style.textAlign,
        before: parseFloat(style.marginTop) / parseFloat(style.fontSize), after: parseFloat(style.marginBottom) / parseFloat(style.fontSize), color: style.color }));
    });
    for (const index of [0, 2]) {
      const baseline = baselines.get(templateId)!.headings[index]!;
      const actual = isolated[index]!;
      assert.match(actual.family, new RegExp(baseline.family.split(",")[0]!.trim()));
      assert.ok(Math.abs(actual.sizePt - baseline.sizePt) < 0.02);
      assert.equal(actual.weight, baseline.weight);
      assert.equal(actual.casing, baseline.casing);
      assert.ok(Math.abs(actual.trackingEm - baseline.trackingEm) < 0.01);
      assert.equal(actual.alignment, baseline.alignment);
      assert.ok(Math.abs(actual.before - baseline.before) < 0.01);
      assert.ok(Math.abs(actual.after - baseline.after) < 0.01);
      assert.equal(actual.color, baseline.color);
    }
    assert.equal(isolated[1]!.alignment, "right", `${templateId}: override isolado de h2`);
    await isolatedPage.close();

    const regressionDesign = applyBookDesignOverrides(inherited, { typography: b1, headings: headingValues });
    const regressionCss = generatePublicationCss(regressionDesign);
    assert.equal(regressionCss.success, true);
    if (!regressionCss.success) throw new Error(regressionCss.error);
    const regressionPage = await browser.newPage();
    await regressionPage.setContent(compileBookToHtml(book));
    await regressionPage.addStyleTag({ content: `${themeCss}\n${regressionCss.css}` });
    const regressions = await regressionPage.evaluate(() => {
      const root = document.querySelector(".book-publication")!;
      const common = getComputedStyle(root.querySelector("p:not(.chapter-opening-paragraph):not(.dialogue):not(.scene-break)")!);
      const opening = getComputedStyle(root.querySelector("p.chapter-opening-paragraph")!);
      const dialogue = getComputedStyle(root.querySelector("p.dialogue")!);
      const scene = getComputedStyle(root.querySelector("p.scene-break")!);
      const quote = getComputedStyle(root.querySelector("blockquote")!);
      const list = getComputedStyle(root.querySelector("li")!);
      const footnote = getComputedStyle(root.querySelector(".footnote")!);
      const openingLetter = getComputedStyle(root.querySelector("p.chapter-opening-paragraph")!, "::first-letter");
      return {
        common: { indent: parseFloat(common.textIndent) / parseFloat(common.fontSize), spacing: parseFloat(common.marginBottom) / parseFloat(common.fontSize), widows: common.widows, orphans: common.orphans, color: common.color },
        opening: { indent: parseFloat(opening.textIndent) / parseFloat(opening.fontSize), color: opening.color },
        dialogue: { indent: parseFloat(dialogue.textIndent) / parseFloat(dialogue.fontSize), color: dialogue.color },
        scene: { indent: parseFloat(scene.textIndent) / parseFloat(scene.fontSize), margin: parseFloat(scene.marginTop) / parseFloat(scene.fontSize), align: scene.textAlign, color: scene.color },
        quote: { color: quote.color }, list: { color: list.color }, footnote: { color: footnote.color },
        dropcap: { float: openingLetter.float, ratio: parseFloat(openingLetter.fontSize) / parseFloat(opening.fontSize) },
      };
    });
    assert.deepEqual(regressions, baselines.get(templateId)!.regressions, `${templateId}: headings não alteram elementos fora do alvo`);
    await regressionPage.close();

    const editorialOverrides = { quote: { indentEm: 1.25, color: "#123456", alignment: "right" as const }, dialogue: { indentEm: 0.75, color: "#654321", alignment: "center" as const } };
    const editorialCss = generatePublicationCss(applyBookDesignOverrides(inherited, { typography: b1, headings: headingValues, elements: editorialOverrides }));
    assert.equal(editorialCss.success, true);
    if (!editorialCss.success) throw new Error(editorialCss.error);
    assert.doesNotMatch(editorialCss.css, /!important/);
    const editorialPage = await browser.newPage();
    await editorialPage.setContent(compileBookToHtml(book));
    await editorialPage.addStyleTag({ content: `${themeCss}\n${editorialCss.css}` });
    const editorialComputed = await editorialPage.evaluate(() => {
      const root = document.querySelector(".book-publication")!;
      const quote = getComputedStyle(root.querySelector("blockquote")!);
      const dialogue = getComputedStyle(root.querySelector("p.dialogue")!);
      const common = getComputedStyle(root.querySelector("p:not(.chapter-opening-paragraph):not(.dialogue):not(.scene-break)")!);
      const opening = getComputedStyle(root.querySelector("p.chapter-opening-paragraph")!);
      const scene = getComputedStyle(root.querySelector("p.scene-break")!);
      return {
        quote: { left: parseFloat(quote.marginLeft) / parseFloat(quote.fontSize), right: parseFloat(quote.marginRight) / parseFloat(quote.fontSize), color: quote.color, alignment: quote.textAlign },
        dialogue: { left: parseFloat(dialogue.marginLeft) / parseFloat(dialogue.fontSize), right: parseFloat(dialogue.marginRight) / parseFloat(dialogue.fontSize), color: dialogue.color, alignment: dialogue.textAlign },
        common: { indent: parseFloat(common.textIndent) / parseFloat(common.fontSize), color: common.color }, opening: { indent: parseFloat(opening.textIndent) / parseFloat(opening.fontSize) }, scene: { margin: parseFloat(scene.marginTop) / parseFloat(scene.fontSize), color: scene.color },
        headings: [1, 2, 3].map((level) => getComputedStyle(root.querySelector(`h${level}`)!).color), list: getComputedStyle(root.querySelector("ul")!).listStyleType,
      };
    });
    assert.ok(Math.abs(editorialComputed.quote.left - 1.25) < 0.01 && Math.abs(editorialComputed.quote.right - 1.25) < 0.01, `${templateId}: recuo isolado da citação`);
    assert.equal(editorialComputed.quote.color, "rgb(18, 52, 86)");
    assert.equal(editorialComputed.quote.alignment, "right");
    assert.ok(Math.abs(editorialComputed.dialogue.left - 0.75) < 0.01 && Math.abs(editorialComputed.dialogue.right - 0.75) < 0.01, `${templateId}: recuo isolado do diálogo`);
    assert.equal(editorialComputed.dialogue.color, "rgb(101, 67, 33)");
    assert.equal(editorialComputed.dialogue.alignment, "center");
    assert.ok(Math.abs(editorialComputed.common.indent - b1.indentEm) < 0.01);
    assert.equal(editorialComputed.common.color, "rgb(18, 52, 86)");
    assert.deepEqual(editorialComputed.headings, ["rgb(18, 52, 86)", "rgb(101, 67, 33)", "rgb(171, 205, 239)"]);
    assert.equal(editorialComputed.list, "disc");
    assert.ok(Math.abs(editorialComputed.opening.indent) < 0.01);
    assert.notEqual(editorialComputed.scene.margin, 1.25);
    await editorialPage.close();

    const alignments = ["left", "center", "right"] as const;
    for (const alignment of alignments) {
      const design = applyBookDesignOverrides(inherited, { headings: { h2: { alignment } } });
      const css = generatePublicationCss(design);
      assert.equal(css.success, true);
      if (!css.success) throw new Error(css.error);
      const alignmentPage = await browser.newPage();
      await alignmentPage.setContent(compileBookToHtml(book));
      await alignmentPage.addStyleTag({ content: `${themeCss}\n${css.css}` });
      assert.equal(await alignmentPage.locator(".book-publication h2").evaluate((element) => getComputedStyle(element).textAlign), alignment);
      await alignmentPage.close();
    }
    const inheritDesign = applyBookDesignOverrides(inherited, { headings: { h2: { alignment: "inherit" } } });
    const inheritCss = generatePublicationCss(inheritDesign);
    assert.equal(inheritCss.success, true);
    if (!inheritCss.success) throw new Error(inheritCss.error);
    const inheritPage = await browser.newPage();
    await inheritPage.setContent(compileBookToHtml(book));
    await inheritPage.addStyleTag({ content: `${themeCss}\n${inheritCss.css}` });
    assert.equal(await inheritPage.locator(".book-publication h2").evaluate((element) => getComputedStyle(element).textAlign), baselines.get(templateId)!.headings[1]!.alignment);
    await inheritPage.close();

    const legacyManifest = { ...manifest } as Record<string, unknown>;
    delete legacyManifest.headings;
    const parsedLegacyManifest = parseTemplateManifest(legacyManifest);
    const legacyDesign = resolveDesign({ manifest: parsedLegacyManifest, themeCss, formatId: "A5" });
    const withoutHeadings = generatePublicationCss(legacyDesign);
    const withDefaults = generatePublicationCss(resolveDesign({ manifest, themeCss, formatId: "A5" }));
    assert.equal(withoutHeadings.success, true);
    assert.equal(withDefaults.success, true);
    if (withoutHeadings.success && withDefaults.success) assert.equal(withoutHeadings.css, withDefaults.css, `${templateId}: manifesto legado sem headings mantém CSS idêntico`);
  }

  for (const templateId of BOOK_TEMPLATE_IDS) {
    const directory = path.join(templatesDirectory, templateId);
    const [manifestText, themeCss] = await Promise.all([readFile(path.join(directory, "template.json"), "utf8"), readFile(path.join(directory, "theme.css"), "utf8")]);
    const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
    const inherited = resolveDesign({ manifest, themeCss, formatId: "A5" });
    assert.ok(manifest.elements, `${templateId}: defaults de elementos declarados`);
    for (const symbol of ["asterisks-3", "asterisk", "em-dash", "rule"] as const) {
      const html = compileBookToHtml(book, symbol);
      if (symbol === "rule") assert.match(html, /<hr class="scene-break"/);
      else assert.ok(html.includes(symbol === "asterisks-3" ? "* * *" : symbol === "asterisk" ? ">*<" : "—"), `${templateId}: símbolo ${symbol} compilado`);
    }
    const enableDropCap = applyBookDesignOverrides(inherited, { elements: { dropCap: { enabled: true } } });
    const enabledCss = generatePublicationCss(enableDropCap);
    assert.equal(enabledCss.success, true);
    if (!enabledCss.success) throw new Error(enabledCss.error);
    const enabledPage = await browser.newPage();
    await enabledPage.setContent(compileBookToHtml(book));
    await enabledPage.addStyleTag({ content: `${themeCss}\n${enabledCss.css}` });
    const enabled = await enabledPage.locator(".chapter-opening-paragraph").evaluate((node) => {
      const paragraph = getComputedStyle(node);
      const firstLetter = getComputedStyle(node, "::first-letter");
      return { indent: parseFloat(paragraph.textIndent) / parseFloat(paragraph.fontSize), float: firstLetter.float, ratio: parseFloat(firstLetter.fontSize) / parseFloat(paragraph.fontSize) };
    });
    assert.equal(enabled.indent, 0);
    assert.equal(enabled.float, "left");
    assert.ok(Math.abs(enabled.ratio - 2.8) < 0.01);
    await enabledPage.close();
    const disableDropCap = applyBookDesignOverrides(inherited, { elements: { dropCap: { enabled: false } } });
    const disabledCss = generatePublicationCss(disableDropCap);
    assert.equal(disabledCss.success, true);
    if (!disabledCss.success) throw new Error(disabledCss.error);
    assert.doesNotMatch(disabledCss.css, /chapter-opening-paragraph::first-letter/);
    const legacy = { ...manifest } as Record<string, unknown>; delete legacy.elements;
    assert.doesNotThrow(() => parseTemplateManifest(legacy), `${templateId}: manifesto legado continua válido`);
  }
  assert.equal(BookDesignOverridesSchema.safeParse({ headings: { h1: { alignment: "justify" } } }).success, false, "justify não é alinhamento válido para título");
  for (const headings of [
    { h1: { color: "#12345z" } }, { h2: { sizePt: 37 } }, { h3: { weight: 500 } },
    { h1: { case: "lowercase" } }, { h2: { alignment: "justify" } },
    { h3: { family: "Montserrat;body{color:red}" } }, { h1: { unknown: "raw" } },
  ]) assert.equal(BookDesignOverridesSchema.safeParse({ headings }).success, false, `override inseguro/inválido: ${JSON.stringify(headings)}`);
  for (const elements of [{ quote: { alignment: "start" } }, { dialogue: { color: "red" } }, { quote: { indentEm: 4.01 } }, { dialogue: { indentEm: 3.01 } }, { quote: { unsafe: "x" } }]) assert.equal(BookDesignOverridesSchema.safeParse({ elements }).success, false, `elemento inválido: ${JSON.stringify(elements)}`);
  process.stdout.write("✓ overrides computed de títulos, citação, diálogo e regressões de elementos\n");
} finally {
  await browser.close();
}
