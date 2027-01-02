import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getMember } from "@/lib/auth";
import { ChatError, prepareTurn, runModel } from "@/lib/chat-service";
import { runOffice } from "@/lib/office-service";
import type { StreamEvent } from "@/lib/types";

export const maxDuration = 300;

const schema = z.object({
  conversationId: z.uuid().optional(),
  agentId: z.uuid().nullish(),
  projectId: z.uuid().nullish(),
  content: z.string().trim().min(1, "Escribe un mensaje.").max(40_000, "El mensaje es demasiado largo."),
  models: z.array(z.string().max(200)).max(8),
  office: z.boolean().optional(),
});

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }
  const { supabase, user, isMember } = await getMember();
  if (!user || !isMember) return NextResponse.json({ error: "Sin acceso" }, { status: 403 });

  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: body.error.issues[0].message }, { status: 400 });

  let turn: Awaited<ReturnType<typeof prepareTurn>>;
  try {
    turn = await prepareTurn(supabase, user.id, body.data);
  } catch (e) {
    const status = e instanceof ChatError ? e.status : 502;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }

  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());
  if (request.signal.aborted) abort.abort(); // canceló mientras se preparaba el turno
  const encoder = new TextEncoder();
  let finish: () => void;
  const finished = new Promise<void>((resolve) => (finish = resolve));
  // Garantiza que el costo y la respuesta parcial se guarden aunque el navegador se desconecte.
  after(() => finished);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (e: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          // el navegador ya cerró la conexión
        }
      };
      emit({ type: "start", conversationId: turn.conversationId, turnId: turn.turnId, models: turn.jobs.map((j) => j.model.id) });
      void (turn.office ? runOffice(turn, emit, abort.signal) : Promise.all(turn.jobs.map((job) => runModel(turn, job, emit, abort.signal))))
        .catch((e) => {
          console.error(e);
          emit({ type: "fatal", error: "Error inesperado en el servidor." });
        })
        .finally(() => {
          finish();
          try {
            controller.close();
          } catch {
            // ya cerrado
          }
        });
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
