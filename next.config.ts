import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Files read from disk at request time: the share poster's fonts, and the Spell Am dictionary.
  outputFileTracingIncludes: {
    "/room/[roomId]/poster": ["./assets/fonts/*.ttf"],
    // An invite's link preview.
    "/i/[code]/card": ["./assets/fonts/*.ttf"],
    "/api/sessions/[id]/move": ["./assets/words/*.txt"],
    // Ọ̀rọ̀ of the Day checks guesses against the same dictionary (server action on this page).
    "/solo/[game]": ["./assets/words/*.txt"],
    "/admin/words": ["./assets/words/*.txt"],
  },
  // We never use next/image, so its resizing service is off: nobody can run up its bill.
  images: { unoptimized: true },
  async headers() {
    return [
      // The service worker must always be revalidated so updates roll out promptly.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      // Font files are versioned by name (-v1), so they can be cached forever.
      { source: "/fonts/:file*.woff2", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Nobody can load Amah inside their own page to trick taps (clickjacking).
          { key: "X-Frame-Options", value: "DENY" },
          // The Content-Security-Policy is set per request: src/lib/csp.ts.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;