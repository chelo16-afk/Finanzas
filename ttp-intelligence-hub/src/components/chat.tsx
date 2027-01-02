"use client";

import { Download, Send, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Agent, ChatMessage, ConversationKind, ModelInfo, Project, Prompt, StreamEvent } from "@/lib/types";
import { cn, formatUsd } from "@/lib/utils";
import { Markdown } from "./markdown";
import { ModelPicker } from "./model-picker";
import { Button } from "./ui/button";
import { Select } from "./ui/form";

type Props = {
  conversation?: { id: string; kind: ConversationKind; models: string[]; agent_id: string | null; project_id: string | null };
  initialMessages?: ChatMessage[];
  agents: Agent[];
  projects: Project[];
  prompts: Prompt[];
  office?: boolean;
};

const blank = (turnId: string, model: string | null, role: "user" | "assistant", content: string): ChatMessage => ({
  id: `${turnId}:${model ?? "user"}`, turn_id: turnId, role, content, model, status: "complete", error: null,
  prompt_tokens: null, completion_tokens: null, cost_usd: null, cost_estimated: false,
});

export function Chat({ conversation, initialMessages = [], agents, projects, prompts, office = false }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selected, setSelected] = useState<string[]>(conversation?.models ?? []);
  const [compare, setCompare] = useState(conversation?.kind === "compare");
  const [agentId, setAgentId] = useState(conversation?.agent_id ?? "");
  const [projectId, setProjectId] = useState(conversation?.project_id ?? "");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const conversationId = useRef(conversation?.id);
  const abort = useRef<AbortController | null>(null);
  const sending = useRef(false); // bloquea dobles envíos antes de que React vuelva a pintar
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/models").then(async (r) => {
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setModels(body.models);
    }).catch((e: Error) => setError(e.message || "No se pudo cargar la lista de modelos."));
    return () => abort.current?.abort();
  }, []);
  useEffect(() => {
    // Con llaves: scrollIntoView puede devolver una promesa y React la tomaría como función de limpieza.
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const agent = agents.find((a) => a.id === agentId);
  const emptyLabel = agent ? (agent.model_id ?? "Automático del agente") : "Modelo predeterminado";
  const total = messages.reduce((sum, m) => sum + Number(m.cost_usd ?? 0), 0);

  async function send() {
    const content = input.trim();
    if (!content || sending.current) return;
    if (compare && selected.length < 2) return setError("Elige al menos 2 modelos para comparar.");
    sending.current = true;
    setError("");
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    let started = false;
    let currentTurn = "";
    let pending = "";
    const isNew = !conversationId.current;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ conversationId: conversationId.current, agentId: agentId || null, projectId: projectId || null, content, models: office ? [] : selected, office }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? `Error ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === "start") {
            started = true;
            currentTurn = event.turnId;
            conversationId.current = event.conversationId;
            setInput("");
            setMessages((m) => [...m, blank(event.turnId, null, "user", content), ...event.models.map((id) => blank(event.turnId, id, "assistant", ""))]);
          } else if (event.type === "step") {
            const turnId = currentTurn;
            setMessages((m) => [...m, blank(turnId, event.model, "assistant", "")]);
          } else if (event.type === "delta") {
            setMessages((m) => {
              const i = m.findLastIndex((x) => x.role === "assistant" && x.model === event.model);
              return m.with(i, { ...m[i], content: m[i].content + event.text });
            });
          } else if (event.type === "done") {
            setMessages((m) => {
              const i = m.findLastIndex((x) => x.role === "assistant" && x.model === event.message.model);
              return m.with(i, event.message);
            });
          } else setError(event.error);
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
      // Al detener, el servidor termina de guardar en segundo plano; luego se recarga el historial.
      if (controller.signal.aborted && !started) router.refresh(); // el servidor pudo haber guardado el mensaje
      if (conversationId.current && started) {
        if (controller.signal.aborted) await new Promise((r) => setTimeout(r, 1200));
        if (isNew) router.push(`/c/${conversationId.current}`);
        router.refresh(); // actualiza la lista del sidebar
      }
    }
  }

  // Tras router.refresh() llegan los datos guardados (incluidas respuestas detenidas).
  useEffect(() => { if (conversation) setMessages(initialMessages); }, [initialMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  const turns = [...new Set(messages.map((m) => m.turn_id))].map((id) => ({
    id,
    user: messages.find((m) => m.turn_id === id && m.role === "user"),
    answers: messages.filter((m) => m.turn_id === id && m.role === "assistant"),
  }));

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        {office && <span className="text-sm font-medium">Jarvis y tu equipo</span>}
        {!office && <Select aria-label="Agente" className="w-auto max-w-48" value={agentId} disabled={Boolean(conversation) || busy}
          onChange={(e) => { setAgentId(e.target.value); if (!compare) setSelected([]); }}>
          <option value="">Sin agente</option>
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>}
        <Select aria-label="Proyecto" className="w-auto max-w-48" value={projectId} disabled={Boolean(conversation) || busy} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Sin proyecto</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        {!office && <ModelPicker models={models} selected={selected} onChange={setSelected} max={compare ? 4 : 1} emptyLabel={compare ? "Elegir modelos" : emptyLabel} />}
        {!conversation && !office && (
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={compare} disabled={busy} onChange={(e) => { setCompare(e.target.checked); setSelected([]); }} />
            Comparar
          </label>
        )}
        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          {total > 0 && <span title="Costo de las respuestas mostradas">{formatUsd(total)}</span>}
          {conversation && (
            <>
              <a className="flex items-center gap-1 underline" href={`/api/conversations/${conversation.id}/export`}><Download className="size-3" />MD</a>
              <a className="flex items-center gap-1 underline" href={`/api/conversations/${conversation.id}/export?format=json`}><Download className="size-3" />JSON</a>
            </>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
        <div className={cn("mx-auto space-y-6", compare ? "max-w-6xl" : "max-w-3xl")}>
          {turns.length === 0 && (
            <div className="pt-16 text-center text-sm text-muted-foreground">
              <p className="text-base font-medium text-foreground">{office ? "Dale una orden a Jarvis" : (agent?.name ?? "¿En qué trabajamos?")}</p>
              <p>{office ? "Reparte el trabajo entre tus agentes y te entrega un reporte. No publica nada." : (agent?.description ?? "Elige un agente o escribe directamente.")}</p>
            </div>
          )}
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-3">
              {turn.user && <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-sm">{turn.user.content}</div>}
              <div className={cn("grid gap-3", !office && turn.answers.length > 1 && "md:grid-cols-2")}>
                {turn.answers.map((m) => {
                  const card = (
                  <article key={m.model} className={cn("min-w-0 space-y-2", !office && turn.answers.length > 1 && "rounded-lg border p-3")}>
                    <p className="text-xs font-medium text-muted-foreground">{m.model}</p>
                    {m.content ? <Markdown text={m.content} /> : busy && m.status === "complete" && <p className="text-sm text-muted-foreground" role="status">Generando…</p>}
                    {m.status === "error" && <p className="text-sm text-destructive">{m.error}</p>}
                    {m.status === "stopped" && <p className="text-xs text-muted-foreground">Respuesta detenida.</p>}
                    {m.cost_usd !== null && (
                      <p className="text-[11px] text-muted-foreground">
                        {m.prompt_tokens} + {m.completion_tokens} tokens · {formatUsd(Number(m.cost_usd))}{m.cost_estimated && " (estimado)"}
                      </p>
                    )}
                  </article>
                  );
                  // En la Oficina el trabajo intermedio se puede plegar; el reporte queda a la vista.
                  if (!office || m.model?.startsWith("Jarvis · reporte") || m.status === "error") return card;
                  const who = m.model?.split(" · ").slice(0, -1).join(" · ");
                  return (
                    <details key={m.model} open={busy} className="rounded-lg border px-3 py-2">
                      <summary className="text-sm font-medium">{who}</summary>
                      <div className="pt-2">{card}</div>
                    </details>
                  );
                })}
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
      </div>

      <form className="border-t p-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <div className="mx-auto max-w-3xl space-y-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {prompts.length > 0 && (
            <Select aria-label="Insertar prompt" className="h-8 w-auto max-w-full text-xs" value=""
              onChange={(e) => { const p = prompts.find((x) => x.id === e.target.value); if (p) setInput((v) => (v ? `${v}\n${p.content}` : p.content)); }}>
              <option value="">Insertar prompt…</option>
              {prompts.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </Select>
          )}
          <div className="flex items-end gap-2">
            <textarea aria-label="Mensaje" rows={2} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Escribe un mensaje. Enter envía, Shift+Enter salta de línea."
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
              className="max-h-48 min-h-16 flex-1 resize-y rounded-md border bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring md:text-sm" />
            {/* Las "key" distintas evitan que Detener se convierta en Enviar durante el mismo clic. */}
            {busy
              ? <Button key="stop" type="button" variant="outline" size="icon" aria-label="Detener" onClick={(e) => { e.preventDefault(); abort.current?.abort(); }}><Square /></Button>
              : <Button key="send" type="submit" size="icon" aria-label="Enviar" disabled={!input.trim()}><Send /></Button>}
          </div>
        </div>
      </form>
    </div>
  );
}
