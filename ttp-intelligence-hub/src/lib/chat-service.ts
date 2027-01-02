import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { effectiveLimit, LIMIT_MESSAGES, serverCaps } from "./limits";
import { estimateCost, estimateTokens, pickModelForFamily } from "./models";
import { listModels, ProviderRejected, streamChat, type Usage } from "./openrouter";
import { buildHistory, buildSystemPrompt, type LlmMessage } from "./prompt";
import { createAdminClient } from "./supabase/admin";
import type { Agent, ChatMessage, ConversationKind, ModelInfo, StreamEvent } from "./types";

export type ChatRequest = {
  conversationId?: string;
  agentId?: string | null;
  projectId?: string | null;
  content: string;
  models: string[];
  /** Modo Oficina: Jarvis reparte el trabajo entre los agentes. */
  office?: boolean;
};

export class ChatError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const MESSAGE_COLUMNS =
  "id,turn_id,role,content,model,status,error,prompt_tokens,completion_tokens,cost_usd,cost_estimated";

function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new ChatError(`${what}: ${result.error.message}`, 500);
  return result.data;
}

/** Valida la solicitud, guarda el turno del usuario y devuelve el trabajo de cada modelo. */
export async function prepareTurn(db: SupabaseClient, userId: string, req: ChatRequest) {
  const caps = serverCaps();
  let conversation: { id: string; kind: ConversationKind; agent_id: string | null; project_id: string | null } | null = null;
  if (req.conversationId) {
    conversation = check(
      await db.from("conversations").select("id,kind,agent_id,project_id").eq("id", req.conversationId).maybeSingle(),
      "No se pudo leer la conversación",
    );
    if (!conversation) throw new ChatError("La conversación no existe.", 404);
  }
  const agentId = req.office ? null : conversation ? conversation.agent_id : (req.agentId ?? null);
  const projectId = conversation ? conversation.project_id : (req.projectId ?? null);

  const agent = agentId
    ? check(await db.from("agents").select("*").eq("id", agentId).maybeSingle<Agent>(), "No se pudo leer el agente")
    : null;
  const project = projectId
    ? check(await db.from("projects").select("name,context").eq("id", projectId).maybeSingle(), "No se pudo leer el proyecto")
    : null;
  const context = check(await db.from("business_context").select("content").maybeSingle(), "No se pudo leer el contexto");
  const settings = check(
    await db.from("user_settings").select("default_model,daily_limit_usd,monthly_limit_usd").maybeSingle(),
    "No se pudo leer la configuración",
  );

  const catalog = await listModels();
  let requested = req.office ? [] : [...new Set(req.models.filter(Boolean))];
  if (req.office && conversation?.kind === "compare") throw new ChatError("Jarvis no trabaja en comparaciones.");
  if (requested.length === 0) {
    const fallback =
      agent?.model_id ??
      (agent ? pickModelForFamily(catalog, agent.model_family)?.id : (settings?.default_model ?? pickModelForFamily(catalog, "gpt")?.id));
    if (!fallback) throw new ChatError("No encontré un modelo para este agente. Elige uno en la lista.");
    requested = [fallback];
  }
  const kind: ConversationKind = conversation?.kind ?? (requested.length > 1 ? "compare" : "chat");
  if (kind === "chat" && requested.length > 1) throw new ChatError("Para comparar modelos crea una conversación nueva.");
  if (requested.length > caps.maxCompare) throw new ChatError(`Máximo ${caps.maxCompare} modelos a la vez.`);
  const models = requested.map((id) => {
    const m = catalog.find((c) => c.id === id);
    if (!m) throw new ChatError(`El modelo ${id} ya no está disponible. Elige otro.`);
    return m;
  });

  let conversationId = conversation?.id;
  if (!conversationId) {
    const title = req.content.replace(/\s+/g, " ").trim().slice(0, 80) || "Nueva conversación";
    const created = check(
      await db.from("conversations")
        .insert({ title, kind, models: requested, agent_id: agent?.id ?? null, project_id: projectId })
        .select("id").single(),
      "No se pudo crear la conversación",
    );
    conversationId = created!.id as string;
  }

  const history = check(
    await db.from("messages").select("turn_id,role,content,model,status")
      .eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(200),
    "No se pudo leer el historial",
  )!.reverse();

  const turnId = crypto.randomUUID();
  check(
    await db.from("messages").insert({ conversation_id: conversationId, turn_id: turnId, role: "user", content: req.content }),
    "No se pudo guardar tu mensaje",
  );
  check(
    await db.from("conversations").update({ updated_at: new Date().toISOString(), models: requested }).eq("id", conversationId),
    "No se pudo actualizar la conversación",
  );

  const system = buildSystemPrompt({ agent, businessContext: context?.content ?? "", project });
  const limits = {
    daily: effectiveLimit(settings?.daily_limit_usd, caps.dailyUsd),
    monthly: effectiveLimit(settings?.monthly_limit_usd, caps.monthlyUsd),
  };

  const jobs = models.map((model) => ({
    model,
    messages: [
      { role: "system", content: system },
      ...buildHistory(history, { model: model.id, kind }),
      { role: "user", content: req.content },
    ] as LlmMessage[],
  }));

  const office = req.office
    ? {
        order: req.content,
        agents: check(await db.from("agents").select("*").order("name"), "No se pudieron leer los agentes") as Agent[],
        history: buildHistory(history, { model: models[0].id, kind, maxChars: 20_000 }),
        businessContext: context?.content ?? "",
        project,
        catalog,
        model: models[0],
      }
    : null;

  return { db, userId, conversationId, turnId, jobs: office ? [] : jobs, limits, caps, office };
}

