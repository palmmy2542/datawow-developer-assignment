"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { HomeIcon, InboxIcon, RefreshIcon, LogOutIcon } from "./icons";
import type { ComponentType } from "react";

interface NavItem {
  href: string;
  label: string;
  Icon: ComponentType<{ size?: number }>;
}

export function SidebarNav({ shell }: { shell: "USER" | "ADMIN" }) {
  const pathname = usePathname();
  const { session, logout } = useAuth();

  const items: NavItem[] =
    shell === "ADMIN"
      ? [
          { href: "/admin/concerts", label: "Home", Icon: HomeIcon },
          { href: "/admin/audit", label: "History", Icon: InboxIcon },
          { href: "/concerts", label: "Switch to user", Icon: RefreshIcon },
        ]
      : [
          { href: "/concerts", label: "Home", Icon: HomeIcon },
          ...(session?.role === "ADMIN"
            ? [{ href: "/admin/concerts", label: "Switch to Admin", Icon: RefreshIcon }]
            : []),
        ];

  const linkClass = (active: boolean) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-base whitespace-nowrap transition-colors ${
      active ? "bg-[#eaf5f9] font-medium text-accent" : "text-foreground hover:bg-black/[0.04]"
    }`;

  return (
    <>
      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 overflow-x-auto border-b border-border-soft bg-surface px-4 py-3 md:hidden">
        <span className="shrink-0 text-lg font-semibold">{shell === "ADMIN" ? "Admin" : "User"}</span>
        <nav className="flex items-center gap-1">
          {items.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className={linkClass(pathname === href)}>
              <Icon size={18} />
              <span className="hidden sm:inline">{label}</span>
            </Link>
          ))}
          <button onClick={logout} className={linkClass(false)}>
            <LogOutIcon size={18} />
          </button>
        </nav>
      </header>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-10 hidden w-60 flex-col justify-between border-r border-border-soft bg-surface py-10 md:flex">
        <div className="flex flex-col gap-8 px-6">
          <h1 className="text-3xl font-semibold">{shell === "ADMIN" ? "Admin" : "User"}</h1>
          <nav className="flex flex-col gap-1">
            {items.map(({ href, label, Icon }) => (
              <Link key={href} href={href} className={linkClass(pathname === href)}>
                <Icon size={20} />
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="px-6">
          <button onClick={logout} className={linkClass(false)}>
            <LogOutIcon size={20} />
            Logout
          </button>
        </div>
      </aside>
    </>
  );
}
