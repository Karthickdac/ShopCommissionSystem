import { test } from "node:test";
import assert from "node:assert/strict";

// Provider selection must not require ANTHROPIC_API_KEY when the Neon AI
// Gateway env (provisioned by the Neon/Vercel integration) is present —
// that missing key was the live "failed to process the image" (501) bug.
test("ocr provider falls back to Neon AI Gateway", async () => {
  const saved = { ...process.env };
  try {
    delete process.env.ANTHROPIC_API_KEY;
    process.env.NEON_AI_GATEWAY_TOKEN = "test-token";
    process.env.NEON_AI_GATEWAY_BASE_URL = "https://br-test-api.ai.example.aws.neon.tech";
    const { ocrProvider, ocrConfigured, runVisionOcr } = await import("../server/ocr-vision");
    assert.equal(ocrProvider(), "neon-ai-gateway");
    assert.equal(ocrConfigured(), true);

    const calls: any[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: any) => {
      calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: '{"items":[]}' } }] }),
      } as any;
    }) as any;
    try {
      const text = await runVisionOcr("prompt", [{ data: "QUJD", mediaType: "image/jpeg" }]);
      assert.equal(text, '{"items":[]}');
      assert.equal(calls[0].url, "https://br-test-api.ai.example.aws.neon.tech/v1/chat/completions");
      assert.equal(calls[0].auth, "Bearer test-token");
      assert.equal(calls[0].body.messages[0].content[1].image_url.url, "data:image/jpeg;base64,QUJD");
    } finally {
      globalThis.fetch = originalFetch;
    }
  } finally {
    process.env = saved;
  }
});

test("ocr provider is null with no provider env", async () => {
  const saved = { ...process.env };
  try {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.NEON_AI_GATEWAY_TOKEN;
    delete process.env.NEON_AI_GATEWAY_BASE_URL;
    const { ocrProvider, ocrConfigured } = await import("../server/ocr-vision");
    assert.equal(ocrProvider(), null);
    assert.equal(ocrConfigured(), false);
  } finally {
    process.env = saved;
  }
});
