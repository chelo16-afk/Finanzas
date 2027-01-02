import { NextResponse } from "next/server";
import { getMember } from "@/lib/auth";
import { listModels } from "@/lib/openrouter";

export async function GET() {
  const { isMember } = await getMember();
  if (!isMember) return NextResponse.json({ error: "Sin acceso" }, { status: 403 });
  try {
    return NextResponse.json({ models: await listModels() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
