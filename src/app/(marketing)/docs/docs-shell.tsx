import { DocsSidebar } from "./docs-sidebar";

export function DocsShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)]">
      <DocsSidebar />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-6 py-10 md:py-12">{children}</div>
      </div>
    </div>
  );
}
