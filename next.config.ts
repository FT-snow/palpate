import type { NextConfig } from "next";

const cached = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];

const config: NextConfig = {
  headers: async () => [
    { source: "/models/:path*", headers: cached },
    { source: "/mediapipe/:path*", headers: cached },
  ],
};

export default config;
