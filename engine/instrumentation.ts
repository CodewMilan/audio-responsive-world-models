export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startCameraBridge } = await import("./server/camera-bridge");
  startCameraBridge();
}
