import type { NextConfig } from "next";

const securityHeaders = [
  // Forbid embedding the app in other sites (clickjacking on admin actions).
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  poweredByHeader: false,
  // soustredeni.tkkoskovi.cz leads to the camps. On to the hall's address, so
  // that people who are signed in there stay signed in.
  async redirects() {
    const has = [{ type: "host" as const, value: "soustredeni.tkkoskovi.cz" }];

    return [
      { destination: "https://sal.tkkoskovi.cz/soustredeni", has, permanent: false, source: "/" },
      { destination: "https://sal.tkkoskovi.cz/:path*", has, permanent: false, source: "/:path*" },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must never be cached, or phones keep an old one.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
