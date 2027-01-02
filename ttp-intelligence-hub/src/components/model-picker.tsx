"use client";

import { Check, ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import type { ModelInfo } from "@/lib/types";
import { Button } from "./ui/button";

const perMillion = (n: number) => `$${(n * 1_000_000).toFixed(2)}`;

export function ModelPicker({ models, selected, onChange, max, emptyLabel }: {
  models: ModelInfo[];
  selected: string[];
  onChange: (ids: string[]) => void;
  max: number;
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = models.filter((m) => words.every((w) => `${m.id} ${m.name}`.toLowerCase().includes(w))).slice(0, 80);
  const label = selected.length === 0 ? emptyLabel : selected.length === 1 ? selected[0] : `${selected.length} modelos`;

  function pick(id: string) {
    if (max === 1) {
      onChange([id]);
      setOpen(false);
    } else if (selected.includes(id)) onChange(selected.filter((s) => s !== id));
    else if (selected.length < max) onChange([...selected, id]);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="outline" size="sm" type="button" className="max-w-64"><span className="truncate">{label}</span><ChevronDown /></Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" className="z-40 w-[min(26rem,90vw)] rounded-md border bg-card p-2 shadow-lg">
          <input autoFocus aria-label="Buscar modelo" placeholder="Buscar modelo (ej. claude, gemini)…" value={query} onChange={(e) => setQuery(e.target.value)}
            className="mb-2 h-9 w-full rounded-md border bg-background px-2 text-base md:text-sm" />
          {max > 1 && <p className="px-1 pb-1 text-xs text-muted-foreground">Elige de 2 a {max} modelos.</p>}
          <ul className="max-h-72 overflow-y-auto">
            {selected.length > 0 && max === 1 && (
              <li><button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => { onChange([]); setOpen(false); }}>{emptyLabel}</button></li>
            )}
            {shown.map((m) => (
              <li key={m.id}>
                <button type="button" aria-pressed={selected.includes(m.id)} onClick={() => pick(m.id)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted">
                  <Check className={selected.includes(m.id) ? "size-4 shrink-0" : "size-4 shrink-0 opacity-0"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{m.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{m.id}</span>
                  </span>
                  <span className="shrink-0 text-right text-[11px] text-muted-foreground">{perMillion(m.promptPrice)} / {perMillion(m.completionPrice)}<br />por 1M</span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="p-2 text-sm text-muted-foreground">Sin resultados.</li>}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
