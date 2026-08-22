# Phase 6 — phone → Mac

Wired into the existing DAT sample:

`~/StudioProjects/meta-wearables-dat-android/samples/CameraAccess`

If the Mac IP changes, edit `MAC_INGEST_URL` in `CameraViewModel.kt`.
Current: `ws://172.20.10.4:3001/camera?role=phone`

## Mac

```bash
cd engine
npm run dev
```

Look for `[camera] WebSocket ingest on ws://0.0.0.0:3001/camera`.

## Android

Open that CameraAccess project in Android Studio, Sync, Run on the phone.
Start Session → Start Preview (same as before). Wear the glasses.

## Browser

http://localhost:3000 → Connect → Enable glasses → Direct song → Play score.
