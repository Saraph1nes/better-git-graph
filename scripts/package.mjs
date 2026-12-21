import { createVSIX } from "@vscode/vsce";
const target = process.platform + "-" + process.arch;
await createVSIX({
  target,
  dependencies: false,
  packagePath: "git-railmap-" + target + ".vsix",
});
