import { deleteRow, saveAgent } from "@/app/actions";
import { DeleteButton } from "@/components/delete-button";
import { Page, type PageProps } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { requireMember } from "@/lib/auth";
import { FAMILY_LABELS } from "@/lib/models";
import { listModels } from "@/lib/openrouter";
import type { Agent } from "@/lib/types";

function AgentForm({ agent }: { agent?: Agent }) {
  return (
    <form action={saveAgent} className="space-y-3">
      <input type="hidden" name="id" value={agent?.id ?? ""} />
      <Field label="Nombre"><Input name="name" defaultValue={agent?.name} maxLength={80} required /></Field>
      <Field label="Descripción"><Input name="description" defaultValue={agent?.description} maxLength={300} /></Field>
      <Field label="Instrucciones"><Textarea name="instructions" rows={6} defaultValue={agent?.instructions} maxLength={20000} /></Field>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Familia de modelo" hint="Se usa cuando no fijas un modelo.">
          <Select name="model_family" defaultValue={agent?.model_family ?? "gpt"}>
            {Object.entries(FAMILY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        <Field label="Modelo fijo (opcional)" hint="Vacío = el más reciente de la familia.">
          <Input name="model_id" list="model-ids" defaultValue={agent?.model_id ?? ""} placeholder="Automático" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="use_business_context" defaultChecked={agent?.use_business_context ?? true} />
        Recibe el contexto de la empresa
      </label>
      <Button>{agent ? "Guardar cambios" : "Crear agente"}</Button>
    </form>
  );
}

export default async function AgentsPage({ searchParams }: PageProps) {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.from("agents").select("*").order("created_at").order("name");
  if (error) throw new Error(error.message);
  const models = await listModels().catch(() => []);

  return (
    <Page title="Agentes" description="Cada agente tiene sus instrucciones y su modelo." searchParams={await searchParams}>
      <datalist id="model-ids">{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</datalist>
      {models.length === 0 && <p className="text-sm text-destructive">No se pudo cargar el catálogo de OpenRouter.</p>}
      <details className="rounded-lg border p-4"><summary className="font-medium">Nuevo agente</summary><div className="pt-3"><AgentForm /></div></details>
      {(data as Agent[]).map((a) => (
        <details key={a.id} className="rounded-lg border p-4">
          <summary>
            <span className="font-medium">{a.name}</span>
            <span className="ml-2 text-xs text-muted-foreground">{a.model_id ?? `${FAMILY_LABELS[a.model_family]} · automático`}</span>
          </summary>
          <div className="space-y-2 pt-3">
            <AgentForm agent={a} />
            <DeleteButton action={deleteRow.bind(null, "agents", a.id)} confirmText={`¿Eliminar el agente ${a.name}?`} />
          </div>
        </details>
      ))}
    </Page>
  );
}
