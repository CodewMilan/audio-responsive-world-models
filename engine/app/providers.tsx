"use client";

import { X2Provider } from "@reactor-models/x2";

async function fetchToken(): Promise<string> {
  const res = await fetch("/api/reactor/token");
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Token fetch failed: ${res.status}`);
  }
  const { jwt } = (await res.json()) as { jwt: string };
  return jwt;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return <X2Provider getJwt={fetchToken}>{children}</X2Provider>;
}
