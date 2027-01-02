// Pruebas de permisos contra un Supabase LOCAL (npx supabase start). Se omiten sin las variables TEST_*.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_SUPABASE_URL;
const publishable = process.env.TEST_SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.TEST_SUPABASE_SECRET_KEY!;
// Estas pruebas crean usuarios: nunca contra producción.
const local = url?.startsWith("http://127.0.0.1") || url?.startsWith("http://localhost");

describe.skipIf(!local)("seguridad de la base de datos", () => {
  const opts = { auth: { persistSession: false } };
  let admin: SupabaseClient;
  let alice: { db: SupabaseClient; id: string };
  let bob: { db: SupabaseClient; id: string };
  let outsider: { db: SupabaseClient; id: string };

  async function makeUser(member: boolean) {
    const email = `t-${crypto.randomUUID()}@example.com`;
    const password = crypto.randomUUID();
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    const id = data.user.id;
    if (member) await admin.from("members").insert({ user_id: id }).throwOnError();
    const db = createClient(url!, publishable, opts);
    await db.auth.signInWithPassword({ email, password });
    return { db, id };
  }

  const reserve = (db: SupabaseClient, user: string, estimate: number, daily = 1, perMinute = 100) =>
    db.rpc("reserve_usage", { p_user: user, p_conversation: null, p_model: "m", p_estimate: estimate, p_daily: daily, p_monthly: 10, p_per_minute: perMinute });

  beforeAll(async () => {
    admin = createClient(url!, secret, opts);
    alice = await makeUser(true);
    bob = await makeUser(true);
    outsider = await makeUser(false);
  });

  it("no permite registrarse", async () => {
    const { error } = await createClient(url!, publishable, opts).auth.signUp({ email: "x@example.com", password: "abcdefgh123" });
    expect(error).toBeTruthy();
  });

  it("anónimos y no miembros no leen ni escriben", async () => {
    const anon = createClient(url!, publishable, opts);
    expect((await anon.from("agents").select()).error).toBeTruthy();
    expect((await outsider.db.from("agents").insert({ name: "x" })).error).toBeTruthy();
    expect((await outsider.db.from("members").insert({ user_id: outsider.id })).error).toBeTruthy();
  });

  it("cada usuario ve solo lo suyo y no puede referenciar lo ajeno", async () => {
    const agent = (await alice.db.from("agents").insert({ name: "de Alice" }).select("id").single().throwOnError()).data!;
    expect((await bob.db.from("agents").select().eq("id", agent.id)).data).toEqual([]);
    expect((await bob.db.from("agents").update({ name: "robado" }).eq("id", agent.id).select()).data).toEqual([]);
    expect((await bob.db.from("conversations").insert({ agent_id: agent.id })).error).toBeTruthy();
    const conv = (await alice.db.from("conversations").insert({ agent_id: agent.id }).select("id").single().throwOnError()).data!;
    expect((await bob.db.from("messages").insert({ conversation_id: conv.id, turn_id: conv.id, role: "user", content: "x" })).error).toBeTruthy();
    // Borrar el agente no borra la conversación.
    await alice.db.from("agents").delete().eq("id", agent.id).throwOnError();
    const after = (await alice.db.from("conversations").select("agent_id,user_id").eq("id", conv.id).single()).data!;
    expect(after).toEqual({ agent_id: null, user_id: alice.id });
  });

  it("el usuario no puede manipular su consumo ni los límites", async () => {
    await reserve(admin, alice.id, 0.4).throwOnError();
    expect((await reserve(alice.db, alice.id, 0, 1000)).error).toBeTruthy();
    expect((await alice.db.from("usage_events").insert({ user_id: alice.id, model: "m", reserved_usd: 0 })).error).toBeTruthy();
    expect((await alice.db.from("usage_events").delete().eq("user_id", alice.id)).error).toBeTruthy();
    expect((await alice.db.from("usage_events").select()).data!.length).toBeGreaterThan(0);
    expect((await bob.db.from("usage_events").select()).data).toEqual([]);
    expect((await bob.db.from("usage_by_conversation").select()).data).toEqual([]);
    expect((await bob.db.from("usage_by_day").select()).data).toEqual([]);
  });

  it("las reservas simultáneas no rebasan el límite", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => reserve(admin, bob.id, 0.3)));
    expect(results.filter((r) => !r.error)).toHaveLength(3);
    expect(results.find((r) => r.error)!.error!.message).toContain("LIMIT_DAILY");
    expect((await reserve(admin, bob.id, 0.01, 100, 3)).error!.message).toContain("LIMIT_RATE");
  });
});
