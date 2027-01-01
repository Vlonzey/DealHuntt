"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  LayoutDashboard,
  Plug,
  Shield,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/format";

const TABS: { href: string; label: string; icon: LucideIcon; exact?: boolean }[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/catalog", label: "Catalog", icon: Boxes },
  { href: "/admin/integrations", label: "Integrations", icon: Plug },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/errors", label: "Errors & email", icon: AlertTriangle },
];

export function AdminNav({ adminName }: { adminName: string }) {
  const pathname = usePathname() || "/admin";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <Shield size={13} aria-hidden /> Operations console
          </p>
          <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Admin</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Signed in as <strong className="text-ink">{adminName}</strong>. Every admin change is recorded in the audit log. Seeded products and
            sample offers are demo data.
          </p>
        </div>
        <span className="badge badge-demo">Admin only</span>
      </div>

      <nav aria-label="Admin sections" className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = tab.exact ? pathname === tab.href : pathname === tab.href || pathname.startsWith(tab.href + "/");
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition",
                active
                  ? "border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-accent/12 text-accent-text"
                  : "border-line bg-panel-2 text-muted hover:border-[var(--line-strong)] hover:text-ink"
              )}
            >
              <Icon size={14} aria-hidden /> {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
