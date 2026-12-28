// WhatsApp media helpers (pure, unit-testable).
//
// Supplier bills must arrive as a PDF document attachment. The PDF bytes
// may travel as an https URL (object storage) or, when no durable public
// storage is configured (e.g. Vercel local disk), as an encrypted
// data: URL in the message log so queue retries still have the exact PDF.

export function isPdfMedia(mediaUrl?: string | null, mediaFilename?: string | null): boolean {
  if (!mediaUrl) return false;
  return mediaUrl.startsWith("data:application/pdf;base64,")
    || /\.pdf($|\?)/i.test(mediaUrl)
    || /\.pdf$/i.test(mediaFilename || "");
}

/** Decode a data:application/pdf;base64,... media value, else null. */
export function pdfBufferFromDataUrl(mediaUrl?: string | null): Buffer | null {
  if (!mediaUrl?.startsWith("data:application/pdf;base64,")) return null;
  const base64 = mediaUrl.slice("data:application/pdf;base64,".length);
  if (!base64) return null;
  const buffer = Buffer.from(base64, "base64");
  return buffer.subarray(0, 5).toString("utf8") === "%PDF-" ? buffer : null;
}

export function pdfDataUrl(buffer: Buffer): string {
  return `data:application/pdf;base64,${buffer.toString("base64")}`;
}
