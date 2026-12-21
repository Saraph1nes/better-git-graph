export const providers = {
  openai: {
    label: "OpenAI",
    base: "https://api.openai.com/v1",
    model: "gpt-6.1-terra",
  },
  anthropic: {
    label: "Anthropic Claude",
    base: "https://api.anthropic.com/v1",
    model: "claude-haiku-4-5-20251001",
  },
  gemini: {
    label: "Google Gemini",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-helium",
  },
  deepseek: {
    label: "DeepSeek",
    base: "https://api.deepseek.com",
    model: "deepseek-flash",
  },
  compatible: { label: "OpenAI-compatible", base: "", model: "" },
};
export type Provider = keyof typeof providers;
export type Profile = { provider: Provider; base: string; model: string };

export function apiBase(value: string) {
  let uri: URL;
  try {
    uri = new URL(value.trim());
  } catch {
    throw Error("Enter a valid API base URL.");
  }
  if (uri.username || uri.password || uri.search || uri.hash)
    throw Error(
      "Enter a base URL without credentials, query parameters or fragments.",
    );
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname);
  if (uri.protocol !== "https:" && !(local && uri.protocol === "http:"))
    throw Error("Use HTTPS or an HTTP loopback address.");
  return uri.href.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}

export async function complete(profile: Profile, key: string, prompt: string) {
  const { provider, model } = profile;
  const base = apiBase(profile.base);
  if (provider !== "compatible" && base !== providers[provider].base)
    throw Error("Unexpected endpoint. Configure the provider again.");
  const claude = provider === "anthropic";
  const url = base + (claude ? "/messages" : "/chat/completions");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (claude) {
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  } else if (key) headers.Authorization = "Bearer " + key;
  const timeout = AbortSignal.timeout(45000);
  let response: Response;
  let result;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      signal: timeout,
      redirect: "error",
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        ...(claude ? { max_tokens: 1024 } : {}),
      }),
    });
    if (response.ok) result = await response.json();
    else await response.body?.cancel();
  } catch {
    throw Error(
      timeout.aborted
        ? "AI request timed out."
        : "AI request failed. Check the endpoint, connection and response format.",
    );
  }
  // Never forward a raw API error. Gateways can echo credentials and input.
  if (!response.ok) {
    const hint =
      (
        {
          401: "Check the API key.",
          403: "Check the API key and model access.",
          404: "Check the model and base URL.",
          429: "Check quota or retry later.",
        } as Record<number, string>
      )[response.status] ?? "Check model availability and API configuration.";
    throw Error("HTTP " + response.status + ". " + hint);
  }
  const answer =
    claude && Array.isArray(result?.content)
      ? result.content
          .filter((b: { type: string }) => b?.type === "text")
          .map((b: { text: string }) => b.text)
          .join("\n")
      : result?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim())
    throw Error("The model returned no explanation. Try another model.");
  return answer.trim();
}
