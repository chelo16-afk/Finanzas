import "server-only";
import { requireEnv } from "./env";
import { parseSse } from "./sse";
import type { LlmMessage } from "./prompt";
import type { ModelInfo } from "./types";

const baseUrl = () => process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";

type RawModel = {
  id: string;
  name: string;
  created: number;
  context_length: number;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { output_modalities?: string[] };
};

let cache: { at: number; models: ModelInfo[] } | null = null;

export async function listModels(): Promise<ModelInfo[]> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.models;
  const res = await fetch(`${baseUrl()}/models`, { cache: "no-store" });
  if (!res.ok) throw new Error(`OpenRouter no entregó el catálogo de modelos (${res.status}).`);
  const { data } = (await res.json()) as { data: RawModel[] };
  const models = data
    // Las variantes ":batch" son asíncronas: no sirven para chat en vivo.
    .filter((m) => !m.id.endsWith(":batch") && (m.architecture?.output_modalities?.includes("text") ?? true))
    .map((m) => ({
      id: m.id,
      name: m.name,
      created: m.created,
      contextLength: m.context_length,
      promptPrice: Number(m.pricing?.prompt ?? NaN),
      completionPrice: Number(m.pricing?.completion ?? NaN),
    }))
    // Sin precio fijo (routers con -1) no se puede aplicar un límite de gasto.
    .filter((m) => m.promptPrice >= 0 && m.completionPrice >= 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  cache = { at: Date.now(), models };
  return models;
}

export type Usage = { prompt_tokens: number; completion_tokens: number; cost?: number };

const STATUS_MESSAGES: Record<number, string> = {
  401: "La API key de OpenRouter no es válida.",
  402: "Tu cuenta de OpenRouter no tiene saldo suficiente.",
  429: "OpenRouter está limitando las solicitudes. Intenta en unos segundos.",
};

export class ProviderRejected extends Error {}

export async function* streamChat(input: {
  model: string;
  messages: LlmMessage[];
  maxTokens: number;
  signal: AbortSignal;
}): AsyncGenerator<{ text?: string; usage?: Usage }> {
  const res = await fetch(`${baseUrl()}/chat/completions`, {
    method: "POST",
    signal: input.signal,
    headers: { Authorization: `Bearer ${requireEnv("OPENROUTER_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: input.model,
      messages: input.messages,
      max_tokens: input.maxTokens,
      stream: true,
      usage: { include: true },
    }),
  });
  if (!res.ok || !res.body) {
    const detail = await res.json().then((j) => j?.error?.message as string | undefined).catch(() => undefined);
    // Rechazada antes de generar: no hay cobro.
    throw new ProviderRejected(STATUS_MESSAGES[res.status] ?? `OpenRouter respondió ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  for await (const event of parseSse(res.body)) {
    const e = event as { error?: { message?: string }; choices?: { delta?: { content?: string } }[]; usage?: Usage };
    if (e.error) throw new Error(e.error.message ?? "El proveedor interrumpió la respuesta.");
    const text = e.choices?.[0]?.delta?.content;
    if (text) yield { text };
    if (e.usage) yield { usage: e.usage };
  }
}
