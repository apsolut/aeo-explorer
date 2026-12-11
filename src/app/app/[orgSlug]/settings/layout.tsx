export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  // One shared content column for every settings tab: same left edge AND same
  // right boundary, so forms, danger zones, tables and cards all line up.
  return (
    <div className="flex w-full max-w-3xl flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      {children}
    </div>
  );
}
