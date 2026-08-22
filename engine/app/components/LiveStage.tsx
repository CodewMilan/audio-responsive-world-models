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
import type { DirectedScore } from "../lib/director/types";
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
  const [runtimeNote, setRuntimeNote] = useState("Direct a song, then play the score.");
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
  const clockRef = useRef(new MusicClock());
  const schedulerRef = useRef<PromptScheduler | null>(null);
  const telemetryRef = useRef(new LatencyTelemetry());
  const playingRef = useRef(false);
  publishRef.current = publish;
  setKeepBacklogRef.current = setKeepBacklog;
  setPromptRef.current = setPrompt;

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

  function handleDirected(
    payload: { directed: DirectedScore; durationSec: number } | null,
  ) {
    clockRef.current.reset();
    playingRef.current = false;
    setPlaying(false);
    setSongTime(0);
    if (!payload) {
      schedulerRef.current = null;
      setDirected(null);
      setRuntimeNote("Direct a song, then play the score.");
      return;
    }
    setDirected(payload.directed);
    setDurationSec(payload.durationSec);
    const lookaheadMs = telemetryRef.current.snapshot().lookaheadMs;
    schedulerRef.current = new PromptScheduler(payload.directed.score, lookaheadMs);
    const opening = schedulerRef.current.tick(0);
    setPromptDraft(opening.prompt);
    lastSentRef.current = null;
    setRuntimeNote(
      `Score ready · ${payload.directed.score.events.length} events · lookahead ${telemetryRef.current.snapshot().lookaheadMs}ms`,
    );
  }

  async function applyScheduledPrompt(prompt: string) {
    if (!readyRef.current || !publishedRef.current) {
      setPromptDraft(prompt);
      return;
    }
    if (!shouldSendPrompt(lastSentRef.current, prompt)) return;
    setPromptDraft(prompt);
    try {
      telemetryRef.current.markPromptSent();
      await setPromptRef.current({ prompt });
      lastSentRef.current = clampPrompt(prompt);
      refreshLatency();
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "Scheduled setPrompt failed");
    }
  }

  function togglePlayback() {
    if (!schedulerRef.current) return;
    if (playingRef.current) {
      clockRef.current.pause();
      playingRef.current = false;
      setPlaying(false);
      setRuntimeNote("Score paused.");
      return;
    }
    clockRef.current.play();
    playingRef.current = true;
    setPlaying(true);
    setRuntimeNote(
      `Score playing — prompts fire with ${(telemetryRef.current.snapshot().lookaheadMs / 1000).toFixed(1)}s lookahead.`,
    );
  }

  function restartScore() {
    clockRef.current.reset();
    playingRef.current = false;
    setPlaying(false);
    setSongTime(0);
    lastSentRef.current = null;
    const opening = schedulerRef.current?.seek(0);
    if (opening) {
      setPromptDraft(opening.prompt);
      void applyScheduledPrompt(opening.prompt);
    }
    setRuntimeNote("Score reset to 0s.");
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
    let frame = 0;
    const loop = () => {
      if (playingRef.current && schedulerRef.current) {
        const t = clockRef.current.now();
        if (t >= durationSec) {
          clockRef.current.pause();
          clockRef.current.seek(durationSec);
          playingRef.current = false;
          setPlaying(false);
          setSongTime(durationSec);
          setRuntimeNote("Score finished.");
        } else {
          const tick = schedulerRef.current.tick(t);
          setSongTime(t);
          if (tick.shouldSend) void applyScheduledPrompt(tick.prompt);
          else setPromptDraft(tick.prompt);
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

      <SongPanel onDirected={handleDirected} />

      <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
              Phase 7 · lookahead + peaks
            </p>
            <h2 className="mt-1 text-lg font-medium">Score playback</h2>
            <p className="mt-1 text-sm text-muted">{runtimeNote}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${buttonClass} bg-accent text-accent-fg hover:opacity-90`}
              onClick={togglePlayback}
              disabled={!directed}
            >
              {playing ? "Pause score" : "Play score"}
            </button>
            <button
              type="button"
              className={`${buttonClass} border border-line hover:bg-surface-2`}
              onClick={restartScore}
              disabled={!directed}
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
          </div>
        </div>
        <p className="mt-4 font-mono text-xs text-muted">
          t={songTime.toFixed(2)}s / {durationSec}s · lookahead{" "}
          {(latency.lookaheadMs / 1000).toFixed(1)}s
          {directed
            ? ` · next ${directed.score.events.find((e) => e.time > songTime + latency.lookaheadMs / 1000)?.time ?? "—"}s`
            : ""}
          {latency.p90Ms !== null
            ? ` · p90 ${(latency.p90Ms / 1000).toFixed(2)}s`
            : " · p90 —"}
          {latency.ackMs !== null ? ` · ack ${latency.ackMs}ms` : ""}
          {latency.sampleCount > 0 ? ` · n=${latency.sampleCount}` : ""}
        </p>
      </section>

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

      <section className="grid gap-6 rounded-lg border border-line bg-surface p-4 md:grid-cols-[minmax(0,1fr)_240px] md:p-6">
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
              Four layers: invariants, current scene, delta, target. Max{" "}
              {X2_PROMPT_MAX_CHARS} characters.
            </span>
            <span className={overLimit ? "text-danger" : "text-muted"}>
              {promptDraft.trim().length} / {X2_PROMPT_MAX_CHARS}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">Session</p>
          {cameraSource === "off" ? (
            <>
              <button
                type="button"
                className={`${buttonClass} w-full bg-surface-2 hover:bg-line`}
                onClick={() => void enableCamera()}
                disabled={busy !== null}
              >
                {busy === "camera" ? "Requesting…" : "Enable laptop camera"}
              </button>
              <button
                type="button"
                className={`${buttonClass} w-full bg-accent text-accent-fg hover:opacity-90`}
                onClick={() => void enableGlasses()}
                disabled={busy !== null}
              >
                {busy === "glasses" ? "Connecting…" : "Enable glasses"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`${buttonClass} w-full border border-line hover:bg-surface-2`}
              onClick={() => void stopCamera()}
              disabled={busy !== null}
            >
              Stop {cameraSource === "glasses" ? "glasses" : "camera"}
            </button>
          )}
          <button
            type="button"
            className={`${buttonClass} w-full bg-accent text-accent-fg hover:opacity-90`}
            onClick={() => void handleTransform()}
            disabled={!ready || !published || busy !== null}
          >
            {busy === "prompt" ? "Sending…" : "Transform"}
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
              <dt>keep_backlog</dt>
              <dd className="text-ink">false</dd>
            </div>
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
              <dt>lookahead</dt>
              <dd className="text-ink">{(latency.lookaheadMs / 1000).toFixed(1)}s</dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
