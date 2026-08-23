import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const SONG_ID = /^[a-z0-9_]+$/i;

/** GET /api/songs/:id/audio — serve the fixture mp3 for background playback. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!SONG_ID.test(id)) {
    return NextResponse.json({ error: "Invalid song id" }, { status: 400 });
  }

  const filePath = path.join(process.cwd(), "fixtures", "songs", `${id}.mp3`);
  try {
    const buf = await readFile(filePath);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(buf.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: `Audio not found: ${id}` }, { status: 404 });
  }
}
