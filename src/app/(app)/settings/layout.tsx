import { SettingsNav } from "@/features/settings/shell";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-6 md:px-8 md:py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Settings</h1>
        <p className="text-fg-muted mt-1 text-sm">
          Manage your profile, workspace billing, developer access and preferences.
        </p>
      </div>
      <div className="flex flex-col gap-6 md:flex-row md:gap-10">
        <aside className="md:sticky md:top-20 md:w-52 md:shrink-0 md:self-start">
          <SettingsNav />
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
