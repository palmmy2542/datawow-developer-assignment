import type { ReactNode } from "react";
import { SidebarNav } from "./SidebarNav";

export function DashboardShell({
  shell,
  children,
}: {
  shell: "USER" | "ADMIN";
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <SidebarNav shell={shell} />
      <main className="md:ml-60">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 md:px-12 md:py-16">
          {children}
        </div>
      </main>
    </div>
  );
}
