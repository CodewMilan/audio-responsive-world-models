/**
 * X2 transport policy — the testable rules the live session must obey.
 *
 * X2 generation starts on its own once a non-empty prompt exists and
 * source frames are arriving. There is no start() command.
 *
 * Prompts are capped at 1000 characters by the model. The compiler
 * (Phase 4) must stay under that; this clamp is the last safety net.
 */

export const X2_MODEL_ID = "xmax/x2";
export const X2_PROMPT_MAX_CHARS = 1000;

/** Newest-frame policy. Required for live camera — never process backlog. */
export const LIVE_KEEP_BACKLOG = false;

export function clampPrompt(prompt: string): string {
  const trimmed = prompt.trim();
  if (trimmed.length <= X2_PROMPT_MAX_CHARS) return trimmed;
  return trimmed.slice(0, X2_PROMPT_MAX_CHARS).trimEnd();
}

export function shouldSendPrompt(
  current: string | null,
  next: string,
): boolean {
  const normalized = clampPrompt(next);
  if (!normalized) return false;
  return normalized !== current;
}

export type PromptSendResult = {
  sent: boolean;
  prompt: string;
};

/**
 * Deduping prompt sender. The scheduler (Phase 5) will call this on
 * every meaningful VisualState change; identical compiled prompts
 * must not hit X2.
 */
export function createPromptSender(
  send: (prompt: string) => Promise<void>,
): (prompt: string) => Promise<PromptSendResult> {
  let last: string | null = null;

  return async (prompt: string) => {
    const next = clampPrompt(prompt);
    if (!shouldSendPrompt(last, next)) {
      return { sent: false, prompt: next };
    }
    await send(next);
    last = next;
    return { sent: true, prompt: next };
  };
}

export type SessionDefaults = {
  modelId: typeof X2_MODEL_ID;
  keepBacklog: typeof LIVE_KEEP_BACKLOG;
  promptMaxChars: typeof X2_PROMPT_MAX_CHARS;
};

export function sessionDefaults(): SessionDefaults {
  return {
    modelId: X2_MODEL_ID,
    keepBacklog: LIVE_KEEP_BACKLOG,
    promptMaxChars: X2_PROMPT_MAX_CHARS,
  };
}
