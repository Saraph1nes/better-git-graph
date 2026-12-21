import { createVSIX } from "@vscode/vsce";
const target = process.platform + "-" + process.arch;
await createVSIX({
  target,
  dependencies: false,
  packagePath: "better-git-graph-" + target + ".vsix",
});
