import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { exportFileName, toMarkdown } from "@/lib/export";
import type { ChatMessage } from "@/lib/types";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, isMember } = await getMember();
  if (!isMember) return NextResponse.json({ error: "Sin acceso" }, { status: 403 });
  const { id } = await params;
  const { data: conversation } = await supabase.from("conversations").select("title,kind,created_at").eq("id", id).maybeSingle();
  if (!conversation) return NextResponse.json({ error: "No existe" }, { status: 404 });
  const { data: messages, error } = await supabase.from("messages").select("*").eq("conversation_id", id).order("created_at");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const json = new URL(request.url).searchParams.get("format") === "json";
  const body = json
    ? JSON.stringify({ ...conversation, messages }, null, 2)
    : toMarkdown(conversation.title, messages as ChatMessage[]);
  return new Response(body, {
    headers: {
      "Content-Type": json ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(conversation.title, json ? "json" : "md")}"`,
      "Cache-Control": "no-store",
    },
  });
}
