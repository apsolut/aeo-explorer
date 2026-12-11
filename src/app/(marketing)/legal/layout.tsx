export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16 sm:py-20">
      <div className="mb-10 rounded-xl border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
        AEO Explorer is a portfolio project in public beta, operated by a solo developer. The
        Imprint, Privacy Policy, and Terms on these pages are operative for the free beta. Please
        don&apos;t put sensitive personal or business data into the showcase.
      </div>
      <article className="flex flex-col gap-4 [&_a]:underline [&_a]:underline-offset-4 [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_li]:text-sm [&_li]:text-muted-foreground [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-muted-foreground">
        {children}
      </article>
    </main>
  );
}
