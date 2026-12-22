import { build } from "vite";
import { build as bundle } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

await mkdir("dist", { recursive: true });
const bin = process.platform === "win32" ? "better-git-graph.exe" : "better-git-graph";
const releaseDir = join(
  process.env.CARGO_TARGET_DIR || "target",
  process.env.CARGO_BUILD_TARGET || "",
  "release",
);
await copyFile(join(releaseDir, bin), join("dist", bin));
await bundle({
  entryPoints: ["extension/index.ts"],
  bundle: true,
  platform: "node",
  outfile: "dist/extension.cjs",
  external: ["vscode"],
  target: "node20",
});
await build({
  build: {
    outDir: "dist/web",
    emptyOutDir: true,
    rollupOptions: {
      input: "webview/index.tsx",
      output: { entryFileNames: "app.js", assetFileNames: "app[extname]" },
    },
  },
});
