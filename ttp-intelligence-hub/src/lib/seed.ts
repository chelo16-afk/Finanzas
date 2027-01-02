import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_AGENTS } from "./agents-defaults";

/** Crea los agentes predeterminados una sola vez; si luego los borras, no reaparecen. */
export async function seedAgentsOnce(db: SupabaseClient, userId: string) {
  const { data } = await db.from("user_settings").select("agents_seeded").maybeSingle();
  if (data?.agents_seeded) return;
  const created = await db.from("user_settings").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  if (created.error) throw new Error(created.error.message);
  // Solo una petición gana este cambio, así no se duplican agentes.
  const claim = await db.from("user_settings").update({ agents_seeded: true })
    .eq("user_id", userId).eq("agents_seeded", false).select("user_id");
  if (!claim.data?.length) return;
  const { error } = await db.from("agents").insert(DEFAULT_AGENTS);
  if (error) {
    await db.from("user_settings").update({ agents_seeded: false }).eq("user_id", userId);
    throw new Error(`No se pudieron crear los agentes: ${error.message}`);
  }
}
