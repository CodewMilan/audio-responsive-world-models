import { WebSocketServer, type WebSocket } from "ws";
import {
  CAMERA_WS_PATH,
  CAMERA_WS_PORT,
  getCameraHub,
} from "../app/lib/camera/cameraHub";

const hub = getCameraHub();

export function startCameraBridge(port = CAMERA_WS_PORT): { port: number } {
  if (process.env.VITEST) {
    return { port };
  }
  const g = globalThis as { __cameraBridgeStarted?: boolean };
  if (g.__cameraBridgeStarted) {
    return { port };
  }
  g.__cameraBridgeStarted = true;

  const wss = new WebSocketServer({
    port,
    host: "0.0.0.0",
    path: CAMERA_WS_PATH,
  });

  wss.on("connection", (socket, req) => {
    const role = new URL(req.url ?? "/", "http://localhost").searchParams.get(
      "role",
    );
    if (role === "viewer") {
      attachViewer(socket);
    } else {
      attachPhone(socket);
    }
  });

  wss.on("listening", () => {
    console.info(
      `[camera] WebSocket ingest on ws://0.0.0.0:${port}${CAMERA_WS_PATH}  (phone: ?role=phone)`,
    );
  });

  wss.on("error", (err) => {
    if ("code" in err && err.code === "EADDRINUSE") {
      console.warn(`[camera] port ${port} already in use — keeping existing ingest`);
      return;
    }
    console.error("[camera] WebSocket server error", err);
  });

  return { port };
}

function attachPhone(socket: WebSocket): void {
  hub.phoneConnected = true;
  socket.on("message", (data, isBinary) => {
    if (!isBinary) return;
    const bytes =
      data instanceof Buffer
        ? new Uint8Array(data)
        : new Uint8Array(data as ArrayBuffer);
    hub.push(bytes);
  });
  socket.on("close", () => {
    hub.phoneConnected = false;
  });
  socket.on("error", () => {
    hub.phoneConnected = false;
  });
}

function attachViewer(socket: WebSocket): void {
  hub.viewerCount += 1;
  const off = hub.onFrame((bytes) => {
    if (socket.readyState === socket.OPEN) socket.send(bytes);
  });
  const cleanup = () => {
    off();
    hub.viewerCount = Math.max(0, hub.viewerCount - 1);
  };
  socket.on("close", cleanup);
  socket.on("error", cleanup);
}

if (process.argv[1]?.includes("camera-bridge")) {
  startCameraBridge();
}
