import { AccessCard } from "@/components/AccessCard";
import { ShieldIcon, UsersIcon } from "@/components/icons";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="flex items-center gap-3 px-6 py-6 sm:px-10">
        <span className="h-6 w-6 rounded-full bg-brand" />
        <span className="text-xl font-semibold text-brand">BRAND</span>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-3xl text-center">
          <h1 className="text-3xl font-semibold sm:text-5xl">
            Select Access Level
          </h1>

          <p className="mt-3 text-base sm:text-xl">
            Choose how you&apos;d like to continue.
          </p>

          <div className="mt-12 grid gap-6 sm:grid-cols-2">
            <AccessCard
              href="/login?intent=user"
              title="User"
              description="Browse concerts and reserve a free seat."
              buttonText="Enter Workspace"
              icon={<UsersIcon size={64} />}
            />

            <AccessCard
              href="/login?intent=admin"
              title="Administrator"
              description="Manage concert listings and view the audit log."
              buttonText="Enter Portal"
              icon={<ShieldIcon size={64} />}
              variant="brand"
            />
          </div>
        </div>
      </main>
    </div>
  );
}
