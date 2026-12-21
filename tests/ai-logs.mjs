// node --experimental-strip-types tests/ai-logs.mjs (Node 22.12+)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { providers, complete, apiBase } from "../extension/providers.ts";
import { traceEntry } from "../extension/trace.ts";

const originalFetch = globalThis.fetch;
try {
  for (const [provider, { base, model }] of Object.entries(providers)) {
    const profile = {
      provider,
      base: base || "http://127.0.0.1:11434/v1/",
      model: model || "fixture",
    };
    let last;
    const claude = provider === "anthropic";
    globalThis.fetch = async (url, options) => {
      last = { url, ...options };
      return Response.json(
        claude
          ? {
              content: [
                { type: "thinking", thinking: "omit" },
                { type: "text", text: "answer" },
              ],
            }
          : { choices: [{ message: { content: "answer" } }] },
      );
    };
    const key = provider === "compatible" ? "" : "test-secret";
    assert.equal(await complete(profile, key, "input"), "answer");
    assert.equal(
      last.url,
      apiBase(profile.base) + (claude ? "/messages" : "/chat/completions"),
    );
    assert.equal(last.redirect, "error");
    assert.equal(
      last.headers.Authorization,
      claude || !key ? undefined : "Bearer test-secret",
    );
    if (claude) assert.equal(last.headers["x-api-key"], key);
    const body = JSON.parse(last.body);
    assert.equal(body.model, profile.model);
    assert.deepEqual(body.messages, [{ role: "user", content: "input" }]);
  }
  globalThis.fetch = async () => new Response("test-secret", { status: 401 });
  await assert.rejects(
    complete(
      { provider: "openai", ...providers.openai },
      "test-secret",
      "hello",
    ),
    (err) =>
      err.message.includes("401") && !err.message.includes("test-secret"),
  );
  for (const bad of [
    "http://example.org",
    "https://user:pass@example.org",
    "https://example.org/v1?key=test",
  ]) {
    assert.throws(() => apiBase(bad));
  }
} finally {
  globalThis.fetch = originalFetch;
}

const engine =
  "./dist/better-git-graph" + (process.platform === "win32" ? ".exe" : "");
function traced(request) {
  const result = spawnSync(engine, [], {
    input: JSON.stringify(request),
    encoding: "utf8",
    env: { ...process.env, BETTER_GIT_GRAPH_TRACE: "1" },
  });
  const events = result.stderr
    .split("\n")
    .filter((line) => line.startsWith("BGG_TRACE "))
    .map((line) => traceEntry(line.slice(10), "#1 log", process.cwd()));
  return { result, events };
}
const filters = {
  query: "private search",
  author: "private@example.org",
  branch: "",
  days: 0,
  path: "src/",
};
const { result, events } = traced({ method: "log", filters, limit: 5 });
assert.equal(result.status, 0);
assert.ok(
  events.some(
    (e) =>
      e.command.startsWith("git log ") &&
      e.command.includes("--max-count=6") &&
      e.command.includes("src/"),
  ),
);
assert.ok(events.every((e) => e.duration >= 0 && e.exit === 0));
assert.doesNotMatch(result.stderr, /private search|private@example/);
const failure = traced({ method: "detail", hash: "0".repeat(40), parent: 0 });
assert.notEqual(failure.result.status, 0);
assert.ok(
  failure.events.some((e) => e.exit !== 0 && e.command.startsWith("git show ")),
);
console.log("AI adapters and Git trace checks passed.");
