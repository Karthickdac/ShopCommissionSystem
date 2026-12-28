// Bundled print fonts (Noto Sans + Noto Sans Tamil, SIL OFL 1.1 — see
// client/public/fonts/LICENSE-OFL.txt). One copy in the repo serves all
// paths: Vite copies client/public/fonts to dist/public/fonts for the
// browser, and the server reads the same files and inlines them as data
// URIs so Chromium embeds (subsets of) them into generated PDFs/images
// with no network fetch and no host font dependency.
import fs from "fs";
import path from "path";
import { fontFaceCss } from "../shared/print-documents";

const FONT_FILES = [
  "NotoSans-Regular.ttf",
  "NotoSans-Bold.ttf",
  "NotoSansTamil-Regular.ttf",
  "NotoSansTamil-Bold.ttf",
] as const;

function fontDir(): string | null {
  const candidates = [
    process.env.PRINT_FONTS_DIR,
    path.join(process.cwd(), "dist/public/fonts"), // production build output
    path.join(process.cwd(), "client/public/fonts"), // dev / repo checkout
    path.join(import.meta.dirname ?? process.cwd(), "public/fonts"),
    path.join(import.meta.dirname ?? process.cwd(), "../client/public/fonts"),
  ].filter(Boolean) as string[];
  // A directory counts when it has the decoded TTF *or* its committed
  // .ttf.b64 source (serverless bundles may carry only the .b64 files).
  return candidates.find((dir) =>
    fs.existsSync(path.join(dir, FONT_FILES[0]))
    || fs.existsSync(path.join(dir, `${FONT_FILES[0]}.b64`))) ?? null;
}

function readFontBase64(dir: string, file: string): string | null {
  const ttfPath = path.join(dir, file);
  if (fs.existsSync(ttfPath)) return fs.readFileSync(ttfPath).toString("base64");
  const b64Path = `${ttfPath}.b64`;
  if (fs.existsSync(b64Path)) {
    // Validate by decoding; return the compact source text for the data URI.
    const text = fs.readFileSync(b64Path, "utf8").replace(/\s+/g, "");
    return Buffer.from(text, "base64").length ? text : null;
  }
  return null;
}

let cachedCss: string | null = null;
let cachedDataUris: Record<string, string> | null = null;

/** data: URIs per font file, for @font-face and SVG <style> embedding. */
export function printFontDataUris(): Record<string, string> {
  if (cachedDataUris) return cachedDataUris;
  const dir = fontDir();
  const uris: Record<string, string> = {};
  if (dir) {
    for (const file of FONT_FILES) {
      const base64 = readFontBase64(dir, file);
      if (base64) uris[file] = `data:font/truetype;base64,${base64}`;
    }
  } else {
    console.warn("[print] bundled fonts not found; falling back to host fonts (Tamil may not render)");
  }
  cachedDataUris = uris;
  return uris;
}

/** @font-face CSS with the bundled fonts inlined; empty if files missing. */
export function printFontCss(): string {
  if (cachedCss !== null) return cachedCss;
  const uris = printFontDataUris();
  cachedCss = Object.keys(uris).length
    ? fontFaceCss((file) => uris[file] ?? file)
    : "";
  return cachedCss;
}
