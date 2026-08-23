"use client";

import { useEffect, useRef, useState } from "react";
import {
  useX2,
  useX2CommandError,
  useX2GenerationStarted,
  useX2GenerationStopped,
  useX2PromptAccepted,
  X2MainVideoView,
} from "@reactor-models/x2";
import type { DirectedScore, SeedRef } from "../lib/director/types";
import type { CameraStats } from "../lib/camera/frameIngest";
import { acquireGlassesCamera } from "../lib/camera/raybanBridge";
import { acquireLaptopCamera, type CameraHandle } from "../lib/reactor/camera";
import { buildPhase1ContinuityPrompt } from "../lib/reactor/continuityPrompt";
import {
  X2_PROMPT_MAX_CHARS,
  clampPrompt,
  shouldSendPrompt,
} from "../lib/reactor/x2Policy";
import {
  applyLiveBacklogPolicy,
  publishLiveSource,
  unpublishLiveSource,
} from "../lib/reactor/x2Session";
import { LatencyTelemetry, type LatencySnapshot } from "../lib/runtime/latency";
import { MusicClock } from "../lib/runtime/musicClock";
import { PromptScheduler } from "../lib/runtime/promptScheduler";
import { SongPanel } from "./SongPanel";

const STATUS_LABEL: Record<string, string> = {
  disconnected: "Disconnected",
  connecting: "Connecting",
  waiting: "Waiting for GPU",
  ready: "Connected",
};

const STATUS_TONE: Record<string, string> = {
  disconnected: "bg-muted",
  connecting: "bg-warn animate-pulse",
  waiting: "bg-warn animate-pulse",
  ready: "bg-ok",
};

const buttonClass =
  "inline-flex h-10 min-w-10 items-center justify-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-40";

