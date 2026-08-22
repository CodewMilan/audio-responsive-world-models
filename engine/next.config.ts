import { loadEnvConfig } from "@next/env";
import path from "node:path";
import type { NextConfig } from "next";

// Hackathon convenience: a repo-root .env is enough.
loadEnvConfig(path.resolve(process.cwd(), ".."));

const nextConfig: NextConfig = {
  serverExternalPackages: ["ws"],
  // instrumentation.ts starts the camera WebSocket ingest on :3001.
};

export default nextConfig;
