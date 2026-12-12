import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  
    output: "standalone",
  cacheComponents: true,
  // tesseract.js starts a worker thread from its own files, so it must not be bundled.
  serverExternalPackages: ["tesseract.js"],
  // Files read at runtime by path, which the tracer cannot see: 2025 history and the OCR language model.
  outputFileTracingIncludes: {
    "/**": ["./data/orders_2025.csv", "./node_modules/@tesseract.js-data/eng/4.0.0/**"],
    // The OCR worker thread loads these itself. Without them invoice checks hang on Vercel
    // with "Cannot find module '..'". The list is tesseract.js and everything it depends on.
    "/api/documents/**": [
      "tesseract.js", "tesseract.js-core", "bmp-js", "idb-keyval", "is-url", "node-fetch", "whatwg-url", "tr46",
      "webidl-conversions", "opencollective-postinstall", "regenerator-runtime", "wasm-feature-detect", "zlibjs",
    ].map((name) => `./node_modules/${name}/**/*`),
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
