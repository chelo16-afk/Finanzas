import type { ModelFamily, ModelInfo } from "./types";

export const FAMILY_LABELS: Record<ModelFamily, string> = {
  gpt: "GPT (OpenAI)",
  claude: "Claude (Anthropic)",
  grok: "Grok (xAI)",
  gemini: "Gemini (Google)",
  deepseek: "DeepSeek",
};

// "alias" es el identificador de OpenRouter que siempre redirige al modelo vigente de esa línea.
// Si desaparece, se usa el modelo más reciente del proveedor que no sea una variante especial.
const FAMILIES: Record<ModelFamily, { alias: string; prefix: string }> = {
  gpt: { alias: "~openai/gpt-sol-latest", prefix: "openai/" },
  claude: { alias: "~anthropic/claude-sonnet-latest", prefix: "anthropic/" },
  grok: { alias: "~x-ai/grok-latest", prefix: "x-ai/" },
  gemini: { alias: "~google/gemini-pro-latest", prefix: "google/" },
  deepseek: { alias: "~deepseek/deepseek-pro-latest", prefix: "deepseek/" },
};

const VARIANT = /(:|mini|nano|lite|image|audio|search|vision|codex|cyber|guard|oss|gemma|embed|-pro$)/;

export function pickModelForFamily(models: ModelInfo[], family: ModelFamily): ModelInfo | undefined {
  const { alias, prefix } = FAMILIES[family];
  return (
    models.find((m) => m.id === alias) ??
    models.filter((m) => m.id.startsWith(prefix) && !VARIANT.test(m.id)).sort((a, b) => b.created - a.created)[0]
  );
}

/** Aproximación conservadora (en español ~3.5 caracteres por token). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3);

export const estimateCost = (m: ModelInfo, promptTokens: number, completionTokens: number) =>
  promptTokens * m.promptPrice + completionTokens * m.completionPrice;
