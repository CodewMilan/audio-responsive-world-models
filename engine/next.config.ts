import { loadEnvConfig } from "@next/env";
import path from "path";
import type { NextConfig } from "next";

// Hackathon convenience: a repo-root .env is enough.
loadEnvConfig(path.resolve(process.cwd(), ".."));

const nextConfig: NextConfig = {
  serverExternalPackages: ["ws"],
};

export default nextConfig;
