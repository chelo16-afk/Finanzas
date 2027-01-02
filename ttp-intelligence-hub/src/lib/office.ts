/** Lógica pura del modo Oficina: Jarvis planea, los especialistas trabajan y Jarvis reporta. */
export const JARVIS = "Jarvis";
export const MAX_TASKS = 3;

export const isOfficeLabel = (model: string | null) => Boolean(model?.startsWith(`${JARVIS} · `));

type Worker = { name: string; description: string };
export type Task = { agent: string; task: string };

export function plannerPrompt(agents: Worker[]) {
  return `Eres ${JARVIS}, coordinador de una oficina de marketing. Decide quién hace qué para cumplir la orden.
Especialistas disponibles:
${agents.map((a) => `- ${a.name}: ${a.description}`).join("\n")}

Responde SOLO con JSON, sin texto adicional:
{"tasks":[{"agent":"<nombre exacto>","task":"<encargo concreto>"}]}
Usa de 1 a ${MAX_TASKS} especialistas, en el orden en que deben trabajar; cada uno verá el trabajo de los anteriores.
Usa el menor número posible. Si la orden incluye gastar dinero o publicar algo, termina con Business Auditor si está disponible.
Si basta con contestar tú (saludo o duda simple), responde {"tasks":[]}.`;
}

/** Devuelve null si la respuesta no es un plan válido. Ignora especialistas inexistentes. */
export function parsePlan(text: string, agentNames: string[]): Task[] | null {
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  const tasks = (data as { tasks?: unknown })?.tasks;
  if (!Array.isArray(tasks)) return null;
  const out: Task[] = [];
  for (const t of tasks as Partial<Task>[]) {
    const agent = agentNames.find((n) => n.toLowerCase() === String(t?.agent ?? "").trim().toLowerCase());
    if (agent && typeof t.task === "string" && t.task.trim()) out.push({ agent, task: t.task.trim() });
  }
  if (tasks.length > 0 && out.length === 0) return null;
  return out.slice(0, MAX_TASKS);
}

export const planSummary = (tasks: Task[]) =>
  tasks.length ? `Repartí el trabajo así:\n\n${tasks.map((t, i) => `${i + 1}. **${t.agent}:** ${t.task}`).join("\n")}` : "";

export const REPORT_PROMPT = `Eres ${JARVIS}, coordinador de una oficina de marketing. Entrega el reporte final al jefe, breve y claro:
1. Qué propones (listo para copiar si son textos).
2. Qué necesita su aprobación.
3. Qué datos faltan.
Nada se ha publicado ni modificado fuera de la app y no tienes acceso a Meta, Google ni la tienda: no digas que ejecutaste algo.
No inventes cifras. Si los especialistas se contradicen, dilo.`;

export const teamWork = (done: { agent: string; text: string }[]) =>
  done.map((d) => `### Trabajo de ${d.agent}\n${d.text}`).join("\n\n");
