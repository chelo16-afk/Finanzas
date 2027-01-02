"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="p-6 text-sm">
      <p className="mb-3">Algo falló al cargar esta página. Revisa la conexión con Supabase y los registros del servidor.</p>
      <Button onClick={reset}>Reintentar</Button>
    </div>
  );
}
