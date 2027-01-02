import { notFound } from "next/navigation";
import { deleteRow, renameConversation } from "@/app/actions";
import { Chat } from "@/components/chat";
import { DeleteButton } from "@/components/delete-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { requireMember } from "@/lib/auth";
import { loadChatOptions } from "@/lib/chat-data";
import { isOfficeLabel } from "@/lib/office";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireMember();
  const { id } = await params;
  const { data: conversation } = await supabase.from("conversations")
    .select("id,title,kind,models,agent_id,project_id").eq("id", id).maybeSingle();
  if (!conversation) notFound();
  const { data: messages, error } = await supabase.from("messages").select("*").eq("conversation_id", id).order("created_at");
  if (error) throw new Error(error.message);

  return (
    <div className="flex h-full flex-col">
      <details className="border-b px-3 py-1.5 text-sm">
        <summary className="truncate font-medium">{conversation.title}</summary>
        <div className="flex flex-wrap items-center gap-2 py-2">
          <form action={renameConversation} className="flex min-w-0 flex-1 gap-2">
            <input type="hidden" name="id" value={id} />
            <Input name="title" aria-label="Título" defaultValue={conversation.title} maxLength={200} required />
            <Button size="sm" variant="outline">Renombrar</Button>
          </form>
          <DeleteButton action={deleteRow.bind(null, "conversations", id)} confirmText="¿Eliminar esta conversación? El consumo registrado se conserva." />
        </div>
      </details>
      <div className="min-h-0 flex-1">
        <Chat key={id} office={messages.some((m) => isOfficeLabel(m.model))} conversation={conversation} initialMessages={messages} {...await loadChatOptions(supabase)} />
      </div>
    </div>
  );
}
