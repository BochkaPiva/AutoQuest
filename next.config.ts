import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { isMadzoneProduction, productionOrigin, recoveryHosts } from "./src/lib/config";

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
    // Both aliases serve the same deployment. Keep HTML, RPCs and private media on the user's origin.
    assetPrefix: phase === PHASE_DEVELOPMENT_SERVER ? undefined : staticAssetOrigin(
      process.env.AUTOQUEST_ASSET_ORIGIN ?? (isMadzoneProduction() ? `https://${recoveryHosts[0]}` : undefined)),
    async headers() {
      return [{
        source: "/mini-app/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org" }],
      }];
    },
    async redirects() {
      if (!isMadzoneProduction()) return [];
      return [{
        source: "/:path*",
        has: [{ type: "host", value: "(?:www\\.madzonegame\\.ru|[a-z0-9-]+\\.vercel\\.app)" }],
        missing: recoveryHosts.map((host) => ({ type: "host", value: host.replaceAll(".", "\\.") })),
        destination: `${productionOrigin}/:path*`,
        permanent: true,
      }];
    },
  };
}
