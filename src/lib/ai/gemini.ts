/*
 * SERVER ONLY: reads the Gemini API key from the environment; never import
 * this from a client component.
 *
 * Writes a work description for an attached design file using the Google
 * Gemini API (free tier works). The file is only passed through: nothing is
 * stored by DesignFlow.
 *
 * Configuration (Vercel → Project → Settings → Environment Variables):
 *   GEMINI_API_KEY   key from Google AI Studio (required)
 *   GEMINI_MODEL     defaults to gemini-flash-latest
 */

const API_URL = "https://generativelanguage.googleapis.com/v1beta/models/";
const DEFAULT_MODEL = "gemini-flash-latest";
const REQUEST_TIMEOUT_MS = 45_000;

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly httpStatus = 502
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

const PROMPT = `You are helping a creative team (design, motion graphics, video, writing or similar) log their work.
Look at the attached work and write a short work description for the task log.
Say what the item is (for example poster, social media post, banner, logo, packaging, video frame, storyboard, script, article), its subject or purpose, and any clearly visible key text such as a brand, offer or event name.
Write 1 to 2 plain sentences, at most 40 words, in English. No title, no quotes, no markdown, no bullet points, and do not start with "This image" or "This document".`;

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
}

/** Returns a short work description for one image or PDF. */
export async function describeWork(file: {
  mimeType: string;
  data: ArrayBuffer;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiError("Auto description is not set up (GEMINI_API_KEY).", 503);
  }
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inline_data: {
                  mime_type: file.mimeType,
                  data: Buffer.from(file.data).toString("base64"),
                },
              },
              { text: PROMPT },
            ],
          },
        ],
        generationConfig: { temperature: 0.3 },
      }),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new GeminiError("Gemini did not respond in time. Please try again.", 504);
    }
    throw new GeminiError("Could not reach Gemini.");
  } finally {
    clearTimeout(timer);
  }

  const data = (await response.json().catch(() => null)) as GeminiResponse | null;

  if (!response.ok) {
    if (response.status === 429) {
      throw new GeminiError(
        "Gemini's free limit was reached. Wait a minute and try again, or type the description.",
        429
      );
    }
    const detail = data?.error?.message?.slice(0, 200);
    throw new GeminiError(
      `Gemini could not describe the file (HTTP ${response.status}${detail ? `: ${detail}` : ""}).`
    );
  }

  if (data?.promptFeedback?.blockReason) {
    throw new GeminiError("Gemini declined to describe this file. Please type the description.", 422);
  }

  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .replace(/[*#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) {
    throw new GeminiError("Gemini returned no description. Please try again.");
  }
  return text;
}
