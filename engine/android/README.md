# Phase 6 — phone → Mac

The glasses → phone DAT path stays as-is. Add a sender on the existing `VideoFrame` callback. Do not screen-record the preview.

## Mac

```bash
cd engine
npm run dev
```

`instrumentation.ts` starts a WebSocket ingest on **port 3001**, bound to `0.0.0.0`.

```text
ipconfig getifaddr en0
# example: 192.168.1.42
```

Allow port 3001 if the Mac firewall asks. Phone and Mac on the same Wi-Fi.

## Android (extend CameraAccess)

1. Copy `DatCameraSender.kt` into the DAT CameraAccess app.
2. Add OkHttp if the project does not already have it:

```gradle
implementation "com.squareup.okhttp3:okhttp:4.12.0"
```

3. In the existing `addCamera()` frame callback (DAT 0.9.0 — not `addStream()`):

```kotlin
val sender = DatCameraSender("ws://192.168.1.42:3001/camera?role=phone")

// inside the DAT Image / VideoFrame callback, before preview draw:
sender.sendImage(image)
```

4. Use the **DAT buffer**, not a screenshot of the preview Surface.

## Browser

On the engine page: **Enable glasses**. The page connects as `?role=viewer`, paints JPEGs to a canvas, and publishes that track to X2.

`GET /api/camera/stats` shows fps, drops, skips, resolution, encode latency.
