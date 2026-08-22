"use client";

import { useEffect, useState } from "react";
import type { MusicalSummary, SongListEntry } from "../lib/music/types";

function formatSongLabel(id: string): string {
  return id.replace(/_/g, " ");
}

export function SongPanel() {
  const [songs, setSongs] = useState<SongListEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [summary, setSummary] = useState<MusicalSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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
        setSelectedId(list[0]?.id ?? "");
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
            Phase 2 · MusicalSummary
          </p>
          <h2 className="mt-1 text-lg font-medium">Lookahead score</h2>
        </div>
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
    </section>
  );
}
