"use client";

import { BarChart3, BookText, Briefcase, Bot, Building2, FolderKanban, LogOut, Menu, Plus, Settings, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { signOut } from "@/app/actions";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "./ui/button";

const NAV = [
  { href: "/office", label: "Oficina (Jarvis)", icon: Briefcase },
  { href: "/agents", label: "Agentes", icon: Bot },
  { href: "/projects", label: "Proyectos", icon: FolderKanban },
  { href: "/prompts", label: "Prompts", icon: BookText },
  { href: "/context", label: "Contexto", icon: Building2 },
  { href: "/usage", label: "Consumo", icon: BarChart3 },
  { href: "/settings", label: "Configuración", icon: Settings },
];

type Item = { id: string; title: string; kind: string; project: string | null };

export function Sidebar({ conversations }: { conversations: Item[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const link = (active: boolean) => cn("flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted", active && "bg-muted font-medium");
  const shown = conversations.filter((c) => `${c.title} ${c.project ?? ""}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <>
      <div className="flex items-center gap-2 border-b px-2 py-1.5 md:hidden">
        <Button variant="ghost" size="icon" aria-label="Abrir menú" onClick={() => setOpen(true)}><Menu /></Button>
        <span className="text-sm font-semibold">TTP Intelligence Hub</span>
      </div>
      {open && <div className="fixed inset-0 z-20 bg-black/50 md:hidden" onClick={() => setOpen(false)} />}
      <aside className={cn("fixed inset-y-0 left-0 z-30 flex w-64 shrink-0 flex-col border-r bg-card transition-transform md:static md:visible md:translate-x-0", open ? "translate-x-0" : "invisible -translate-x-full")}>
        <div className="flex items-center justify-between p-3">
          <span className="text-sm font-semibold">TTP Intelligence Hub</span>
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Cerrar menú" onClick={() => setOpen(false)}><X /></Button>
        </div>
        <div className="space-y-2 px-3">
          <Button asChild className="w-full"><Link href="/"><Plus />Nueva conversación</Link></Button>
          <input aria-label="Buscar conversaciones" placeholder="Buscar…" value={filter} onChange={(e) => setFilter(e.target.value)}
            className="h-8 w-full rounded-md border bg-background px-2 text-base md:text-sm" />
        </div>
        <nav aria-label="Conversaciones" className="min-h-0 flex-1 overflow-y-auto p-3">
          {shown.length === 0 && <p className="px-2 text-xs text-muted-foreground">Sin conversaciones.</p>}
          {shown.map((c) => (
            <Link key={c.id} href={`/c/${c.id}`} className={link(pathname === `/c/${c.id}`)} title={c.title}>
              <span className="min-w-0 flex-1 truncate">{c.title}</span>
              {c.kind === "compare" && <span className="text-[10px] text-muted-foreground">VS</span>}
              {c.project && <span className="max-w-16 truncate text-[10px] text-muted-foreground">{c.project}</span>}
            </Link>
          ))}
        </nav>
        <nav aria-label="Secciones" className="border-t p-3">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={link(pathname === href)}><Icon className="size-4" />{label}</Link>
          ))}
          <div className="mt-2 flex items-center justify-between">
            <form action={signOut}><Button variant="ghost" size="sm"><LogOut />Salir</Button></form>
            <ThemeToggle />
          </div>
        </nav>
      </aside>
    </>
  );
}
