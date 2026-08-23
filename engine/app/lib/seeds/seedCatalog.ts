import "server-only";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  IMAGE_EXTENSIONS,
  depictsHuman,
  extractOneLiner,
  inferCategory,
  type SeedEntry,
} from "./types";

/**
 * Seed-image catalog — the curated library X2 conditions on.
 *
 * Same on-disk contract as NaadaKai: per seed, an image (.jpg/.jpeg/.png)
 * plus a same-basename .md description. Seed id = image basename.
 * The folder is the single source of truth; there is no manifest.
 *
 * This engine adds a constraint NaadaKai does not have: the output must
 * never contain a human. Seeds depicting people are dropped at scan time,
 * so the director can never select one and X2 can never be conditioned
 * on one.
 */

export const SEED_IMAGES_DIR =
  process.env.SEED_IMAGES_DIR ?? path.join(process.cwd(), "seed_images");

export * from "./types";

const store = globalThis as unknown as {
  __engineSeedCatalog?: Promise<SeedEntry[]>;
};

async function scanCatalog(): Promise<SeedEntry[]> {
  let names: string[];
  try {
    names = await fsp.readdir(SEED_IMAGES_DIR);
  } catch {
    console.warn(`[seeds] no catalog at ${SEED_IMAGES_DIR}`);
    return [];
  }

  const byBasename = new Map<string, { image?: string; md?: string }>();
  for (const name of names) {
    const ext = path.extname(name).toLowerCase();
    const base = name.slice(0, -ext.length);
    const entry = byBasename.get(base) ?? {};
    if (IMAGE_EXTENSIONS.includes(ext)) entry.image = name;
    else if (ext === ".md") entry.md = name;
    byBasename.set(base, entry);
  }

  const seeds: SeedEntry[] = [];
  const rejected: string[] = [];
  for (const [base, files] of byBasename) {
    if (!files.image || !files.md) continue;
    const markdown = await fsp.readFile(
      path.join(SEED_IMAGES_DIR, files.md),
      "utf-8",
    );
    if (depictsHuman(base, markdown)) {
      rejected.push(base);
      continue;
    }
    seeds.push({
      id: base,
      filename: files.image,
      category: inferCategory(markdown),
      oneLiner: extractOneLiner(markdown),
      markdown,
    });
  }

  seeds.sort((a, b) => a.id.localeCompare(b.id));
  console.info(
    `[seeds] catalog: ${seeds.length} human-free seeds (rejected ${rejected.length}: ${rejected.join(", ") || "none"})`,
  );
  return seeds;
}

export function loadSeedCatalog(): Promise<SeedEntry[]> {
  return (store.__engineSeedCatalog ??= scanCatalog());
}

export async function getSeed(id: string): Promise<SeedEntry | undefined> {
  const catalog = await loadSeedCatalog();
  return catalog.find((s) => s.id === id);
}
