// Vision OCR provider selection.
//
// Production originally required ANTHROPIC_API_KEY, which was never set in
// Vercel, so every scan returned 501 ("failed to process the image").
// The Neon database integration already provisions NEON_AI_GATEWAY_TOKEN +
// NEON_AI_GATEWAY_BASE_URL in the same Vercel project; the gateway exposes an
// OpenAI-compatible chat-completions endpoint that serves vision models, so
// OCR works with no extra key for the shop owner to add.
//
// Preference: explicit Anthropic key first, then Neon AI Gateway.

export interface OcrImage {
  data: string; // base64, no data: prefix
  mediaType: string;
}

export type OcrProvider = "anthropic" | "neon-ai-gateway" | "vercel-ai-gateway";

export function ocrProviders(oidcToken?: string): OcrProvider[] {
  const providers: OcrProvider[] = [];
  if (process.env.ANTHROPIC_API_KEY) providers.push("anthropic");
  if (process.env.NEON_AI_GATEWAY_TOKEN && process.env.NEON_AI_GATEWAY_BASE_URL) {
    providers.push("neon-ai-gateway");
  }
  // Vercel deployments get an OIDC token automatically; the AI Gateway
  // free tier covers a subset of vision models with no key to add.
  if (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || oidcToken) {
    providers.push("vercel-ai-gateway");
  }
  return providers;
}

export function ocrProvider(): OcrProvider | null {
  return ocrProviders()[0] ?? null;
}

export function ocrConfigured(oidcToken?: string): boolean {
  return ocrProviders(oidcToken).length > 0;
}

// Catalog model IDs on the Neon gateway (short form). Gemini Flash reads
// Tamil handwriting well and is fast/cheap; fall back if a model is not
// available in the project's region.
export const NEON_OCR_MODELS = ["gemini-3-flash", "claude-sonnet-4-6", "gpt-5-4-mini"];

function neonModels(): string[] {
  const preferred = process.env.NEON_OCR_MODEL?.trim();
  return preferred ? [preferred, ...NEON_OCR_MODELS.filter((m) => m !== preferred)] : NEON_OCR_MODELS;
}

async function runAnthropic(prompt: string, images: OcrImage[], maxTokens: number): Promise<string> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const response = await anthropic.messages.create({
    model: process.env.OCR_MODEL || "claude-sonnet-4-20250514",
    max_tokens: maxTokens,
    messages: [{
      role: "user",
      content: [
        { type: "text", text: prompt },
        ...images.map((i) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: i.mediaType as any, data: i.data },
        })),
      ],
    }],
  });
  return (response.content as any[])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
}

function extractChatText(payload: any): string {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => (typeof part === "string" ? part : part?.text || ""))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

async function runOpenAiCompatible(
  label: string,
  baseUrl: string,
  token: string,
  models: string[],
  prompt: string,
  images: OcrImage[],
  maxTokens: number,
): Promise<string> {
  const base = baseUrl.replace(/\/+$/, "");
  const url = base.endsWith("/v1") ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
  let lastError: Error | null = null;

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 50_000);
    try {
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature: 0,
          messages: [{
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...images.map((i) => ({
                type: "image_url",
                image_url: { url: `data:${i.mediaType};base64,${i.data}` },
              })),
            ],
          }],
        }),
      });
      const payload: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = String(payload?.error?.message || payload?.message || res.statusText || "")
          .slice(0, 300);
        lastError = new Error(`${label} ${res.status} (${model}): ${detail}`);
        // Only a missing/unavailable model is worth retrying on the next
        // catalog model; auth/credit/rate errors will fail identically.
        if (res.status === 400 || res.status === 404) continue;
        throw lastError;
      }
      const text = extractChatText(payload);
      if (!text) {
        lastError = new Error(`${label} (${model}) returned no text`);
        continue;
      }
      return text;
    } catch (error: any) {
      if (error === lastError) throw error;
      if (error?.name === "AbortError") {
        throw new Error("OCR timed out reading the bill photo. Try one page at a time.");
      }
      lastError = error instanceof Error ? error : new Error(String(error));
      // Network-level failure: another model hits the same gateway, so stop.
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("OCR provider returned no result");
}

export const VERCEL_OCR_MODELS = [
  "google/gemini-2.5-flash-lite",
  "google/gemini-2.5-flash",
  "openai/gpt-5.4-mini",
];

function vercelModels(): string[] {
  const preferred = process.env.VERCEL_OCR_MODEL?.trim();
  return preferred ? [preferred, ...VERCEL_OCR_MODELS.filter((m) => m !== preferred)] : VERCEL_OCR_MODELS;
}

/** Run vision OCR and return the model's raw text (expected JSON).
 *  Tries each configured provider in order: a provider that is present but
 *  not enabled on the account plan (e.g. Neon gateway 403) falls through
 *  to the next instead of failing the scan. */
export async function runVisionOcr(
  prompt: string,
  images: OcrImage[],
  maxTokens = 4000,
  oidcToken?: string,
): Promise<string> {
  const providers = ocrProviders(oidcToken);
  if (!providers.length) {
    throw new Error("OCR is not activated yet. No OCR provider is configured on the server.");
  }
  const errors: string[] = [];
  for (const provider of providers) {
    try {
      if (provider === "anthropic") return await runAnthropic(prompt, images, maxTokens);
      if (provider === "neon-ai-gateway") {
        return await runOpenAiCompatible(
          "Neon AI Gateway",
          String(process.env.NEON_AI_GATEWAY_BASE_URL),
          String(process.env.NEON_AI_GATEWAY_TOKEN),
          neonModels(), prompt, images, maxTokens,
        );
      }
      return await runOpenAiCompatible(
        "Vercel AI Gateway",
        "https://ai-gateway.vercel.sh/v1",
        String(process.env.AI_GATEWAY_API_KEY || oidcToken || process.env.VERCEL_OIDC_TOKEN),
        vercelModels(), prompt, images, maxTokens,
      );
    } catch (error: any) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(errors.join(" | "));
}
