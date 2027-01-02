import { saveContext } from "@/app/actions";
import { Page, type PageProps } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { requireMember } from "@/lib/auth";

export default async function ContextPage({ searchParams }: PageProps) {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.from("business_context").select("content").maybeSingle();
  if (error) throw new Error(error.message);
  return (
    <Page title="Contexto de la empresa" description="Lo reciben los agentes que lo tengan activado." searchParams={await searchParams}>
      <form action={saveContext} className="space-y-3">
        <Field label="Contexto compartido" hint="Productos, clientes, márgenes, competidores, tono y objetivos. Se envía al proveedor del modelo: no pongas contraseñas ni datos personales de clientes.">
          <Textarea name="content" rows={18} maxLength={20000} defaultValue={data?.content ?? ""} />
        </Field>
        <Button>Guardar</Button>
      </form>
    </Page>
  );
}
