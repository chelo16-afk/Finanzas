import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Agent, Project, Prompt } from "./types";

export async function loadChatOptions(db: SupabaseClient) {
  const [agents, projects, prompts] = await Promise.all([
    db.from("agents").select("*").order("created_at").order("name"),
    db.from("projects").select("id,name,context").order("name"),
    db.from("prompts").select("id,title,content").order("title"),
  ]);
  const error = agents.error ?? projects.error ?? prompts.error;
  if (error) throw new Error(error.message);
  return { agents: agents.data as Agent[], projects: projects.data as Project[], prompts: prompts.data as Prompt[] };
}
