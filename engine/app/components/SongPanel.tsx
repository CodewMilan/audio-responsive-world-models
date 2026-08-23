"use client";

import { useEffect, useRef, useState } from "react";
import type { DirectedScore } from "../lib/director/types";
import type { MusicalSummary, SongListEntry } from "../lib/music/types";

function formatSongLabel(id: string): string {
  return id.replace(/_/g, " ");
}

export function SongPanel({
  onDirected,
  onSongChange,
}: {
  onDirected?: (
    payload: { directed: DirectedScore; durationSec: number } | null,
  ) => void;
  onSongChange?: (songId: string) => void;
}) {
  const [songs, setSongs] = useState<SongListEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [summary, setSummary] = useState<MusicalSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [directed, setDirected] = useState<DirectedScore | null>(null);
  const [directing, setDirecting] = useState(false);
  const onDirectedRef = useRef(onDirected);
  const onSongChangeRef = useRef(onSongChange);
  onDirectedRef.current = onDirected;
  onSongChangeRef.current = onSongChange;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/songs");
        const body = (await res.json()) as {
          songs?: SongListEntry[];
          error?: string;
        };
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (cancelled) return;
        const list = body.songs ?? [];
        setSongs(list);
        const first = list[0]?.id ?? "";
        setSelectedId(first);
        if (list.length === 0) {
          setError("No precomputed summaries in fixtures/summaries.");
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to list songs");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/songs/${encodeURIComponent(selectedId)}/summary`,
        );
        const body = (await res.json()) as {
          summary?: MusicalSummary;
          error?: string;
        };
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (!cancelled) {
          setSummary(body.summary ?? null);
          setDirected(null);
          onDirectedRef.current?.(null);
          if (body.summary) onSongChangeRef.current?.(selectedId);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setSummary(null);
          setError(e instanceof Error ? e.message : "Failed to load summary");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  async function handleDirect() {
    if (!selectedId) return;
    setDirecting(true);
    setError(null);
    try {
      let res = await fetch("/api/director", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId: selectedId }),
      });
      for (let i = 0; i < 80 && res.status === 202; i++) {
        await new Promise((r) => setTimeout(r, 500));
        res = await fetch("/api/director", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ songId: selectedId }),
        });
      }
      const body = (await res.json().catch(() => ({}))) as Partial<DirectedScore> & {
        error?: string;
        status?: string;
      };
      if (res.status === 202) {
        throw new Error(
          "Director still pending — the LLM is slow (Gemini may be rate-limited). Try Direct again.",
        );
      }
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      if (!body?.score?.events || !Array.isArray(body.score.events)) {
        throw new Error("Director returned no score events");
      }
      const directed = body as DirectedScore;
      setDirected(directed);
      onDirectedRef.current?.(
        summary
          ? { directed, durationSec: summary.durationSec }
          : {
              directed,
              durationSec: directed.score.events.at(-1)?.time ?? 0,
            },
      );
    } catch (e) {
      setDirected(null);
      onDirectedRef.current?.(null);
      setError(e instanceof Error ? e.message : "Director failed");
    } finally {
      setDirecting(false);
    }
  }

  if (loading) {
    return (
      <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
        <div className="h-4 w-40 animate-pulse rounded bg-surface-2" />
        <div className="mt-4 h-16 animate-pulse rounded bg-surface-2" />
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
            Phase 2–3 · summary + director
          </p>
          <h2 className="mt-1 text-lg font-medium">Lookahead score</h2>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-56 flex-col gap-1">
            <label htmlFor="song-select" className="text-xs text-muted">
              Song
            </label>
            <select
              id="song-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-10 rounded-md border border-line bg-bg px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {songs.map((song) => (
                <option key={song.id} value={song.id}>
                  {formatSongLabel(song.songId)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void handleDirect()}
            disabled={!selectedId || directing}
            className="inline-flex h-10 items-center justify-center rounded-md bg-accent px-3 text-sm font-medium text-accent-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-40"
          >
            {directing ? "Directing…" : "Direct & play"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}

      {summary && (
        <div className="mt-4 flex flex-col gap-4">
          <p className="font-mono text-xs text-muted">
            {summary.bpm !== null ? `${Math.round(summary.bpm)} BPM` : "no beat grid"}{" "}
            · {summary.keyEstimate} · {summary.brightnessLabel} ·{" "}
            {summary.harmonicPercussiveBalance} · {summary.durationSec}s ·{" "}
            {summary.sections.length} sections · {summary.notableMoments.length}{" "}
            moments
          </p>

          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {summary.sections.map((section) => (
              <li
                key={`${section.start}-${section.label}`}
                className="rounded-md border border-line bg-bg px-3 py-2"
              >
                <p className="text-sm font-medium">{section.label}</p>
                <p className="font-mono text-xs text-muted">
                  {section.start.toFixed(1)}–{section.end.toFixed(1)}s ·{" "}
                  {section.trend} · {section.dominance}
                </p>
              </li>
            ))}
          </ol>

          <ul className="flex flex-wrap gap-2">
            {summary.notableMoments.map((moment) => (
              <li
                key={`${moment.time}-${moment.kind}`}
                className="rounded-full border border-line px-3 py-1 font-mono text-xs"
              >
                {moment.time}s {moment.kind} ({moment.strength})
              </li>
            ))}
          </ul>
        </div>
      )}

      {directed && (
        <div className="mt-6 border-t border-line pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">TransformationScore</h3>
            <p className="font-mono text-xs text-muted">
              {directed.source} · {directed.model}
            </p>
          </div>
          <p className="mt-2 text-sm">
            {directed.score.visualIdentity.style} ·{" "}
            {directed.score.visualIdentity.palette}.{" "}
            {directed.score.visualIdentity.worldBehavior}.
          </p>
          <ol className="mt-3 flex flex-wrap gap-2">
            {directed.score.events.map((event) => (
              <li
                key={`${event.time}-${event.type}`}
                className="rounded-full border border-line bg-bg px-3 py-1 font-mono text-xs"
              >
                {event.time}s {event.type} → {event.targetIntensity}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
