import { redirect } from "next/navigation";
import { signIn, signOut } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { getMember } from "@/lib/auth";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { user, isMember } = await getMember();
  if (isMember) redirect("/");
  const { error } = await searchParams;

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-6">
        <h1 className="text-lg font-semibold">TTP Intelligence Hub</h1>
        {user ? (
          <form action={signOut} className="space-y-3">
            <p className="text-sm">Tu cuenta existe pero no está autorizada. Pide al administrador que te agregue a la tabla <code>members</code> (ver README).</p>
            <Button variant="outline" className="w-full">Cerrar sesión</Button>
          </form>
        ) : (
          <form action={signIn} className="space-y-3">
            {error && <p role="alert" className="text-sm text-destructive">Correo o contraseña incorrectos.</p>}
            <Field label="Correo"><Input name="email" type="email" autoComplete="email" required /></Field>
            <Field label="Contraseña"><Input name="password" type="password" autoComplete="current-password" required /></Field>
            <Button className="w-full">Entrar</Button>
          </form>
        )}
      </div>
    </main>
  );
}
