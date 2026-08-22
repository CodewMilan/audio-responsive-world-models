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
  const [published, setPublished] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [outputSize, setOutputSize] = useState<string | null>(null);
  const [lastAccepted, setLastAccepted] = useState<string | null>(null);
  const [blankOutput, setBlankOutput] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const cameraRef = useRef<CameraHandle | null>(null);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const lastSentRef = useRef<string | null>(null);
  const backlogArmedRef = useRef(false);
  const publishRef = useRef(publish);
  const setKeepBacklogRef = useRef(setKeepBacklog);
  publishRef.current = publish;
  setKeepBacklogRef.current = setKeepBacklog;

  const ready = status === "ready";

  useX2CommandError((m) => {
    setCommandError(`${m.command} rejected: ${m.reason}`);
  });

  useX2PromptAccepted((m) => {
    setLastAccepted(m.prompt);
    setCommandError(null);
    setNote("Prompt accepted — applies on the next block.");
  });

  useX2GenerationStarted((m) => {
    setGenerating(true);
    setBlankOutput(false);
    setOutputSize(`${m.width}×${m.height}`);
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
      const handle = await acquireLaptopCamera();
      cameraRef.current = handle;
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
    setPublished(false);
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
      await setPrompt({ prompt: next });
      lastSentRef.current = next;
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

  const overLimit = promptDraft.trim().length > X2_PROMPT_MAX_CHARS;
  const tone = STATUS_TONE[status] ?? STATUS_TONE.disconnected;

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
            Phase 1–3 · X2 live + director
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

      <SongPanel />

      <section className="grid gap-4 lg:grid-cols-2">
        <figure className="overflow-hidden rounded-lg border border-line bg-surface">
          <figcaption className="flex items-center justify-between border-b border-line px-4 py-2 font-mono text-xs uppercase tracking-wider text-muted">
            <span>Source</span>
            <span>{cameraOn ? (published ? "published" : "local") : "off"}</span>
          </figcaption>
          <div className="relative aspect-video bg-bg">
            <video
              ref={previewRef}
              className="h-full w-full object-cover"
              playsInline
              muted
              autoPlay
            />
            {!cameraOn && (
              <div className="absolute inset-0 flex items-center justify-center bg-bg/90 p-6 text-center text-sm text-muted">
                Enable the laptop camera. Ray-Ban replaces this in Phase 6.
              </div>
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
          {!cameraOn ? (
            <button
              type="button"
              className={`${buttonClass} w-full bg-surface-2 hover:bg-line`}
              onClick={() => void enableCamera()}
              disabled={busy !== null}
            >
              {busy === "camera" ? "Requesting…" : "Enable camera"}
            </button>
          ) : (
            <button
              type="button"
              className={`${buttonClass} w-full border border-line hover:bg-surface-2`}
              onClick={() => void stopCamera()}
              disabled={busy !== null}
            >
              Stop camera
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
          </dl>
        </div>
      </section>
    </div>
  );
}
