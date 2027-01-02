import * as React from "react";
import { cn } from "@/lib/utils";

const field = "w-full rounded-md border bg-background px-3 text-base md:text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input className={cn(field, "h-9", className)} {...p} />;
export const Textarea = ({ className, ...p }: React.ComponentProps<"textarea">) => <textarea className={cn(field, "py-2", className)} {...p} />;
export const Select = ({ className, ...p }: React.ComponentProps<"select">) => <select className={cn(field, "h-9", className)} {...p} />;

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block space-y-1.5">
    <span className="text-sm font-medium">{label}</span>
    {children}
    {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
  </label>
);