export type Turn = Awaited<ReturnType<typeof prepareTurn>>;

type Job = { model: ModelInfo; messages: LlmMessage[] };

/** Llama a un modelo y registra el costo pase lo que pase. No guarda el mensaje. */
export async function generate(turn: Turn, job: Job, onText: (text: string) => void, signal: AbortSignal) {
  const { model, messages } = job;
  const admin = createAdminClient();
  const promptEstimate = estimateTokens(messages.map((m) => m.content).join("\n"));

  let text = "";
  let usage: Usage | undefined;
  let status: ChatMessage["status"] = "complete";
  let error: string | null = null;
  let billable = true;
  let usageId: string | null = null;

  try {
    const reserved = await admin.rpc("reserve_usage", {
      p_user: turn.userId,
      p_conversation: turn.conversationId,
      p_model: model.id,
      p_estimate: estimateCost(model, promptEstimate, turn.caps.maxOutputTokens).toFixed(6),
      p_daily: turn.limits.daily,
      p_monthly: turn.limits.monthly,
      p_per_minute: turn.caps.perMinute,
    });
    if (reserved.error) {
      billable = false;
      const code = Object.keys(LIMIT_MESSAGES).find((k) => reserved.error.message.includes(k));
      throw new Error(code ? LIMIT_MESSAGES[code] : `No se pudo verificar el límite de gasto: ${reserved.error.message}`);
    }
    usageId = reserved.data as string;

    for await (const chunk of streamChat({ model: model.id, messages, maxTokens: turn.caps.maxOutputTokens, signal })) {
      if (chunk.text) {
        text += chunk.text;
        onText(chunk.text);
      }
      if (chunk.usage) usage = chunk.usage;
    }
    if (!text) {
      status = "error";
      error = "El modelo no devolvió texto. Puede haber agotado el límite de tokens de salida.";
    }
  } catch (e) {
    if (signal.aborted) status = "stopped";
    else {
      status = "error";
      error = (e as Error).message;
      if (e instanceof ProviderRejected) billable = false;
    }
  }

  const promptTokens = usage?.prompt_tokens ?? (billable ? promptEstimate : 0);
  const completionTokens = usage?.completion_tokens ?? (billable ? estimateTokens(text) : 0);
  const cost = usage?.cost ?? (billable ? estimateCost(model, promptTokens, completionTokens) : 0);
  const estimated = billable && usage?.cost === undefined;

  if (usageId) {
    const saved = await admin.from("usage_events").update({
      status: "done", cost_usd: cost.toFixed(6), prompt_tokens: promptTokens, completion_tokens: completionTokens, estimated,
    }).eq("id", usageId);
    if (saved.error) console.error("No se pudo cerrar el registro de consumo:", saved.error.message);
  }

  return {
    content: text, status, error, prompt_tokens: promptTokens, completion_tokens: completionTokens,
    cost_usd: Number(cost.toFixed(6)), cost_estimated: estimated, limited: !billable && !usageId,
  };
}

export type Generated = Awaited<ReturnType<typeof generate>>;

/** Guarda una respuesta en el historial y avisa al navegador. "label" es lo que se muestra como autor. */
export async function saveAnswer(turn: Turn, label: string, result: Generated, emit: (e: StreamEvent) => void) {
  const { limited: _limited, ...fields } = result;
  const row = { turn_id: turn.turnId, role: "assistant" as const, model: label, ...fields };
  const inserted = await turn.db.from("messages")
    .insert({ ...row, conversation_id: turn.conversationId }).select(MESSAGE_COLUMNS).single();
  if (inserted.error) {
    console.error("No se pudo guardar la respuesta:", inserted.error.message);
    emit({ type: "done", message: { ...row, id: crypto.randomUUID(), status: "error", error: "La respuesta no se pudo guardar en el historial." } });
    return;
  }
  emit({ type: "done", message: inserted.data as ChatMessage });
}

export async function runModel(turn: Turn, job: Job, emit: (e: StreamEvent) => void, signal: AbortSignal) {
  const id = job.model.id;
  const result = await generate(turn, job, (text) => emit({ type: "delta", model: id, text }), signal);
  await saveAnswer(turn, id, result, emit);
}
