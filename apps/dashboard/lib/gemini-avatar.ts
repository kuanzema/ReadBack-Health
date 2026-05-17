import "server-only";

import { GoogleGenAI } from "@google/genai";

import type { Patient } from "@/lib/types";

export class MissingEnvError extends Error {
  constructor(public readonly envVar: string) {
    super(`Missing required environment variable: ${envVar}`);
    this.name = "MissingEnvError";
  }
}

export class GeminiAvatarError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "GeminiAvatarError";
  }
}

const cache = new Map<string, Buffer>();
const inflight = new Map<string, Promise<Buffer>>();

let _client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (_client) return _client;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new MissingEnvError("GEMINI_API_KEY");
  _client = new GoogleGenAI({ apiKey });
  return _client;
}

function buildPrompt(p: Patient): string {
  const d = p.demographics;
  const ageBucket =
    d.age >= 70 ? "elderly" :
    d.age >= 50 ? "middle-aged" :
    d.age >= 30 ? "adult" :
    d.age >= 18 ? "young adult" :
    d.age > 0 ? "child" : "adult";

  const descriptors = [
    ageBucket,
    d.sex || "person",
    d.race && `of ${d.race} descent`,
    d.ethnicity && d.ethnicity !== d.race && `(${d.ethnicity})`,
  ].filter(Boolean).join(", ");

  return [
    "Generate a realistic medical office intake portrait photo.",
    `Subject: a ${descriptors}.`,
    "Style: shoulders-up headshot, neutral facial expression, looking at camera,",
    "plain light gray studio background, soft even office lighting,",
    "square aspect ratio, sharp focus, like a patient ID photo taken at a clinic front desk.",
    "Do not include any text, watermarks, logos, badges, or name tags.",
    "Generic stock-photo appearance — do not depict any specific real person.",
  ].join(" ");
}

export async function getOrGenerateAvatar(patient: Patient): Promise<Buffer> {
  const cached = cache.get(patient.id);
  if (cached) return cached;

  const existing = inflight.get(patient.id);
  if (existing) return existing;

  const promise = (async (): Promise<Buffer> => {
    const ai = getClient();
    const model = process.env.GEMINI_IMAGE_MODEL ?? "gemini-2.5-flash-image";

    let response;
    try {
      response = await ai.models.generateContent({
        model,
        contents: buildPrompt(patient),
        config: { responseModalities: ["IMAGE"] },
      });
    } catch (err) {
      throw new GeminiAvatarError(
        `Gemini generateContent failed: ${err instanceof Error ? err.message : String(err)}`,
        502,
        err,
      );
    }

    const base64 = response.data;
    if (!base64) {
      throw new GeminiAvatarError("Gemini response contained no image data", 502);
    }

    const buf = Buffer.from(base64, "base64");
    cache.set(patient.id, buf);
    return buf;
  })();

  inflight.set(patient.id, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(patient.id);
  }
}

export function isMissingEnvError(err: unknown): err is MissingEnvError {
  return err instanceof MissingEnvError;
}

export function isGeminiAvatarError(err: unknown): err is GeminiAvatarError {
  return err instanceof GeminiAvatarError;
}
