import { deleteRow, saveProject } from "@/app/actions";
import { DeleteButton } from "@/components/delete-button";
import { Page, type PageProps } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { requireMember } from "@/lib/auth";
import type { Project } from "@/lib/types";

function ProjectForm({ project }: { project?: Project }) {
  return (
    <form action={saveProject} className="space-y-3">
      <input type="hidden" name="id" value={project?.id ?? ""} />
      <Field label="Nombre"><Input name="name" defaultValue={project?.name} maxLength={100} required /></Field>
      <Field label="Contexto del proyecto" hint="Se envía al modelo en las conversaciones de este proyecto.">
        <Textarea name="context" rows={5} defaultValue={project?.context} maxLength={10000} />
      </Field>
      <Button>{project ? "Guardar cambios" : "Crear proyecto"}</Button>
    </form>
  );
}

export default async function ProjectsPage({ searchParams }: PageProps) {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.from("projects").select("id,name,context").order("name");
  if (error) throw new Error(error.message);
  return (
    <Page title="Proyectos" description="Agrupa conversaciones y dales contexto propio." searchParams={await searchParams}>
      <details className="rounded-lg border p-4"><summary className="font-medium">Nuevo proyecto</summary><div className="pt-3"><ProjectForm /></div></details>
      {data.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay proyectos.</p>}
      {data.map((p) => (
        <details key={p.id} className="rounded-lg border p-4">
          <summary className="font-medium">{p.name}</summary>
          <div className="space-y-2 pt-3">
            <ProjectForm project={p} />
            <DeleteButton action={deleteRow.bind(null, "projects", p.id)} confirmText={`¿Eliminar ${p.name}? Sus conversaciones se conservan.`} />
          </div>
        </details>
      ))}
    </Page>
  );
}
