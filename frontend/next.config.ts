import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a minimal server bundle for the Docker image.
  // /api/* is forwarded to the backend by src/app/api/[...path]/route.ts,
  // so the browser only ever talks to this app's origin (no CORS anywhere).
  output: "standalone",

  // Files in public/ ship with max-age=0, so every visit asks for them again.
  async headers() {
    return [
      {
        // The tab icons: Next links them with a content hash in the query
        // (/icon.png?icon.<hash>.png), so a new icon is a new URL anyway.
        source: "/:icon(icon.png|apple-icon.png)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // The PWA icons keep fixed names (the manifest and installed apps point
        // at them), so cache for a week and refresh quietly in the background.
        source: "/icons/:file*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, stale-while-revalidate=2592000",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
