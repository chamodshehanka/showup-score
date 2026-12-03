import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["firebase-admin"],
  // Keep the short paths from the original Go service working.
  async rewrites() {
    return [
      { source: "/v1/:path*", destination: "/api/v1/:path*" },
      { source: "/mcp", destination: "/api/mcp" },
      { source: "/healthz", destination: "/api/healthz" },
    ];
  },
};

export default nextConfig;
