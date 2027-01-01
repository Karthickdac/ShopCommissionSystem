import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";

// Regression: librsvg/Pango ignores @font-face data URIs, so on font-less
// serverless hosts the WhatsApp bill PDF rendered every glyph as a tofu
// box. Bundled fonts must be registered with fontconfig instead.
const { ensureRasterFonts } = await import("../server/print-fonts");

test("bundled fonts are registered with fontconfig for sharp/librsvg", () => {
  assert.equal(ensureRasterFonts(), true);
  const conf = process.env.FONTCONFIG_FILE;
  assert.ok(conf && fs.existsSync(conf), "FONTCONFIG_FILE points at a real config");
  const xml = fs.readFileSync(conf!, "utf8");
  assert.match(xml, /<dir>[^<]*fonts<\/dir>/);
  assert.match(xml, /Noto Sans/);
  const dir = xml.match(/<dir>([^<]*fonts)<\/dir>/)![1];
  for (const file of [
    "NotoSans-Regular.ttf", "NotoSans-Bold.ttf",
    "NotoSansTamil-Regular.ttf", "NotoSansTamil-Bold.ttf",
  ]) {
    assert.ok(fs.existsSync(`${dir}/${file}`), `${file} materialised for fontconfig`);
  }
});
