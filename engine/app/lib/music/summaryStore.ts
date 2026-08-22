import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { SummaryError, type MusicalSummary, type SongListEntry } from "./types";
import { parseMusicalSummary } from "./validateSummary";

export function summariesDir(): string {
  return path.join(process.cwd(), "fixtures", "summaries");
}

async function readSummaryFile(filePath: string): Promise<MusicalSummary> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(filePath, "utf8"));
  } catch {
    throw new SummaryError(`Unreadable summary: ${path.basename(filePath)}`);
  }
  return parseMusicalSummary(raw);
}

export async function listSongs(): Promise<SongListEntry[]> {
  let files: string[];
  try {
    files = (await readdir(summariesDir()))
      .filter((name) => name.endsWith(".json"))
      .sort();
  } catch {
    return [];
  }

  const songs: SongListEntry[] = [];
  for (const file of files) {
    try {
      const summary = await readSummaryFile(path.join(summariesDir(), file));
      songs.push({
        id: summary.songId,
        songId: summary.songId,
        durationSec: summary.durationSec,
        bpm: summary.bpm,
        sectionCount: summary.sections.length,
        momentCount: summary.notableMoments.length,
      });
    } catch (e) {
      console.warn(
        `[summaryStore] skipped ${file}: ${e instanceof Error ? e.message : e}`,
      );
    }
  }
  return songs;
}

export async function getSummary(id: string): Promise<MusicalSummary> {
  if (!id.trim()) {
    throw new SummaryError("Missing song id", 400);
  }

  let files: string[];
  try {
    files = (await readdir(summariesDir())).filter((name) => name.endsWith(".json"));
  } catch {
    throw new SummaryError(`Song not found: ${id}`, 404);
  }

  for (const file of files) {
    try {
      const summary = await readSummaryFile(path.join(summariesDir(), file));
      if (summary.songId === id) return summary;
    } catch {
      // Invalid files are skipped, same as listSongs.
    }
  }

  throw new SummaryError(`Song not found: ${id}`, 404);
}

export function toListEntry(summary: MusicalSummary): SongListEntry {
  return {
    id: summary.songId,
    songId: summary.songId,
    durationSec: summary.durationSec,
    bpm: summary.bpm,
    sectionCount: summary.sections.length,
    momentCount: summary.notableMoments.length,
  };
}
