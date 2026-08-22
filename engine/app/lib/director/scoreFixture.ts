import { readFile } from "node:fs/promises";
import path from "node:path";

export function scoreFixturePath(songId: string): string {
  return path.join(process.cwd(), "fixtures", "scores", `${songId}.json`);
}

export async function loadScoreFixture(songId: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(scoreFixturePath(songId), "utf8"));
  } catch {
    return null;
  }
}
