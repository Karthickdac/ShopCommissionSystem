export const BRAND_NAME = "MandiPro";
export const BRAND_DESCRIPTOR = "Commission Market PRO";

/** MandiPro mark: M formed by market scale beams with a leaf sprout. */
export function BrandLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label="MandiPro logo" fill="none">
      <path d="M6 38V14l10 12 8-14 8 14 10-12v24" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M24 12c0-4 3-7 8-7 0 5-3 8-8 7Z" fill="#2DD4BF"/>
      <path d="M4 42h40" stroke="#2DD4BF" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  );
}
