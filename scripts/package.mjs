import { createVSIX } from "@vscode/vsce";
import { execFileSync } from "node:child_process";

// The macOS binary can be cross-compiled, so Node's architecture may differ.
function packageTarget() {
  if (process.platform !== "darwin") return process.platform + "-" + process.arch;
  const arch = execFileSync("lipo", ["-archs", "dist/better-git-graph"], {
    encoding: "utf8",
  }).trim();
  if (arch === "x86_64") return "darwin-x64";
  if (arch === "arm64") return "darwin-arm64";
  throw new Error(`Unsupported macOS binary architecture: ${arch}`);
}

const target = packageTarget();
await createVSIX({
  target,
  dependencies: false,
  packagePath: "better-git-graph-" + target + ".vsix",
});
