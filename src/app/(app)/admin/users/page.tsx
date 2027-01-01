import Link from "next/link";
import { Search, X } from "lucide-react";
import { getAdminUsers } from "@/lib/admin";
import { getCurrentUser } from "@/lib/auth";
import { AdminUsersView } from "@/components/admin/admin-users-view";

export const metadata = { title: "Users" };
export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const [users, admin] = await Promise.all([getAdminUsers(q), getCurrentUser()]);

  const plusCount = users.filter((u) => u.plan === "PLUS").length;
  const adminCount = users.filter((u) => u.role === "ADMIN").length;

  return (
    <div className="space-y-4">
      <div className="card-flat flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-ink">Accounts</h2>
          <p className="mt-0.5 text-xs text-muted">
            {users.length} {users.length === 1 ? "account" : "accounts"}
            {q ? ` matching “${q}”` : ""} · {plusCount} Plus · {adminCount} admin{adminCount === 1 ? "" : "s"}
          </p>
        </div>
        <form action="/admin/users" method="get" className="flex w-full items-center gap-2 sm:w-auto" role="search">
          <div className="relative flex-1 sm:w-[260px]">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search name, email or username"
              aria-label="Search users"
              className="input h-10 pl-9 text-sm"
            />
          </div>
          <button type="submit" className="btn btn-primary h-10">
            Search
          </button>
          {q && (
            <Link href="/admin/users" className="btn btn-ghost btn-icon h-10 w-10" aria-label="Clear user search" title="Clear search">
              <X size={16} />
            </Link>
          )}
        </form>
      </div>

      <AdminUsersView users={users} currentAdminId={admin?.id ?? ""} />
    </div>
  );
}