export function LiveStage() {
  const {
    status,
    lastError,
    connect,
    disconnect,
    publish,
    unpublish,
    setPrompt,
    setKeepBacklog,
    setReferenceImage,
    uploadFile,
    reset,
  } = useX2();

  const [promptDraft, setPromptDraft] = useState(buildPhase1ContinuityPrompt());
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraSource, setCameraSource] = useState<"laptop" | "glasses" | "off">(
    "off",
  );
  const [cameraStats, setCameraStats] = useState<CameraStats | null>(null);
  const [published, setPublished] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [outputSize, setOutputSize] = useState<string | null>(null);
  const [lastAccepted, setLastAccepted] = useState<string | null>(null);
  const [blankOutput, setBlankOutput] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [directed, setDirected] = useState<DirectedScore | null>(null);
  const [durationSec, setDurationSec] = useState(90);
  const [playing, setPlaying] = useState(false);
  const [songTime, setSongTime] = useState(0);
  const [runtimeNote, setRuntimeNote] = useState("Select a song — audio plays, then Direct to sync X2.");
  const [activeSongId, setActiveSongId] = useState<string>("");
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [latency, setLatency] = useState<LatencySnapshot>(() =>
    new LatencyTelemetry().snapshot(),
  );

  const cameraRef = useRef<CameraHandle | null>(null);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const glassesCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSentRef = useRef<string | null>(null);
  const backlogArmedRef = useRef(false);
  const publishRef = useRef(publish);
  const setKeepBacklogRef = useRef(setKeepBacklog);
  const setPromptRef = useRef(setPrompt);
  const resetRef = useRef(reset);
  const setReferenceImageRef = useRef(setReferenceImage);
  const uploadFileRef = useRef(uploadFile);
  const clockRef = useRef(new MusicClock());
  const schedulerRef = useRef<PromptScheduler | null>(null);
  const telemetryRef = useRef(new LatencyTelemetry());
  const playingRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sendingRef = useRef(false);
  /** seedId → Reactor FileRef, uploaded once per session. */
  const seedRefsRef = useRef(new Map<string, unknown>());
  const activeSeedRef = useRef<string | null>(null);
  publishRef.current = publish;
  setKeepBacklogRef.current = setKeepBacklog;
  setPromptRef.current = setPrompt;
  resetRef.current = reset;
  setReferenceImageRef.current = setReferenceImage;
  uploadFileRef.current = uploadFile;

  const ready = status === "ready";
  const readyRef = useRef(ready);
  const publishedRef = useRef(published);
  readyRef.current = ready;
  publishedRef.current = published;

  useX2CommandError((m) => {
    setCommandError(`${m.command} rejected: ${m.reason}`);
  });

  function refreshLatency() {
    const snap = telemetryRef.current.snapshot();
    setLatency(snap);
    schedulerRef.current?.setLookaheadMs(snap.lookaheadMs);
  }

  useX2PromptAccepted((m) => {
    setLastAccepted(m.prompt);
    setCommandError(null);
    telemetryRef.current.markPromptAccepted();
    refreshLatency();
    setNote("Prompt accepted — applies on the next block.");
  });

  useX2GenerationStarted((m) => {
    setGenerating(true);
    setBlankOutput(false);
    setOutputSize(`${m.width}×${m.height}`);
    if (telemetryRef.current.snapshot().pending) {
      telemetryRef.current.markGenerationStarted();
      refreshLatency();
    }
    setNote("X2 is generating.");
  });

  useX2GenerationStopped(() => {
    setGenerating(false);
    setBlankOutput(true);
    setNote("Generation stopped.");
  });

  useEffect(() => {
    if (status !== "ready") {
      backlogArmedRef.current = false;
      setPublished(false);
      // FileRefs are session-scoped; a new session must re-upload.
      seedRefsRef.current.clear();
      activeSeedRef.current = null;
      setActiveSeed(null);
    }
  }, [status]);

  useEffect(() => {
    if (!ready || backlogArmedRef.current) return;
    backlogArmedRef.current = true;
    void applyLiveBacklogPolicy({
      setKeepBacklog: setKeepBacklogRef.current,
    }).catch((e) => {
      setCommandError(e instanceof Error ? e.message : "keep_backlog failed");
    });
  }, [ready]);

  useEffect(() => {
    const stream = cameraRef.current?.stream;
    if (stream) attachPreview(stream);
  }, [cameraOn]);

  useEffect(() => {
    const track = cameraRef.current?.track;
    if (!ready || !track) return;
    let cancelled = false;
    void publishLiveSource({ publish: publishRef.current }, track)
      .then(() => {
        if (!cancelled) setPublished(true);
      })
      .catch((e) => {
        if (!cancelled) {
          setCameraError(e instanceof Error ? e.message : "Publish failed");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ready, cameraOn]);

  useEffect(() => {
    return () => {
      cameraRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (cameraSource !== "glasses") return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/camera/stats");
        const body = (await res.json()) as CameraStats;
        if (!cancelled && res.ok) setCameraStats(body);
      } catch {
        // Ingest server may still be starting.
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [cameraSource]);

  function attachPreview(stream: MediaStream) {
    const el = previewRef.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {
      // Autoplay can wait for a click; the stream is still captured.
    });
  }

  async function handleConnect() {
    setCommandError(null);
    setBusy("connect");
    try {
      await connect();
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "Connect failed");
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect() {
    setBusy("disconnect");
    try {
      await stopCamera();
      await disconnect();
      lastSentRef.current = null;
      setGenerating(false);
      setBlankOutput(true);
    } finally {
      setBusy(null);
    }
  }

  async function enableCamera() {
    setCameraError(null);
    setBusy("camera");
    try {
      await stopCamera();
      const handle = await acquireLaptopCamera();
      cameraRef.current = handle;
      setCameraSource("laptop");
      setCameraOn(true);
      attachPreview(handle.stream);
    } catch (e) {
      setCameraError(
        e instanceof Error ? e.message : "Camera permission denied",
      );
    } finally {
      setBusy(null);
    }
  }

  async function enableGlasses() {
    setCameraError(null);
    setBusy("glasses");
    try {
      await stopCamera();
      const canvas = glassesCanvasRef.current;
      if (!canvas) throw new Error("Glasses canvas is not mounted");
      const handle = acquireGlassesCamera(canvas);
      cameraRef.current = handle;
      setCameraSource("glasses");
      setCameraOn(true);
      attachPreview(handle.stream);
    } catch (e) {
      setCameraError(e instanceof Error ? e.message : "Glasses ingest failed");
    } finally {
      setBusy(null);
    }
  }

  async function stopCamera() {
    if (ready) {
      try {
        await unpublishLiveSource({ unpublish });
      } catch {
        // Session may already be gone.
      }
    }
    cameraRef.current?.stop();
    cameraRef.current = null;
    if (previewRef.current) previewRef.current.srcObject = null;
    setCameraOn(false);
    setCameraSource("off");
    setPublished(false);
    setCameraStats(null);
  }

  async function handleTransform() {
    if (!ready) return;
    const next = clampPrompt(promptDraft);
    if (!shouldSendPrompt(lastSentRef.current, next)) {
      setNote("Prompt unchanged — X2 was not called.");
      return;
    }
    setBusy("prompt");
    setCommandError(null);
    try {
      telemetryRef.current.markPromptSent();
      await setPrompt({ prompt: next });
      lastSentRef.current = next;
      refreshLatency();
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "setPrompt failed");
    } finally {
      setBusy(null);
    }
  }

  async function handleReset() {
    setBusy("reset");
    try {
      await reset();
      lastSentRef.current = null;
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "Reset failed");
    } finally {
      setBusy(null);
    }
  }

  function handleSongChange(songId: string) {
    setActiveSongId(songId);
    const audio = audioRef.current;
    if (!audio) return;
    clockRef.current.attachMedia(audio);
    audio.pause();
    audio.src = `/api/songs/${encodeURIComponent(songId)}/audio`;
    audio.currentTime = 0;
    playingRef.current = false;
    setPlaying(false);
    setSongTime(0);
    setRuntimeNote("Song loaded — Direct, then Play to sync X2 to the track.");
  }

  function handleDirected(
    payload: { directed: DirectedScore; durationSec: number } | null,
  ) {
    if (!payload) {
      schedulerRef.current = null;
      setDirected(null);
      playingRef.current = false;
      setPlaying(false);
      return;
    }
    setDirected(payload.directed);
    setDurationSec(payload.durationSec);
    const lookaheadMs = telemetryRef.current.snapshot().lookaheadMs;
    schedulerRef.current = new PromptScheduler(payload.directed.score, lookaheadMs);
    lastSentRef.current = null;

    const seeds = payload.directed.score.seeds ?? [];
    if (seeds.length > 0 && readyRef.current) {
      void preloadSeeds(seeds);
    }

    const audio = audioRef.current;
    if (audio) {
      clockRef.current.attachMedia(audio);
      audio.currentTime = 0;
      void audio
        .play()
        .then(() => {
          playingRef.current = true;
          setPlaying(true);
          setRuntimeNote(
            `Live · ${payload.directed.score.events.length} events · hard cut at each beat.`,
          );
        })
        .catch((e) => {
          setRuntimeNote(
            "Score ready — press Play (browser blocked autoplay).",
          );
          setCommandError(e instanceof Error ? e.message : String(e));
        });
    } else {
      setRuntimeNote(
        `Score ready · ${payload.directed.score.events.length} events · press Play`,
      );
    }
  }

  /**
   * Upload every distinct seed for a score so mid-song swaps never wait
   * on a network round trip. Safe to call repeatedly; already-uploaded
   * seeds are skipped.
   */
  async function preloadSeeds(seeds: SeedRef[]) {
    for (const seed of seeds) {
      if (seedRefsRef.current.has(seed.id)) continue;
      try {
        const res = await fetch(seed.imageUrl);
        if (!res.ok) throw new Error(`seed ${seed.id}: HTTP ${res.status}`);
        const blob = await res.blob();
        const ref = await uploadFileRef.current(blob, { name: seed.id });
        seedRefsRef.current.set(seed.id, ref);
      } catch (e) {
        console.warn("[seeds] preload failed", seed.id, e);
      }
    }
  }

  /** Swap X2's conditioning image. Returns true if the seed changed. */
  async function applySeed(seedId: string | null): Promise<boolean> {
    if (!seedId || seedId === activeSeedRef.current) return false;
    let ref = seedRefsRef.current.get(seedId);
    if (!ref) {
      await preloadSeeds([
        {
          id: seedId,
          category: "",
          oneLiner: "",
          imageUrl: `/api/seeds/image?id=${encodeURIComponent(seedId)}`,
        },
      ]);
      ref = seedRefsRef.current.get(seedId);
    }
    if (!ref) return false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await setReferenceImageRef.current({ reference_image: ref as any });
    activeSeedRef.current = seedId;
    setActiveSeed(seedId);
    return true;
  }

  /**
   * Send a scheduled prompt to X2.
   *
   * At an event boundary the generation is deliberately broken so latent
   * context cannot compound into hallucination:
   *  - seed changed → setReferenceImage is itself the hard cut
   *  - cut with no seed change → explicit reset()
   *  - morph → prompt only, so the look drifts instead of snapping
   */
  async function applyScheduledPrompt(
    prompt: string,
    opts: { hardCut: boolean; seedId?: string | null; transition?: string },
  ) {
    if (!readyRef.current || !publishedRef.current) {
      setPromptDraft(prompt);
      return;
    }
    if (sendingRef.current) return;
    const seedChanging = Boolean(
      opts.seedId && opts.seedId !== activeSeedRef.current,
    );
    if (!seedChanging && !shouldSendPrompt(lastSentRef.current, prompt)) return;

    sendingRef.current = true;
    setPromptDraft(prompt);
    try {
      const swapped = opts.hardCut ? await applySeed(opts.seedId ?? null) : false;
      if (opts.hardCut && !swapped && opts.transition === "cut") {
        try {
          await resetRef.current();
        } catch {
          // Reset can fail between blocks; the new prompt still lands.
        }
      }
      telemetryRef.current.markPromptSent();
      await setPromptRef.current({ prompt });
      lastSentRef.current = clampPrompt(prompt);
      refreshLatency();
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "Scheduled setPrompt failed");
    } finally {
      sendingRef.current = false;
    }
  }

  function togglePlayback() {
    const audio = audioRef.current;
    if (playingRef.current || clockRef.current.isPlaying) {
      clockRef.current.pause();
      playingRef.current = false;
      setPlaying(false);
      setRuntimeNote("Audio and score paused.");
      return;
    }
    if (audio) clockRef.current.attachMedia(audio);
    clockRef.current.play();
    if (schedulerRef.current) {
      playingRef.current = true;
      setPlaying(true);
      setRuntimeNote(
        `Synced to audio — hard cut on each event, ${(telemetryRef.current.snapshot().lookaheadMs / 1000).toFixed(1)}s lookahead.`,
      );
      return;
    }
    setPlaying(true);
    setRuntimeNote("Audio playing — Direct the song to drive X2.");
  }

  function restartScore() {
    clockRef.current.seek(0);
    lastSentRef.current = null;
    const opening = schedulerRef.current?.seek(0);
    const audio = audioRef.current;
    if (audio) audio.currentTime = 0;
    if (opening) {
      setPromptDraft(opening.prompt);
      void applyScheduledPrompt(opening.prompt, {
        hardCut: true,
        seedId: opening.state.seedId,
        transition: "cut",
      });
    }
    void audio?.play();
    playingRef.current = Boolean(schedulerRef.current);
    setPlaying(true);
    setSongTime(0);
    setRuntimeNote("Restarted from 0s — audio and score locked.");
  }

  function markPeakLanded() {
    if (!telemetryRef.current.markDisplayed()) {
      setNote("Send a prompt first, then mark Peak landed when the chorus hits.");
      return;
    }
    refreshLatency();
    setNote(
      `Peak landed — lookahead now ${(telemetryRef.current.snapshot().lookaheadMs / 1000).toFixed(1)}s.`,
    );
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    clockRef.current.attachMedia(audio);
    const onEnded = () => {
      playingRef.current = false;
      setPlaying(false);
      setRuntimeNote("Song finished.");
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => {
      if (!playingRef.current) setPlaying(false);
    };
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    return () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
    };
  }, []);

  useEffect(() => {
    let frame = 0;
    const loop = () => {
      const t = clockRef.current.now();
      setSongTime(t);
      if (playingRef.current && schedulerRef.current) {
        const end = durationSec;
        if (t >= end) {
          clockRef.current.pause();
          playingRef.current = false;
          setPlaying(false);
          setRuntimeNote("Score finished.");
        } else {
          const tick = schedulerRef.current.tick(t);
          if (tick.shouldSend) {
            void applyScheduledPrompt(tick.prompt, {
              hardCut: tick.reason === "event",
              seedId: tick.event?.seedId ?? tick.state.seedId,
              transition: tick.event?.transition ?? tick.state.transition,
            });
          } else {
            setPromptDraft(tick.prompt);
          }
        }
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [durationSec]);

  const overLimit = promptDraft.trim().length > X2_PROMPT_MAX_CHARS;
  const tone = STATUS_TONE[status] ?? STATUS_TONE.disconnected;

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
            Phase 1–7 · live polish
          </p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">
            Generative Reality Engine
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-10 items-center gap-2 rounded-md border border-line bg-surface px-3">
            <span className={`h-2 w-2 rounded-full ${tone}`} />
            <span className="text-sm">{STATUS_LABEL[status] ?? status}</span>
          </div>
          {status === "disconnected" ? (
            <button
              type="button"
              className={`${buttonClass} bg-accent text-accent-fg hover:opacity-90`}
              onClick={() => void handleConnect()}
              disabled={busy !== null}
            >
              {busy === "connect" ? "Connecting…" : "Connect"}
            </button>
          ) : (
            <button
              type="button"
              className={`${buttonClass} border border-line bg-surface hover:bg-surface-2`}
              onClick={() => void handleDisconnect()}
              disabled={busy !== null}
            >
              Disconnect
            </button>
          )}
        </div>
      </header>

      {(lastError || commandError || cameraError) && (
        <div
          role="alert"
          className="rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {cameraError ?? commandError ?? lastError?.message}
        </div>
      )}

      {note && !commandError && (
        <p className="text-sm text-muted">{note}</p>
      )}

      <audio ref={audioRef} preload="auto" className="hidden" />

      {/* Video stage — the thing the user actually watches. */}
      <section className="grid gap-4 lg:grid-cols-2">
        <figure className="overflow-hidden rounded-lg border border-line bg-surface">
          <figcaption className="flex items-center justify-between border-b border-line px-4 py-2 font-mono text-xs uppercase tracking-wider text-muted">
            <span>Source</span>
            <span>
              {cameraSource === "off"
                ? "off"
                : `${cameraSource}${published ? " · published" : ""}`}
            </span>
          </figcaption>
          <div className="relative aspect-video bg-bg">
            <canvas
              ref={glassesCanvasRef}
              width={1280}
              height={720}
              className={`h-full w-full object-cover ${cameraSource === "glasses" ? "" : "hidden"}`}
            />
            <video
              ref={previewRef}
              className={`h-full w-full object-cover ${cameraSource === "laptop" ? "" : "hidden"}`}
              playsInline
              muted
              autoPlay
            />
            {cameraSource === "off" && (
              <div className="absolute inset-0 flex items-center justify-center bg-bg/90 p-6 text-center text-sm text-muted">
                Enable the laptop camera, or Enable glasses once the phone is
                sending to ws://THIS_MAC:3001/camera?role=phone
              </div>
            )}
            {cameraSource === "glasses" && cameraStats && (
              <p className="absolute bottom-2 left-2 font-mono text-[10px] text-ink/80">
                {cameraStats.phoneConnected ? "phone up" : "waiting for phone"} ·{" "}
                {cameraStats.fps.toFixed(1)} fps · {cameraStats.width ?? "—"}×
                {cameraStats.height ?? "—"} · drop {cameraStats.framesDropped} ·
                skip {cameraStats.framesSkipped}
              </p>
            )}
          </div>
        </figure>

        <figure className="overflow-hidden rounded-lg border border-line bg-surface">
          <figcaption className="flex items-center justify-between border-b border-line px-4 py-2 font-mono text-xs uppercase tracking-wider text-muted">
            <span>Transformed</span>
            <span>
              {generating ? "generating" : "idle"}
              {outputSize ? ` · ${outputSize}` : ""}
            </span>
          </figcaption>
          <div className="relative aspect-video bg-bg">
            {!blankOutput && ready && (
              <X2MainVideoView className="h-full w-full" videoObjectFit="cover" />
            )}
            {(blankOutput || !generating) && (
              <div className="absolute inset-0 flex items-center justify-center bg-bg/90 p-6 text-center text-sm text-muted">
                {ready
                  ? "Set a prompt after the camera is publishing. Generation starts on its own."
                  : "Connect to X2 to receive the transformed stream."}
              </div>
            )}
          </div>
        </figure>
      </section>

      {/* Primary control strip — camera + playback. Everything you need to make the demo happen. */}
      <section className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-4 md:p-6">
        {cameraSource === "off" ? (
          <>
            <button
              type="button"
              className={`${buttonClass} bg-accent text-accent-fg hover:opacity-90`}
              onClick={() => void enableGlasses()}
              disabled={busy !== null}
            >
              {busy === "glasses" ? "Connecting…" : "Enable glasses"}
            </button>
            <button
              type="button"
              className={`${buttonClass} bg-surface-2 hover:bg-line`}
              onClick={() => void enableCamera()}
              disabled={busy !== null}
            >
              {busy === "camera" ? "Requesting…" : "Use laptop camera"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={`${buttonClass} border border-line hover:bg-surface-2`}
            onClick={() => void stopCamera()}
            disabled={busy !== null}
          >
            Stop {cameraSource === "glasses" ? "glasses" : "camera"}
          </button>
        )}
        <div className="h-6 w-px bg-line" />
        <button
          type="button"
          className={`${buttonClass} bg-accent text-accent-fg hover:opacity-90`}
          onClick={togglePlayback}
          disabled={!activeSongId && !directed}
        >
          {playing ? "Pause" : "Play"}
        </button>
        <button
          type="button"
          className={`${buttonClass} border border-line hover:bg-surface-2`}
          onClick={restartScore}
          disabled={!activeSongId && !directed}
        >
          Restart
        </button>
        <button
          type="button"
          className={`${buttonClass} border border-line hover:bg-surface-2`}
          onClick={markPeakLanded}
          disabled={!latency.pending}
          title="Click when the visual peak hits the chorus"
        >
          Peak landed
        </button>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted">
          <span>{runtimeNote}</span>
          <span>
            t={songTime.toFixed(2)}s / {durationSec}s
          </span>
          <span>lookahead {(latency.lookaheadMs / 1000).toFixed(1)}s</span>
          {activeSeed && <span>seed {activeSeed}</span>}
          {directed && (
            <span>
              next{" "}
              {directed.score.events.find(
                (e) => e.time > songTime + latency.lookaheadMs / 1000,
              )?.time ?? "—"}
              s
            </span>
          )}
        </div>
      </section>

      <SongPanel onDirected={handleDirected} onSongChange={handleSongChange} />

      {/* Advanced — manual prompt + reset. Collapsed by default so it stops fighting the main flow. */}
      <details className="rounded-lg border border-line bg-surface p-4 md:p-6">
        <summary className="cursor-pointer text-sm font-medium">
          Advanced · manual prompt + reset
        </summary>
        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
          <div className="flex flex-col gap-2">
            <label htmlFor="x2-prompt" className="text-sm font-medium">
              Continuity prompt
            </label>
            <textarea
              id="x2-prompt"
              value={promptDraft}
              onChange={(e) => setPromptDraft(e.target.value)}
              rows={7}
              className="w-full resize-y rounded-md border border-line bg-bg px-3 py-2 font-mono text-sm leading-relaxed text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            <div className="flex justify-between gap-3 text-xs">
              <span className="text-muted">
                Live playback overwrites this every event. Edit only when paused.
              </span>
              <span className={overLimit ? "text-danger" : "text-muted"}>
                {promptDraft.trim().length} / {X2_PROMPT_MAX_CHARS}
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <button
              type="button"
              className={`${buttonClass} w-full bg-accent text-accent-fg hover:opacity-90`}
              onClick={() => void handleTransform()}
              disabled={!ready || !published || busy !== null}
            >
              {busy === "prompt" ? "Sending…" : "Send prompt"}
            </button>
            <button
              type="button"
              className={`${buttonClass} w-full border border-line hover:bg-surface-2`}
              onClick={() => void handleReset()}
              disabled={!ready || busy !== null}
            >
              Reset generation
            </button>
            <dl className="mt-2 space-y-1 font-mono text-xs text-muted">
              <div className="flex justify-between gap-2">
                <dt>source</dt>
                <dd className="text-ink">{published ? "live" : "none"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>last prompt</dt>
                <dd className="max-w-[9rem] truncate text-ink">
                  {lastAccepted ? "accepted" : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>p90 latency</dt>
                <dd className="text-ink">
                  {latency.p90Ms !== null
                    ? `${(latency.p90Ms / 1000).toFixed(2)}s`
                    : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>ack</dt>
                <dd className="text-ink">
                  {latency.ackMs !== null ? `${latency.ackMs}ms` : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>samples</dt>
                <dd className="text-ink">{latency.sampleCount}</dd>
              </div>
            </dl>
          </div>
        </div>
      </details>
    </div>
  );
}
