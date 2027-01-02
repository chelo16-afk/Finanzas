import { Chat } from "@/components/chat";
import { requireMember } from "@/lib/auth";
import { loadChatOptions } from "@/lib/chat-data";

export const maxDuration = 300;

export default async function OfficePage() {
  const { supabase } = await requireMember();
  return <Chat key="office" office {...await loadChatOptions(supabase)} />;
}
