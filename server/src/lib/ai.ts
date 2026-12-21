/**
 * Minimal client for any OpenAI-compatible chat API (Groq, Cerebras, OpenRouter, Mistral, ...).
 * Switching provider is a config change: AI_BASE_URL, AI_API_KEY, AI_MODEL.
 */
export type JsonChat = (system: string, user: string) => Promise<unknown>;

export class AiError extends Error {}

export function openAiCompatibleChat(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
}): JsonChat {
  const url = `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  return async (system, user) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20_000);
    try {
      const res = await fetch(url, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify({
          model: opts.model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
      // Only the status is reported: the body may echo the request.
      if (!res.ok) throw new AiError(`AI provider answered HTTP ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new AiError("AI provider returned no content");
      try {
        return JSON.parse(content) as unknown;
      } catch {
        throw new AiError("AI provider returned invalid JSON");
      }
    } catch (err) {
      if (err instanceof AiError) throw err;
      throw new AiError(ctrl.signal.aborted ? "AI provider timed out" : "AI provider unreachable");
    } finally {
      clearTimeout(timer);
    }
  };
}
