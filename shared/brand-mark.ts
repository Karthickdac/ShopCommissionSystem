/**
 * SandhaiBook brand mark — Option 3 "Commission Scale" (chosen 2026-12-31):
 * a balance scale (fair commission) whose pans are open ledger pages,
 * under a golden market arch/sunrise, on a navy rounded square.
 * Single source of truth: client BrandLogo, favicon/PWA icon.svg,
 * print footer and WhatsApp bill footers all render this artwork.
 * viewBox is 0 0 256 256.
 */
export const BRAND_MARK_INNER = `<defs><linearGradient id="sb-mark-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#123B6D"/><stop offset="1" stop-color="#0A2342"/></linearGradient></defs><rect width="256" height="256" rx="58" fill="url(#sb-mark-bg)"/><path d="M48 92a80 66 0 0 1 160 0" fill="none" stroke="#F6B73C" stroke-width="13" stroke-linecap="round"/><circle cx="128" cy="54" r="15" fill="#FFD166"/><path d="M52 96h152" stroke="#FFFFFF" stroke-width="11" stroke-linecap="round"/><path d="M128 78v104" stroke="#FFFFFF" stroke-width="11" stroke-linecap="round"/><circle cx="128" cy="96" r="13" fill="#12B5A5" stroke="#fff" stroke-width="5"/><path d="M64 96l-24 48h48zM192 96l-24 48h48z" fill="none" stroke="#BFE8E2" stroke-width="7" stroke-linejoin="round"/><path d="M30 146c16 16 36 20 58 10-4 18-16 27-29 27s-25-12-29-37z" fill="#12B5A5"/><path d="M226 146c-16 16-36 20-58 10 4 18 16 27 29 27s25-12 29-37z" fill="#F6B73C"/><path d="M72 216c18-11 37-11 56 1 19-12 38-12 56-1v-20c-18-10-37-10-56 2-19-12-38-12-56-2z" fill="#FFFFFF"/><path d="M128 198v19" stroke="#0B7C72" stroke-width="6" stroke-linecap="round"/>`;

/** Standalone SVG document for the mark (favicon / PWA icon). */
export const BRAND_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${BRAND_MARK_INNER}</svg>`;

/** Mark as a positioned group inside another SVG canvas (WhatsApp bills). */
export function brandMarkGroup(x: number, y: number, size: number): string {
  const scale = size / 256;
  return `<g transform="translate(${x} ${y}) scale(${scale})">${BRAND_MARK_INNER}</g>`;
}

/** Mark as an inline HTML svg (print/PDF footer). */
export function brandMarkInline(px: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="${px}" height="${px}" style="vertical-align:-3px" aria-hidden="true">${BRAND_MARK_INNER}</svg>`;
}
