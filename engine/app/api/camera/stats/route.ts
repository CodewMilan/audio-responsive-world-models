import { NextResponse } from "next/server";
import {
  CAMERA_WS_PATH,
  CAMERA_WS_PORT,
  getCameraHub,
} from "../../../lib/camera/cameraHub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/camera/stats */
export async function GET() {
  return NextResponse.json({
    ...getCameraHub().stats(),
    wsPort: CAMERA_WS_PORT,
    wsPath: CAMERA_WS_PATH,
  });
}
