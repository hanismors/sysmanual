import type { AiProviderName } from "../config/schema.js";
import { getApiKeyEnvName, readApiKeyFromEnv } from "../config/store.js";

const DEFAULT_MODELS: Record<AiProviderName, string> = {
  gemini: "gemini-2.0-flash",
  groq: "llama-3.3-70b-versatile",
  openrouter: "meta-llama/llama-3.3-70b-instruct:free",
};

export interface AiCompletionOptions {
  provider: AiProviderName;
  model?: string;
  prompt: string;
  timeoutMs?: number;
}

export function getDefaultModel(provider: AiProviderName): string {
  return DEFAULT_MODELS[provider];
}

export async function requestJsonCompletion(options: AiCompletionOptions): Promise<string> {
  const apiKey = readApiKeyFromEnv(options.provider);
  if (!apiKey) {
    throw new Error(
      `Missing API key. Set environment variable ${getApiKeyEnvName(options.provider)} or use --mode bundle.`,
    );
  }

  const model = options.model ?? DEFAULT_MODELS[options.provider];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 60_000);

  try {
    if (options.provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: options.prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Gemini API failed (${response.status}): ${body.slice(0, 400)}`);
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
      if (!text) {
        throw new Error("Gemini API returned an empty response.");
      }
      return text;
    }

    const endpoint =
      options.provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: "Return ONLY valid JSON matching the requested schema. No extra prose.",
          },
          { role: "user", content: options.prompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`${options.provider} API failed (${response.status}): ${body.slice(0, 400)}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error(`${options.provider} API returned an empty response.`);
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}
