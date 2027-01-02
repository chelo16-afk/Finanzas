export type LlmMessage = { role: "system" | "user" | "assistant"; content: string };

export function buildSystemPrompt(input: {
  agent?: { name: string; instructions: string; use_business_context: boolean } | null;
  businessContext: string;
  project?: { name: string; context: string } | null;
}): string {
  const { agent, businessContext, project } = input;
  const parts: string[] = [];
  if (agent) parts.push(`Eres "${agent.name}".\n${agent.instructions}`.trim());
  if ((!agent || agent.use_business_context) && businessContext.trim()) {
    parts.push(`## Contexto de la empresa\n${businessContext.trim()}`);
  }
  if (project?.context.trim()) parts.push(`## Proyecto: ${project.name}\n${project.context.trim()}`);
  parts.push(
    "## Reglas\nNo inventes cifras, clientes ni resultados. Si falta un dato, dilo. " +
      "No puedes ejecutar acciones externas (campañas, presupuestos, tienda): solo propónlas para que una persona las apruebe.",
  );
  return parts.join("\n\n");
}

type HistoryRow = { turn_id: string; role: "user" | "assistant"; content: string; model: string | null; status: string };

/**
 * Historial que se envía a un modelo. En comparación cada modelo solo ve sus propias respuestas.
 * Se omiten los turnos sin respuesta útil y se recorta lo más antiguo para controlar el costo.
 */
export function buildHistory(
  rows: HistoryRow[],
  opts: { model: string; kind: "chat" | "compare"; maxChars?: number },
): LlmMessage[] {
  const maxChars = opts.maxChars ?? 80_000;
  const turns = new Map<string, { user?: string; answer?: string }>();
  for (const r of rows) {
    const t = turns.get(r.turn_id) ?? {};
    if (r.role === "user") t.user = r.content;
    else if (r.content && r.status !== "error" && (opts.kind === "chat" || r.model === opts.model)) t.answer = r.content;
    turns.set(r.turn_id, t);
  }
  const out: LlmMessage[] = [];
  let used = 0;
  for (const t of [...turns.values()].reverse()) {
    if (!t.user || !t.answer) continue;
    used += t.user.length + t.answer.length;
    if (used > maxChars) break;
    out.unshift({ role: "user", content: t.user }, { role: "assistant", content: t.answer });
  }
  return out;
}
