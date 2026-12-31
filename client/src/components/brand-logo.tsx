import { BRAND_MARK_INNER } from "@shared/brand-mark";

export const BRAND_NAME = "SandhaiBook";
export const BRAND_DESCRIPTOR_EN = "Commission Market Software";
export const BRAND_DESCRIPTOR_TA = "சந்தை கணக்கு மென்பொருள்";

/**
 * SandhaiBook mark — Option 3 "Commission Scale": balance scale with
 * ledger-page pans under a golden market arch. Artwork lives in
 * shared/brand-mark.ts so favicon/PWA/print/WhatsApp match exactly.
 */
export function BrandLogo({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      className={className}
      role="img"
      aria-label="SandhaiBook"
      dangerouslySetInnerHTML={{ __html: BRAND_MARK_INNER }}
    />
  );
}
