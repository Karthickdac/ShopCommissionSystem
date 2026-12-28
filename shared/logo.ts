export const MAX_LOGO_DATA_URL = 650_000;
export function validateLogoUrl(value: unknown): string | null {
  if (value == null || value === "") return null;
  const v = String(value).trim();
  if (/^https:\/\/[^\s"'<>]+$/.test(v) && v.length <= 1000) return v;
  const m = v.match(/^data:image\/(png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) throw new Error("Logo must be a PNG, JPG, WebP or SVG image");
  if (v.length > MAX_LOGO_DATA_URL) throw new Error("Logo image is too large — use a smaller image");
  if (m[1] === "svg+xml") {
    const svg = typeof Buffer !== "undefined" ? Buffer.from(m[2], "base64").toString("utf8") : atob(m[2]);
    if (/<script|<foreignObject|on\w+\s*=|javascript:/i.test(svg))
      throw new Error("SVG logo contains unsafe content");
  }
  return v;
}
