import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  
    output: "standalone",
  cacheComponents: true,
  // tesseract.js starts a worker thread from its own files, so it must not be bundled.
  serverExternalPackages: ["tesseract.js"],
  // Files read at runtime by path, which the tracer cannot see: 2025 history and the OCR language model.
  outputFileTracingIncludes: {
    "/**": ["./data/orders_2025.csv", "./node_modules/@tesseract.js-data/eng/4.0.0/**"],
  },
  partialPrefetching: true,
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
