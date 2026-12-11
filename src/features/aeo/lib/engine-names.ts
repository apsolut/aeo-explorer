/**
 * Plain product names for AI engines (DESIGN-SYSTEM.md §9 copy rules): people know
 * "ChatGPT", not "gpt-5.5". Unknown ids fall back to a tidied version of the id.
 */
export function engineName(model: string | null | undefined): string {
  const m = (model ?? "").toLowerCase();
  if (!m) return "Unknown engine";
  if (m.includes("perplexity") || m.includes("sonar")) return "Perplexity";
  if (m.includes("gpt") || m.includes("openai") || /^o\d/.test(m)) return "ChatGPT";
  if (m.includes("claude") || m.includes("anthropic")) return "Claude";
  if (m.includes("gemini") || m.includes("google")) return "Gemini";
  if (m.includes("grok") || m.includes("xai")) return "Grok";
  if (m.includes("llama") || m.includes("meta")) return "Meta AI";
  if (m.includes("mistral")) return "Mistral";
  if (m.includes("deepseek")) return "DeepSeek";
  return model
    ? model.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : "Unknown engine";
}
