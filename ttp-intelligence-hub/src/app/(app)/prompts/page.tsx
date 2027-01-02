import { deleteRow, savePrompt } from "@/app/actions";
import { DeleteButton } from "@/components/delete-button";
import { Page, type PageProps } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { requireMember } from "@/lib/auth";
import type { Prompt } from "@/lib/types";

function PromptForm({ prompt }: { prompt?: Prompt }) {
  return (
    <form action={savePrompt} className="space-y-3">
      <input type="hidden" name="id" value={prompt?.id ?? ""} />
      <Field label="Título"><Input name="title" defaultValue={prompt?.title} maxLength={120} required /></Field>
      <Field label="Prompt"><Textarea name="content" rows={6} defaultValue={prompt?.content} maxLength={20000} required /></Field>
      <Button>{prompt ? "Guardar cambios" : "Crear prompt"}</Button>
    </form>
  );
}

export default async function PromptsPage({ searchParams }: PageProps) {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.from("prompts").select("id,title,content").order("title");
  if (error) throw new Error(error.message);
  return (
    <Page title="Biblioteca de prompts" description="Guarda instrucciones que repites e insértalas desde el chat." searchParams={await searchParams}>
      <details className="rounded-lg border p-4"><summary className="font-medium">Nuevo prompt</summary><div className="pt-3"><PromptForm /></div></details>
      {data.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay prompts.</p>}
      {data.map((p) => (
        <details key={p.id} className="rounded-lg border p-4">
          <summary className="font-medium">{p.title}</summary>
          <div className="space-y-2 pt-3">
            <PromptForm prompt={p} />
            <DeleteButton action={deleteRow.bind(null, "prompts", p.id)} confirmText={`¿Eliminar el prompt ${p.title}?`} />
          </div>
        </details>
      ))}
    </Page>
  );
}
