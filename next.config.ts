import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

function staticAssetOrigin(value: string | undefined) {
  if (!value) return undefined;

  const origin = URL.parse(value);
  if (!origin || origin.protocol !== "https:" || origin.username || origin.password
    || origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("AUTOQUEST_ASSET_ORIGIN must be an HTTPS origin without a path, query, credentials or fragment.");
  }
  return origin.origin;
}

export default function nextConfig(phase: string): NextConfig {
  return {
    poweredByHeader: false,
    assetPrefix: phase === PHASE_DEVELOPMENT_SERVER ? undefined : staticAssetOrigin(process.env.AUTOQUEST_ASSET_ORIGIN),
  };
}
