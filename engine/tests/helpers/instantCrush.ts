import { readFile } from "node:fs/promises";
import path from "node:path";
import { sanitizeScore } from "../../app/lib/director/sanitizeScore";
import type { TransformationScore } from "../../app/lib/director/types";
import type { MusicalSummary } from "../../app/lib/music/types";
import { parseMusicalSummary } from "../../app/lib/music/validateSummary";

export async function loadInstantCrush(): Promise<{
  summary: MusicalSummary;
  score: TransformationScore;
}> {
  const summary = parseMusicalSummary(
    JSON.parse(
      await readFile(
        path.join(
          process.cwd(),
          "fixtures/summaries/daft_punk_instant_crush_ending_loop.json",
        ),
        "utf8",
      ),
    ),
  );
  const score = sanitizeScore(
    JSON.parse(
      await readFile(
        path.join(
          process.cwd(),
          "fixtures/scores/daft_punk_instant_crush_ending_loop.json",
        ),
        "utf8",
      ),
    ),
    summary,
  );
  return { summary, score };
}
