import type { ModelFamily, ModelInfo } from "./types";

export const FAMILY_LABELS: Record<ModelFamily, string> = {
  gpt: "GPT (OpenAI)",
  claude: "Claude (Anthropic)",
  grok: "Grok (xAI)",
  gemini: "Gemini (Google)",
  deepseek: "DeepSeek",
};

// "preferred" elige la línea principal de cada proveedor; si el proveedor cambia de nombres,
// se usa cualquier modelo de su prefijo que no sea una variante especial.
const FAMILIES: Record<ModelFamily, { prefix: string; preferred: RegExp }> = {
  gpt: { prefix: "openai/", preferred: /^openai\/gpt-\d+(\.\d+)?$/ },
  claude: { prefix: "anthropic/", preferred: /^anthropic\/claude-sonnet-[\d.]+$/ },
  grok: { prefix: "x-ai/", preferred: /^x-ai\/grok-\d+(\.\d+)?$/ },
  gemini: { prefix: "google/", preferred: /^google\/gemini-[\d.]+-pro(-preview)?$/ },
  deepseek: { prefix: "deepseek/", preferred: /^deepseek\/deepseek-(chat|v)[-\w.]*$/ },
};

const VARIANT = /(:|mini|nano|lite|image|audio|search|vision|codex|guard|oss|gemma|embed|-pro$)/;

export function pickModelForFamily(models: ModelInfo[], family: ModelFamily): ModelInfo | undefined {
  const { prefix, preferred } = FAMILIES[family];
  const newest = (list: ModelInfo[]) => [...list].sort((a, b) => b.created - a.created)[0];
  const own = models.filter((m) => m.id.startsWith(prefix));
  return newest(own.filter((m) => preferred.test(m.id))) ?? newest(own.filter((m) => !VARIANT.test(m.id)));
}

/** Aproximación conservadora (en español ~3.5 caracteres por token). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3);

export const estimateCost = (m: ModelInfo, promptTokens: number, completionTokens: number) =>
  promptTokens * m.promptPrice + completionTokens * m.completionPrice;
