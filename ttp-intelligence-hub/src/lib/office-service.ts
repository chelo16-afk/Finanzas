import "server-only";
import { generate, saveAnswer, type Turn } from "./chat-service";
import { pickModelForFamily } from "./models";
import { JARVIS, parsePlan, planSummary, plannerPrompt, REPORT_PROMPT, teamWork } from "./office";
import { buildSystemPrompt, type LlmMessage } from "./prompt";
import type { ModelInfo, StreamEvent } from "./types";

/** Jarvis planea, cada especialista trabaja en orden y Jarvis reporta. Como máximo 5 llamadas. */
export async function runOffice(turn: Turn, emit: (e: StreamEvent) => void, signal: AbortSignal) {
  const office = turn.office!;
  const { agents, businessContext, project, history, order, model: jarvisModel } = office;
  const context = (base: string) => [base, buildSystemPrompt({ businessContext, project })].join("\n\n");

  async function step(label: string, model: ModelInfo, messages: LlmMessage[]) {
    const name = `${label} · ${model.id}`;
    emit({ type: "step", model: name });
    const result = await generate(turn, { model, messages }, (text) => emit({ type: "delta", model: name, text }), signal);
    await saveAnswer(turn, name, result, emit);
    return result;
  }

  // 1. Plan: el JSON no se muestra; se guarda un resumen legible.
  const planLabel = `${JARVIS} · plan · ${jarvisModel.id}`;
  emit({ type: "step", model: planLabel });
  const plan = await generate(
    turn,
    { model: jarvisModel, messages: [{ role: "system", content: context(plannerPrompt(agents)) }, ...history, { role: "user", content: order }] },
    () => {},
    signal,
  );
  const tasks = plan.status === "complete" ? parsePlan(plan.content, agents.map((a) => a.name)) : null;
  await saveAnswer(turn, planLabel, {
    ...plan,
    content: tasks ? planSummary(tasks) || "Esto lo contesto yo." : "",
    status: tasks ? "complete" : plan.status === "complete" ? "error" : plan.status,
    error: tasks ? null : (plan.error ?? "No pude armar el plan. Vuelve a enviar la orden."),
  }, emit);
  if (!tasks) return;

  // 2. Especialistas, en orden.
  const done: { agent: string; text: string }[] = [];
  for (const t of tasks) {
    if (signal.aborted) return;
    const agent = agents.find((a) => a.name === t.agent)!;
    const model = agent.model_id
      ? office.catalog.find((m) => m.id === agent.model_id)
      : pickModelForFamily(office.catalog, agent.model_family);
    const result = await step(agent.name, model ?? jarvisModel, [
      { role: "system", content: buildSystemPrompt({ agent, businessContext, project }) },
      { role: "user", content: [`Orden del jefe: ${order}`, teamWork(done), `Tu encargo: ${t.task}`].filter(Boolean).join("\n\n") },
    ]);
    if (result.limited) return; // límite de gasto: no seguir intentando
    if (result.status === "complete") done.push({ agent: agent.name, text: result.content });
  }
  if (signal.aborted) return;

  // 3. Reporte. Es la respuesta que queda como memoria del turno.
  const failed = tasks.filter((t) => !done.some((d) => d.agent === t.agent)).map((t) => t.agent);
  await step(`${JARVIS} · reporte`, jarvisModel, [
    { role: "system", content: context(REPORT_PROMPT) },
    ...history,
    {
      role: "user",
      content: [order, teamWork(done), failed.length ? `No entregaron: ${failed.join(", ")}.` : ""].filter(Boolean).join("\n\n"),
    },
  ]);
}
