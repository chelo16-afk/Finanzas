"use client";

import { Trash2 } from "lucide-react";
import { Button } from "./ui/button";

export function DeleteButton({ action, confirmText, label = "Eliminar" }: { action: () => Promise<void>; confirmText: string; label?: string }) {
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(confirmText)) e.preventDefault(); }}>
      <Button variant="destructive" size="sm" type="submit"><Trash2 />{label}</Button>
    </form>
  );
}
