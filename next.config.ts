import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // WhatsApp exports of long chats can be several MB
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  partialPrefetching: true,
  // The mock detector and "Try it with a sample chat" read these files at runtime
  outputFileTracingIncludes: { "/**": ["./fixtures/**"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
