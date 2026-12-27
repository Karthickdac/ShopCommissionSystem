export const BRAND_NAME = "SandhaiBook";
export const BRAND_DESCRIPTOR_EN = "Commission Market Software";
export const BRAND_DESCRIPTOR_TA = "சந்தை கணக்கு மென்பொருள்";

/** SandhaiBook mark: market awning over an open ledger forming an S. */
export function BrandLogo({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="SandhaiBook">
      <rect width="64" height="64" rx="14" fill="#0B1F3A" />
      <path d="M12 22l4-9h32l4 9a6 6 0 0 1-10 4 6 6 0 0 1-10 0 6 6 0 0 1-10 0 6 6 0 0 1-10-4z" fill="#14B8A6" />
      <path d="M20 52V34c4-2.4 8-2.4 12 0v18c-4-2.4-8-2.4-12 0zm24 0c-4-2.4-8-2.4-12 0V34c4-2.4 8-2.4 12 0v18z" fill="#fff" />
      <path d="M24 40c2.4-1 4.8-1 7.2 0M24 45c2.4-1 4.8-1 7.2 0M36.8 40c2.4-1 4.8-1 7.2 0M36.8 45c2.4-1 4.8-1 7.2 0" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
