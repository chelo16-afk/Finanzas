import { describe, expect, it } from "vitest";
import { exportFileName, toMarkdown } from "@/lib/export";
import { executeAction } from "@/lib/integrations/gate";
import { effectiveLimit, serverCaps } from "@/lib/limits";
import { estimateCost, pickModelForFamily } from "@/lib/models";
import { isOfficeLabel, parsePlan } from "@/lib/office";
import { buildHistory, buildSystemPrompt } from "@/lib/prompt";
import { parseSse } from "@/lib/sse";
import type { ModelInfo } from "@/lib/types";

const model = (id: string, created: number): ModelInfo => ({ id, name: id, created, contextLength: 1, promptPrice: 0.000001, completionPrice: 0.000002 });

describe("selección de modelo por familia", () => {
  const catalog = [model("openai/gpt-5", 10), model("openai/gpt-6", 20), model("openai/gpt-6-mini", 30), model("anthropic/claude-opus-9", 40), model("~anthropic/claude-sonnet-latest", 1)];
  it("prefiere el alias oficial del proveedor", () => {
    expect(pickModelForFamily(catalog, "claude")?.id).toBe("~anthropic/claude-sonnet-latest");
  });
  it("sin alias toma el más reciente que no sea variante", () => {
    expect(pickModelForFamily(catalog, "gpt")?.id).toBe("openai/gpt-6");
  });
  it("devuelve undefined si no hay ninguno", () => expect(pickModelForFamily(catalog, "grok")).toBeUndefined());
  it("calcula el costo", () => expect(estimateCost(catalog[0], 1000, 500)).toBeCloseTo(0.002));
});

describe("prompt de sistema e historial", () => {
  const agent = { name: "Auditor", instructions: "Critica.", use_business_context: false };
  it("respeta el interruptor de contexto empresarial", () => {
    expect(buildSystemPrompt({ agent, businessContext: "SECRETO" })).not.toContain("SECRETO");
    expect(buildSystemPrompt({ businessContext: "SECRETO" })).toContain("SECRETO");
  });
  const rows = [
    { turn_id: "1", role: "user" as const, content: "q1", model: null, status: "complete" },
    { turn_id: "1", role: "assistant" as const, content: "a", model: "a", status: "complete" },
    { turn_id: "1", role: "assistant" as const, content: "b", model: "b", status: "complete" },
    { turn_id: "2", role: "user" as const, content: "q2", model: null, status: "complete" },
    { turn_id: "2", role: "assistant" as const, content: "", model: "a", status: "error" },
  ];
  it("en comparación cada modelo solo ve lo suyo y omite turnos fallidos", () => {
    expect(buildHistory(rows, { model: "a", kind: "compare" }).map((m) => m.content)).toEqual(["q1", "a"]);
    expect(buildHistory(rows, { model: "b", kind: "compare" }).map((m) => m.content)).toEqual(["q1", "b"]);
  });
  it("recorta lo antiguo", () => expect(buildHistory(rows, { model: "a", kind: "chat", maxChars: 1 })).toEqual([]));
});

describe("SSE", () => {
  it("une líneas partidas entre fragmentos e ignora comentarios", async () => {
    const enc = new TextEncoder();
    const parts = [': OPENROUTER PROCESSING\n\ndata: {"n":', '1}\n\ndata: {"t":"ñ"}\n\ndata: [DONE]\n\ndata: {"n":2}\n'];
    const body = new ReadableStream<Uint8Array>({ start(c) { parts.forEach((p) => c.enqueue(enc.encode(p))); c.close(); } });
    const out = [];
    for await (const e of parseSse(body)) out.push(e);
    expect(out).toEqual([{ n: 1 }, { t: "ñ" }]);
  });
});

describe("límites", () => {
  it("el usuario solo puede bajar el tope", () => {
    expect(effectiveLimit(100, 3)).toBe(3);
    expect(effectiveLimit("1.50", 3)).toBe(1.5);
    expect(effectiveLimit(0, 3)).toBe(0);
    expect(effectiveLimit(null, 3)).toBe(3);
  });
  it("ignora variables inválidas", () => expect(serverCaps({ MAX_DAILY_USD: "abc" }).dailyUsd).toBe(3));
});

describe("exportación", () => {
  it("genera nombre seguro y Markdown", () => {
    expect(exportFileName('Campaña "Q1"/../x', "md")).toBe("campana-q1-x.md");
    expect(toMarkdown("T", [])).toBe("# T\n\n\n");
  });
});

describe("aprobación humana", () => {
  const action = { integration: "meta-ads" as const, name: "set_budget", effect: "write" as const, run: async () => "ejecutado" };
  const approved = { integration: "meta-ads", action: "set_budget", status: "approved", payload: { b: 2, a: 1 } };
  it("bloquea sin aprobación o con contenido distinto", async () => {
    await expect(executeAction(action, { a: 1, b: 2 })).rejects.toThrow("aprobación");
    await expect(executeAction(action, { a: 1, b: 999 }, approved)).rejects.toThrow("aprobación");
    await expect(executeAction(action, { a: 1, b: 2 }, { ...approved, status: "pending" })).rejects.toThrow("aprobación");
  });
  it("ejecuta lo aprobado", async () => expect(await executeAction(action, { a: 1, b: 2 }, approved)).toBe("ejecutado"));
});

describe("Oficina", () => {
  const names = ["Creative Director", "Business Auditor"];
  it("lee el plan aunque venga envuelto en texto y descarta agentes inventados", () => {
    const text = 'Claro:\n```json\n{"tasks":[{"agent":"creative director","task":"copys"},{"agent":"Hacker","task":"x"}]}\n```';
    expect(parsePlan(text, names)).toEqual([{ agent: "Creative Director", task: "copys" }]);
  });
  it("limita a 3 tareas y distingue plan vacío de respuesta inválida", () => {
    const many = JSON.stringify({ tasks: Array(9).fill({ agent: "Business Auditor", task: "t" }) });
    expect(parsePlan(many, names)).toHaveLength(3);
    expect(parsePlan('{"tasks":[]}', names)).toEqual([]);
    expect(parsePlan("no sé", names)).toBeNull();
    expect(parsePlan('{"tasks":[{"agent":"Otro","task":"x"}]}', names)).toBeNull();
  });
  it("reconoce sus conversaciones", () => {
    expect(isOfficeLabel("Jarvis · plan · m")).toBe(true);
    expect(isOfficeLabel("openai/gpt")).toBe(false);
  });
});
