"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function done(path: string, error?: { message: string } | string | null): never {
  const message = typeof error === "string" ? error : error?.message;
  revalidatePath("/", "layout");
  redirect(`${path}?${message ? `error=${encodeURIComponent(message)}` : "ok=1"}`);
}

export async function signIn(form: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: text(form, "email"), password: String(form.get("password") ?? "") });
  if (error) redirect("/login?error=credenciales");
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

const agentSchema = z.object({
  name: z.string().min(1, "El nombre es obligatorio.").max(80),
  description: z.string().max(300),
  instructions: z.string().max(20000, "Instrucciones demasiado largas."),
  model_family: z.enum(["gpt", "claude", "grok", "gemini", "deepseek"]),
  model_id: z.string().max(200),
});

export async function saveAgent(form: FormData) {
  const { supabase } = await requireMember();
  const id = text(form, "id");
  const parsed = agentSchema.safeParse(Object.fromEntries(["name", "description", "instructions", "model_family", "model_id"].map((k) => [k, text(form, k)])));
  if (!parsed.success) done("/agents", parsed.error.issues[0].message);
  const row = { ...parsed.data, model_id: parsed.data.model_id || null, use_business_context: form.get("use_business_context") === "on" };
  const { error } = id ? await supabase.from("agents").update(row).eq("id", id) : await supabase.from("agents").insert(row);
  done("/agents", error);
}

export async function saveProject(form: FormData) {
  const { supabase } = await requireMember();
  const id = text(form, "id");
  const row = { name: text(form, "name"), context: text(form, "context") };
  const { error } = id ? await supabase.from("projects").update(row).eq("id", id) : await supabase.from("projects").insert(row);
  done("/projects", error);
}

export async function savePrompt(form: FormData) {
  const { supabase } = await requireMember();
  const id = text(form, "id");
  const row = { title: text(form, "title"), content: text(form, "content") };
  const { error } = id ? await supabase.from("prompts").update(row).eq("id", id) : await supabase.from("prompts").insert(row);
  done("/prompts", error);
}

const DELETABLE = { agents: "/agents", projects: "/projects", prompts: "/prompts", conversations: "/" } as const;

export async function deleteRow(table: keyof typeof DELETABLE, id: string) {
  const { supabase } = await requireMember();
  // Los Server Actions son endpoints públicos: se valida el nombre de tabla en ejecución.
  if (!Object.hasOwn(DELETABLE, table)) throw new Error("Operación no permitida");
  const { error } = await supabase.from(table).delete().eq("id", z.uuid().parse(id));
  done(DELETABLE[table], error);
}

export async function renameConversation(form: FormData) {
  const { supabase } = await requireMember();
  const id = z.uuid().parse(text(form, "id"));
  const { error } = await supabase.from("conversations").update({ title: text(form, "title") }).eq("id", id);
  done(`/c/${id}`, error);
}

export async function saveContext(form: FormData) {
  const { supabase, user } = await requireMember();
  const { error } = await supabase.from("business_context")
    .upsert({ user_id: user.id, content: text(form, "content"), updated_at: new Date().toISOString() });
  done("/context", error);
}

export async function saveSettings(form: FormData) {
  const { supabase, user } = await requireMember();
  const amount = (key: string) => {
    const raw = text(form, key);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : done("/settings", "Los límites deben ser números positivos.");
  };
  const { error } = await supabase.from("user_settings").upsert({
    user_id: user.id,
    default_model: text(form, "default_model") || null,
    daily_limit_usd: amount("daily_limit_usd"),
    monthly_limit_usd: amount("monthly_limit_usd"),
  });
  done("/settings", error);
}
