"use client";

import { X2Provider } from "@reactor-models/x2";

const TOKEN_CACHE_MS = 10 * 60 * 1000;
let cached: { jwt: string; fetchedAt: number } | null = null;

async function fetchToken(): Promise<string> {
  if (cached && Date.now() - cached.fetchedAt < TOKEN_CACHE_MS) {
    return cached.jwt;
  }
  const res = await fetch("/api/reactor/token", { cache: "no-store" });
  if (!res.ok) {
    cached = null;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Token fetch failed: ${res.status}`);
  }
  const { jwt } = (await res.json()) as { jwt: string };
  if (!jwt) throw new Error("Token route returned an empty jwt");
  cached = { jwt, fetchedAt: Date.now() };
  return jwt;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return <X2Provider getJwt={fetchToken}>{children}</X2Provider>;
}
