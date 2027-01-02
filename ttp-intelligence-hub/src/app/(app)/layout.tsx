import { Sidebar } from "@/components/sidebar";
import { requireMember } from "@/lib/auth";
import { seedAgentsOnce } from "@/lib/seed";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await requireMember();
  await seedAgentsOnce(supabase, user.id);
  const { data, error } = await supabase.from("conversations")
    .select("id,title,kind,projects(name)").order("updated_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  const conversations = data.map((c) => ({
    id: c.id, title: c.title, kind: c.kind,
    project: (c.projects as unknown as { name: string } | null)?.name ?? null,
  }));

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <Sidebar conversations={conversations} />
      <main className="min-h-0 min-w-0 flex-1">{children}</main>
    </div>
  );
}
