export function Page({ title, description, searchParams, children }: {
  title: string;
  description: string;
  searchParams?: { ok?: string; error?: string };
  children: React.ReactNode;
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <header>
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </header>
        {searchParams?.error && <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{searchParams.error}</p>}
        {searchParams?.ok && <p role="status" className="rounded-md border p-3 text-sm">Cambios guardados.</p>}
        {children}
      </div>
    </div>
  );
}

export type PageProps = { searchParams: Promise<{ ok?: string; error?: string }> };
