// Bundles src/vercel.ts (+ the TypeScript workspace package @medibox/shared) into api/index.js for Vercel.
import { build } from "esbuild";

await build({
  entryPoints: ["src/vercel.ts"],
  outfile: "api/index.js",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  sourcemap: false,
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  external: ["mongodb-memory-server", "kerberos", "@mongodb-js/zstd", "@aws-sdk/credential-providers", "gcp-metadata", "snappy", "socks", "aws4", "mongodb-client-encryption"],
  logLevel: "info",
});
