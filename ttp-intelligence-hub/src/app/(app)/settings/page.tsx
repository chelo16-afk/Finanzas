import { saveSettings } from "@/app/actions";
import { Page, type PageProps } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { requireMember } from "@/lib/auth";
import { serverCaps } from "@/lib/limits";
import { listModels } from "@/lib/openrouter";

export default async function SettingsPage({ searchParams }: PageProps) {
  const { supabase, user } = await requireMember();
  const { data, error } = await supabase.from("user_settings").select("default_model,daily_limit_usd,monthly_limit_usd").maybeSingle();
  if (error) throw new Error(error.message);
  const models = await listModels().catch(() => []);
  const caps = serverCaps();

  return (
    <Page title="Configuración" description={`Sesión: ${user.email}`} searchParams={await searchParams}>
      <form action={saveSettings} className="space-y-4">
        <datalist id="model-ids">{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</datalist>
        <Field label="Modelo predeterminado (chats sin agente)" hint="Vacío = el GPT más reciente.">
          <Input name="default_model" list="model-ids" defaultValue={data?.default_model ?? ""} />
        </Field>
        <Field label="Límite diario (USD)" hint={`Tope del servidor: ${caps.dailyUsd}. Vacío = usar el tope.`}>
          <Input name="daily_limit_usd" type="number" min="0" step="0.01" defaultValue={data?.daily_limit_usd ?? ""} />
        </Field>
        <Field label="Límite mensual (USD)" hint={`Tope del servidor: ${caps.monthlyUsd}.`}>
          <Input name="monthly_limit_usd" type="number" min="0" step="0.01" defaultValue={data?.monthly_limit_usd ?? ""} />
        </Field>
        <Button>Guardar</Button>
      </form>
      <section className="space-y-1 rounded-lg border p-4 text-sm">
        <h2 className="font-medium">Integraciones</h2>
        <p className="text-muted-foreground">Notion, Meta Ads, Google Ads, WooCommerce y Google Analytics aún no están implementadas. Ningún agente puede modificar campañas ni presupuestos.</p>
      </section>
    </Page>
  );
}
