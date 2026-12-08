import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

// GITHUB_PAGES=1 builds the marketing site only, as a static export served
// under /<repo>. GitHub Pages cannot run the API or set response headers.
const pages = process.env.GITHUB_PAGES === "1";
const pagesBasePath = process.env.PAGES_BASE_PATH ?? "/showup-score";

// Next.js injects inline bootstrap scripts, so script-src needs 'unsafe-inline'
// (nonces would force every page to render dynamically). The site renders no
// user content, and everything else is locked to this origin.
function buildCsp(extra: { script?: string[]; connect?: string[]; frame?: string[] } = {}): string {
  const list = (xs: string[] = []) => (xs.length ? ` ${xs.join(" ")}` : "");
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${list(extra.script)}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}${list(extra.connect)}`,
    ...(extra.frame ? [`frame-src${list(extra.frame)}`] : []),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const csp = buildCsp();

// The dashboard's Google sign-in (Firebase Auth popup) needs Google's auth
// script, the Identity Toolkit endpoints and the project's auth domain frame,
// and a popup that can talk back to its opener.
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
const authEmulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
const dashboardCsp = buildCsp({
  script: ["https://apis.google.com"],
  connect: ["https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com", ...(authEmulator ? [authEmulator] : [])],
  frame: [...(authDomain ? [`https://${authDomain}`] : []), ...(authEmulator ? [authEmulator] : [])],
});

export const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

export const dashboardHeaders = securityHeaders.map((h) =>
  h.key === "Content-Security-Policy" ? { ...h, value: dashboardCsp }
    : h.key === "Cross-Origin-Opener-Policy" ? { ...h, value: "same-origin-allow-popups" }
      : h);

const pagesConfig: NextConfig = {
  output: "export",
  basePath: pagesBasePath,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  // The Pages workflow strips app/api, which breaks the tests' imports.
  // CI type-checks the full tree separately.
  typescript: { ignoreBuildErrors: true },
};

const serverConfig: NextConfig = {
  output: "standalone",
  // Dev mode logs server action arguments by default, which would print
  // attendee identifiers typed into the dashboard.
  logging: { serverFunctions: false },
  poweredByHeader: false,
  serverExternalPackages: ["firebase-admin"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/dashboard/:path*", headers: dashboardHeaders },
    ];
  },
  // Keep the short paths from the original Go service working.
  async rewrites() {
    return [
      { source: "/v1/:path*", destination: "/api/v1/:path*" },
      { source: "/mcp", destination: "/api/mcp" },
      { source: "/healthz", destination: "/api/healthz" },
    ];
  },
};

export default pages ? pagesConfig : serverConfig;
