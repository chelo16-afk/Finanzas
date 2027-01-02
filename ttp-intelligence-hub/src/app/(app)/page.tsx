import { Chat } from "@/components/chat";
import { requireMember } from "@/lib/auth";
import { loadChatOptions } from "@/lib/chat-data";

export default async function NewChatPage() {
  const { supabase } = await requireMember();
  return <Chat key="new" {...await loadChatOptions(supabase)} />;
}
