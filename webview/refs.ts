export type RefKind = "head" | "local" | "remote" | "tag";
export type RefLabel = {
  key: string;
  name: string;
  kind: RefKind;
  title: string;
};

export function remoteNames(branches: string[] = []) {
  return [
    ...new Set(
      branches
        .filter((branch) => branch.startsWith("refs/remotes/"))
        .map((branch) => branch.slice("refs/remotes/".length).split("/")[0])
        .filter(Boolean),
    ),
  ];
}

function kindOf(name: string, remotes: string[]): RefKind {
  if (
    remotes.some((remote) => name === remote || name.startsWith(remote + "/")) ||
    (!remotes.length && name.startsWith("origin/"))
  )
    return "remote";
  return "local";
}

export function parseRefs(refs: string, remotes: string[] = []): RefLabel[] {
  const labels: RefLabel[] = [];
  for (const raw of refs.split(", ").filter(Boolean)) {
    if (raw === "HEAD" || raw.startsWith("HEAD -> ")) {
      labels.push({ key: "HEAD", name: "HEAD", kind: "head", title: raw });
      if (raw.startsWith("HEAD -> ")) {
        const branch = raw.slice("HEAD -> ".length);
        labels.push({
          key: branch,
          name: branch,
          kind: kindOf(branch, remotes),
          title: branch,
        });
      }
      continue;
    }
    if (raw.startsWith("tag: ")) {
      const name = raw.slice("tag: ".length);
      labels.push({ key: raw, name, kind: "tag", title: raw });
      continue;
    }
    // Remote HEAD is a symbolic pointer, not a distinct branch label.
    if (raw.endsWith("/HEAD")) continue;
    labels.push({
      key: raw,
      name: raw,
      kind: kindOf(raw, remotes),
      title: raw,
    });
  }
  return labels;
}
