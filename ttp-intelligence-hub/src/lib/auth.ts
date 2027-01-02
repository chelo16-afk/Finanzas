import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

/** Devuelve el usuario solo si además está autorizado en public.members. */
export async function getMember() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { supabase, user: null, isMember: false };
  const { data: row, error } = await supabase.from("members").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (error) throw new Error(`No se pudo verificar el acceso: ${error.message}`);
  return { supabase, user: data.user, isMember: Boolean(row) };
}

export async function requireMember() {
  const { supabase, user, isMember } = await getMember();
  if (!user) redirect("/login");
  if (!isMember) redirect("/login?error=sin-acceso");
  return { supabase, user };
}
