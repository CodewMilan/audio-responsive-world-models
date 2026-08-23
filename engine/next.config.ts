import { loadEnvConfig } from "@next/env";
import { networkInterfaces } from "os";
import path from "path";
import type { NextConfig } from "next";

// Hackathon convenience: a repo-root .env is enough.
loadEnvConfig(path.resolve(process.cwd(), ".."));

/** First non-internal IPv4 address — the one the phone must dial. */
function lanAddress(): string {
  for (const addrs of Object.values(networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (addr.family === "IPv4" && !addr.internal) return addr.address;
    }
  }
  return "0.0.0.0";
}

// The camera bridge is bundled by a webpack pass that cannot resolve node
// builtins, so the lookup happens here and is handed over via the env.
process.env.CAMERA_LAN_HOST ??= lanAddress();

const nextConfig: NextConfig = {
  serverExternalPackages: ["ws"],
  env: { CAMERA_LAN_HOST: process.env.CAMERA_LAN_HOST },
};

export default nextConfig;
