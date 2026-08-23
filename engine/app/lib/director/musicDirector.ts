import type { MusicalSummary } from "../music/types";
import type { SeedEntry } from "../seeds/types";
import {
  assertDirectorPromptSafe,
  buildDirectorSystemPrompt,
  buildDirectorUserMessage,
} from "./directorPrompt";
import { extractJsonObject, stripReasoning } from "./jsonExtract";
import { loadScoreFixture } from "./scoreFixture";
import { sanitizeScore } from "./sanitizeScore";
import { DirectorError, type DirectedScore } from "./types";

export type CompleteJson = (system: string, user: string) => Promise<string>;

export async function completeWithAnthropic(
  system: string,
  user: string,
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new DirectorError("ANTHROPIC_API_KEY is not set", 503);
  }
  const model = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) {
    throw new DirectorError(`Anthropic returned ${res.status}`, 502);
  }
  const body = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = body.content
    ?.filter((part) => part.type === "text" && part.text)
    .map((part) => part.text)
    .join("\n");
  if (!text) {
    throw new DirectorError("Anthropic response had no text");
  }
  return text;
}

export async function completeWithGemini(
  system: string,
  user: string,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new DirectorError("GEMINI_API_KEY is not set", 503);
  }
  const model = process.env.GEMINI_MODEL ?? "gemini-3.6-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        maxOutputTokens: 4096,
        temperature: 1.0,
        responseMimeType: "application/json",
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new DirectorError(
      `Gemini returned ${res.status}: ${body.slice(0, 200)}`,
      502,
    );
  }
  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = body.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("\n");
  if (!text) {
    throw new DirectorError("Gemini response had no text content");
  }
  return text;
}

export async function directSong(
  summary: MusicalSummary,
  opts: { complete?: CompleteJson; seeds?: SeedEntry[] } = {},
): Promise<DirectedScore> {
  const seeds = opts.seeds ?? [];
  const system = buildDirectorSystemPrompt(seeds);
  const user = buildDirectorUserMessage(summary, seeds);
  assertDirectorPromptSafe(system, user);

  if (opts.complete) {
    const raw = await opts.complete(system, user);
    const parsed = extractJsonObject(stripReasoning(raw));
    return {
      songId: summary.songId,
      score: sanitizeScore(parsed, summary, seeds),
      source: "llm",
      model: "injected",
    };
  }

  if (process.env.GEMINI_API_KEY) {
    const raw = await completeWithGemini(system, user);
    const parsed = extractJsonObject(stripReasoning(raw));
    return {
      songId: summary.songId,
      score: sanitizeScore(parsed, summary, seeds),
      source: "llm",
      model: process.env.GEMINI_MODEL ?? "gemini-3.6-flash",
    };
  }

  if (process.env.ANTHROPIC_API_KEY) {
    const raw = await completeWithAnthropic(system, user);
    const parsed = extractJsonObject(stripReasoning(raw));
    return {
      songId: summary.songId,
      score: sanitizeScore(parsed, summary, seeds),
      source: "llm",
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5",
    };
  }

  const fixture = await loadScoreFixture(summary.songId);
  if (!fixture) {
    throw new DirectorError(
      "No GEMINI_API_KEY or ANTHROPIC_API_KEY and no fixture score for this song",
      503,
    );
  }
  return {
    songId: summary.songId,
    score: sanitizeScore(fixture, summary, seeds),
    source: "fixture",
    model: "fixture",
  };
}
