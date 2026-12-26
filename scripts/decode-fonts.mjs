// Materialise the bundled print fonts (Noto Sans + Noto Sans Tamil, OFL)
// from their base64 sources in client/public/fonts/*.ttf.b64.
//
// Why base64 in git? The fonts are binary, and this repo is pushed through
// a text-only snapshot channel that cannot carry binary files. The .b64
// files are the committed source of truth; the .ttf files next to them are
// generated (gitignored) and recreated here before every dev/build run, so
// Vite copies real TTFs to dist/public/fonts and server/print-fonts.ts can
// inline them into PDFs. Decoding is byte-identical to the original fonts.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const fontsDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "client",
  "public",
  "fonts",
);

let decoded = 0;
for (const entry of fs.readdirSync(fontsDir)) {
  if (!entry.endsWith(".ttf.b64")) continue;
  const target = path.join(fontsDir, entry.slice(0, -".b64".length));
  const bytes = Buffer.from(
    fs.readFileSync(path.join(fontsDir, entry), "utf8"),
    "base64",
  );
  const existing = fs.existsSync(target) ? fs.readFileSync(target) : null;
  if (!existing || !existing.equals(bytes)) {
    fs.writeFileSync(target, bytes);
    decoded += 1;
    console.log(`[fonts] decoded ${path.basename(target)} (${bytes.length} bytes)`);
  }
}
if (decoded === 0) console.log("[fonts] bundled fonts already present");
