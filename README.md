# Generative Reality Engine

A live video pipeline that continuously rewrites the appearance of the real world in sync with music.

> The camera provides reality. The musical summary provides temporal intent. The LLM provides artistic direction. X2 renders the transformation.

This is not text-to-video. Nothing is generated from scratch. A live camera feed — from Ray-Ban Meta glasses or a laptop webcam — is fed continuously into [Reactor X2](https://reactor.inc), and the prompt driving that transformation is rewritten on a schedule derived from the structure of a song. When the chorus lands, the world has already changed.

---

## How it works

```
Ray-Ban Meta  ──DAT──▶  Android sender  ──NKC1/WebSocket──▶  camera bridge :3001
                                                                     │
                                                                     ▼
   (or laptop webcam ──getUserMedia──────────────▶)          browser canvas
                                                                     │
                                                          captureStream(24fps)
                                                                     │
                                                                     ▼
  fixtures/summaries/*.json ──▶ LLM Director ──▶ TransformationScore ──▶ Reactor X2
     (MusicalSummary)          (Gemini/Claude)     (timed events)      (xmax/x2)
                                                          │                │
                                                     scheduler ────────────┘
                                                   (audio-clocked,          ▼
                                                   adaptive lookahead)  transformed
                                                                          stream
```

Four stages, of which only the last is in the live video loop:

**1. Musical summary (offline, precomputed).** Every song ships with a `MusicalSummary` JSON — BPM, key, sections with energy and brightness trends, and notable moments like energy jumps and the loudest point. No runtime audio analysis happens. This file *is* the lookahead control plane: it already says where visual change should occur.

**2. Direction (offline, once per song).** The summary goes to Gemini (or Claude) with a system prompt that asks for a `TransformationScore`: a persistent visual identity, a set of invariant rules, and a list of timed events. Each event carries a target intensity, an optional seed image, and whether the change should `cut` or `morph`. The score is sanitised and repaired before it's trusted — the LLM is never allowed to invent a seed ID or drop a required rule.

**3. Scheduling (live).** An audio element is the clock. The scheduler is event-driven: it fires only at event boundaries, offset backwards by an adaptive lookahead so the visual change *arrives* on the beat rather than starting on it. Lookahead is derived from measured p90 prompt-to-visible latency, clamped to 4.5–9s.

**4. Rendering (live).** X2 holds one continuous session. At each event the generation is deliberately broken so latent context can't compound into hallucination — a seed swap via `set_reference_image` is itself the hard cut, and a cut with no seed change triggers an explicit `reset()`. Morph events change the prompt only, so the look drifts instead of snapping.

### Design constraints worth knowing

**No humans, ever.** The camera will frequently contain people; the output must contain none. This is enforced in three independent layers, because any single one can fail: seeds depicting people are filtered out of the catalog at load (10 of 19 survive), the director's system prompt carries a hard rule that is asserted before the call goes out, and every prompt reaching the wire gets a non-truncatable `ZERO HUMANS` suffix. That last one matters — X2 caps prompts at 1000 characters, and a naive truncation would silently drop whatever sits last.

**The source is an anchor, not a suggestion.** Prompts restate scene invariants on every send: room geometry, dimensions, and object placement must survive the transformation. Seed images influence palette, light and material only — never structure.

**Newest frame wins.** The camera bridge and the browser-side frame gate both drop backlog rather than queue it. Out-of-order decodes made the source stream jump backwards during head motion, which the renderer smeared badly.

---

## Repo layout

| Path | What's in it |
|---|---|
| `engine/` | The Next.js application — everything that runs |
| `engine/app/lib/camera/` | NKC1 frame protocol, ingest hub, newest-wins frame gate |
| `engine/app/lib/director/` | Prompt construction, LLM calls, score sanitisation |
| `engine/app/lib/music/` | Summary loading and validation |
| `engine/app/lib/reactor/` | X2 transport policy, session helpers, no-humans enforcement |
| `engine/app/lib/runtime/` | Music clock, visual state, prompt compiler, scheduler, latency |
| `engine/app/lib/seeds/` | Human-free seed catalog |
| `engine/fixtures/` | 10 songs — MP3s, summaries, and one fallback score |
| `engine/seed_images/` | Seed images with markdown descriptions |
| `engine/android/` | Ray-Ban DAT camera sender (Kotlin) |
| `docs.md` | Full engineering report and product spec |
| `NaadaKai-main/`, `NaadaKai-data/` | Upstream reference project the summariser and seed approach came from |

---

## Setup

Requires Node 20+ and a [Reactor](https://reactor.inc) API key.

```bash
cd engine
npm install
```

Create a `.env` at the **repository root** (not inside `engine/`):

```bash
REACTOR_API_KEY=rk_...        # required — mints the X2 session token
GEMINI_API_KEY=AIza...        # recommended — writes the score
```

| Variable | Default | Purpose |
|---|---|---|
| `REACTOR_API_KEY` | — | Required. Minted into a short-lived JWT scoped to `xmax/x2`. |
| `GEMINI_API_KEY` | — | Preferred director. Tried first when present. |
| `ANTHROPIC_API_KEY` | — | Fallback director, used only if there's no Gemini key. |
| `GEMINI_MODEL` | `gemini-3.6-flash` | |
| `ANTHROPIC_MODEL` | `claude-sonnet-4-5` | |
| `CAMERA_WS_PORT` | `3001` | Glasses ingest port. |
| `SEED_IMAGES_DIR` | `engine/seed_images` | |

With no LLM key at all, songs fall back to a committed fixture score. Only one song has one, so the LLM key is effectively required for the full set.

---

## Running

```bash
cd engine
npm run dev
```

Two servers start: Next.js on `:3000` and the camera bridge on `:3001`.

### Laptop webcam (simplest)

Open `http://localhost:3000` → **Connect** → **Use laptop camera** → pick a song → **Direct & play**.

Directing takes 10–30 seconds while the LLM writes the score. Audio starts automatically once it lands, and the visual transformation follows the track.

### Ray-Ban Meta glasses

Needs the phone and the Mac on the same network, plus the [DAT sample app](https://github.com/facebookresearch/meta-wearables-dat-android) (`samples/CameraAccess`) with `engine/android/DatCameraSender.kt` wired in.

1. Start the dev server and note the address it logs: `[camera] point the phone at: ws://<LAN-IP>:3001/camera?role=phone`
2. Set `MAC_INGEST_URL` in `CameraViewModel.kt` to that address, then run the app on the phone.
3. In the app: **Start Session** → **Start Preview**. Wear the glasses.
4. In the browser: **Connect** → **Enable glasses** → pick a song → **Direct & play**.

**Guest and corporate WiFi usually won't work.** Client isolation blocks phone-to-Mac traffic entirely. Use `adb reverse tcp:3001 tcp:3001` over USB instead — it's also lower latency than WiFi.

### Tuning during a run

**Peak landed** is the calibration control. Click it the moment a visual change actually hits the chorus; that measurement feeds the lookahead estimator, and a few clicks noticeably tighten the sync.

---

## API

| Route | Purpose |
|---|---|
| `GET /api/songs` | List songs with summaries |
| `GET /api/songs/[id]/summary` | One `MusicalSummary` |
| `GET /api/songs/[id]/audio` | Whole-file MP3 for background playback |
| `POST /api/director` | Start or poll direction. `202` while pending, `200` with the score. |
| `GET /api/reactor/token` | Mint a short-lived X2 JWT |
| `GET /api/seeds/image?id=` | Seed image bytes, for upload to X2 |
| `GET /api/camera/stats` | Bridge telemetry — fps, drops, phone connected |

---

## Tests

```bash
cd engine
npm test          # 108 tests across 23 files
npm run typecheck
```

Coverage sits on the pure logic: frame protocol and gating, score sanitisation, prompt compilation and clamping, scheduler boundaries, easing, latency estimation, and the seed catalog's human filter. The live X2 session and camera capture aren't covered — they need a browser and a GPU.

---

## Known issues

**`next build` currently fails.** `app/api/director/route.ts` exports a test helper, and Next 15 rejects any non-route export from a route file. Dev mode never trips it, so it only appears when you attempt a production build. Fix by moving the job cache into its own module.

**Motion causes jitter and smearing.** Fast head movement while wearing the glasses produces visible smudging. The frame gate fixed the out-of-order component, but the renderer still struggles with large inter-frame deltas. Motion-adaptive intensity and deferring cuts during movement are the untried mitigations.

**The camera bridge is a single global hub with no auth.** Any client can connect as `?role=phone` and inject frames, and any `?role=viewer` receives them. Frames are broadcast to *every* viewer with no session isolation. Fine on localhost; do not expose this to a network you don't control.

**Director state is in-process.** Scores are cached in a plain `Map`, so the poll pattern assumes one server instance.

---

## Credits

The song summariser, composition approach, and seed-image technique are adapted from [NaadaKai](https://github.com/DhruvaMyakeri/NaadaKai). Rendering is [Reactor X2](https://reactor.inc). Glasses capture builds on Meta's Device Access Toolkit.
