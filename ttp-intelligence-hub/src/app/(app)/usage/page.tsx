import Link from "next/link";
import { Page } from "@/components/page";
import { requireMember } from "@/lib/auth";
import { effectiveLimit, serverCaps } from "@/lib/limits";
import { formatUsd } from "@/lib/utils";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Monterrey" }).format(new Date());

export default async function UsagePage() {
  const { supabase } = await requireMember();
  const day = today();
  const [days, byConversation, settings] = await Promise.all([
    supabase.from("usage_by_day").select("day,cost_usd").gte("day", `${day.slice(0, 7)}-01`),
    supabase.from("usage_by_conversation").select("*").order("last_used", { ascending: false }).limit(100),
    supabase.from("user_settings").select("daily_limit_usd,monthly_limit_usd").maybeSingle(),
  ]);
  const error = days.error ?? byConversation.error ?? settings.error;
  if (error) throw new Error(error.message);

  const caps = serverCaps();
  const spent = (from: string) => days.data!.filter((d) => d.day >= from).reduce((sum, d) => sum + Number(d.cost_usd), 0);
  const cards = [
    { label: "Hoy", value: spent(day), limit: effectiveLimit(settings.data?.daily_limit_usd, caps.dailyUsd) },
    { label: "Este mes", value: spent(`${day.slice(0, 7)}-01`), limit: effectiveLimit(settings.data?.monthly_limit_usd, caps.monthlyUsd) },
  ];

  return (
    <Page title="Consumo" description="Tokens y costo por conversación. La cifra oficial es la de tu cuenta de OpenRouter.">
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border p-4">
            <p className="text-sm text-muted-foreground">{c.label}</p>
            <p className="text-2xl font-semibold">{formatUsd(c.value)}</p>
            <p className="text-xs text-muted-foreground">Límite: {formatUsd(c.limit)}</p>
            <progress className="mt-2 h-1.5 w-full" value={Math.min(c.value, c.limit)} max={c.limit || 1} />
          </div>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Conversación</th><th className="pr-3 text-right font-medium">Llamadas</th>
            <th className="pr-3 text-right font-medium">Tokens entrada</th><th className="pr-3 text-right font-medium">Tokens salida</th>
            <th className="text-right font-medium">Costo</th>
          </tr></thead>
          <tbody>
            {byConversation.data!.map((r) => (
              <tr key={r.conversation_id ?? "deleted"} className="border-b">
                <td className="max-w-64 truncate py-2 pr-3">{r.conversation_id ? <Link className="underline" href={`/c/${r.conversation_id}`}>{r.title}</Link> : "Conversaciones eliminadas"}</td>
                <td className="pr-3 text-right">{r.requests}</td><td className="pr-3 text-right">{r.prompt_tokens}</td>
                <td className="pr-3 text-right">{r.completion_tokens}</td>
                <td className="whitespace-nowrap text-right">{formatUsd(Number(r.cost_usd))}{r.estimated && " *"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {byConversation.data!.length === 0 && <p className="py-3 text-sm text-muted-foreground">Todavía no hay consumo.</p>}
        <p className="pt-2 text-xs text-muted-foreground">* Incluye cifras estimadas (respuestas detenidas, con error o aún en curso).</p>
      </div>
    </Page>
  );
}
