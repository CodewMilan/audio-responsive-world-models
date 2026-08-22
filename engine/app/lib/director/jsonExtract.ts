import { DirectorError } from "./types";

export function stripReasoning(content: string): string {
  let out = content.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const openIdx = out.search(/<think>/i);
  if (openIdx !== -1) {
    const after = out.slice(openIdx);
    const jsonIdx = after.lastIndexOf("{");
    out = jsonIdx !== -1 ? after.slice(jsonIdx) : out.slice(0, openIdx);
  }
  return out.trim();
}

export function extractJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  if (start === -1) {
    throw new DirectorError("Model response contains no JSON object");
  }
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const candidate = text.slice(start, i + 1);
        try {
          return JSON.parse(candidate);
        } catch {
          return extractJsonObject(text.slice(start + 1));
        }
      }
    }
  }
  throw new DirectorError("Model response has an unterminated JSON object");
}
