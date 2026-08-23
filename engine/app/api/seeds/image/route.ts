import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { SEED_IMAGES_DIR, getSeed } from "../../../lib/seeds/seedCatalog";
import { SEED_MIME } from "../../../lib/seeds/types";

/** GET /api/seeds/image?id=<seedId> — serve seed bytes for X2 upload. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const seed = await getSeed(id);
  if (!seed) {
    return NextResponse.json({ error: `Unknown seed: ${id}` }, { status: 404 });
  }

  const ext = path.extname(seed.filename).toLowerCase();
  try {
    const buf = await readFile(path.join(SEED_IMAGES_DIR, seed.filename));
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": SEED_MIME[ext] ?? "application/octet-stream",
        "Content-Length": String(buf.byteLength),
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return NextResponse.json(
      { error: `Seed file missing: ${seed.filename}` },
      { status: 404 },
    );
  }
}
