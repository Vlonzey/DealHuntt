"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Crown, FlaskConical, MailWarning, Shield, ShieldOff, UserRound } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDate } from "@/lib/format";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";

export interface AdminUserRow {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: string;
  emailVerified: boolean;
  createdAt: string;
  plan: "FREE" | "PLUS";
  subscriptionStatus: string;
  cancelAtPeriodEnd: boolean;
  provider: string;
  wishlistCount: number;
  alertCount: number;
  sessionCount: number;
  searchCount: number;
  theme: string;
}

type PendingAction =
  | { kind: "role"; user: AdminUserRow; next: "USER" | "ADMIN" }
  | { kind: "plan"; user: AdminUserRow; next: "FREE" | "PLUS" };

export function AdminUsersView({ users: initialUsers, currentAdminId }: { users: AdminUserRow[]; currentAdminId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [users, setUsers] = useState(initialUsers);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  async function applyAction(action: PendingAction) {
    setBusy(action.user.id);
    try {
      const payload = action.kind === "role" ? { role: action.next } : { plan: action.next };
      await apiFetch(`/api/admin/users/${encodeURIComponent(action.user.id)}`, { method: "PATCH", json: payload });
      setUsers((prev) =>
        prev.map((u) => {
          if (u.id !== action.user.id) return u;
          if (action.kind === "role") return { ...u, role: action.next };
          return {
            ...u,
            plan: action.next,
            provider: "sandbox",
            subscriptionStatus: action.next === "PLUS" ? "ACTIVE" : "CANCELED",
            cancelAtPeriodEnd: false,
          };
        })
      );
      toast(
        action.kind === "role"
          ? `${action.user.displayName} is now ${action.next === "ADMIN" ? "an administrator" : "a standard user"}.`
          : action.next === "PLUS"
            ? `${action.user.displayName} was granted DEAL HUNT PLUS in test mode for 30 days.`
            : `${action.user.displayName} was moved to the Free plan.`,
        "success"
      );
      setPending(null);
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't update that user."), "error");
      setPending(null);
    } finally {
      setBusy(null);
    }
  }

  if (users.length === 0) {
    return (
      <div className="card px-5 py-10 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-3 text-muted">
          <UserRound size={22} aria-hidden />
        </span>
        <p className="mt-3 font-display text-lg font-bold text-ink">No users match that search</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">Try a different name, email or username, or clear the search.</p>
      </div>
    );
  }

  return (
    <>
      <div className="table-wrap">
        <table className="table-clean min-w-[1080px]">
          <thead>
            <tr>
              <th scope="col">User</th>
              <th scope="col">Role</th>
              <th scope="col">Plan</th>
              <th scope="col">Email</th>
              <th scope="col">Activity</th>
              <th scope="col">Joined</th>
              <th scope="col" className="text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.id === currentAdminId;
              const rowBusy = busy === u.id;
              return (
                <tr key={u.id} className={cn(rowBusy && "opacity-60")}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel-3 font-display text-xs font-bold text-ink">
                        {(u.displayName || u.email).slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-ink">
                          {u.displayName} {isSelf && <span className="badge badge-accent ml-1">You</span>}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {u.email} · @{u.username}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td>
                    {u.role === "ADMIN" ? (
                      <span className="badge badge-accent">
                        <Shield size={10} aria-hidden /> Admin
                      </span>
                    ) : (
                      <span className="badge badge-soft">User</span>
                    )}
                  </td>
                  <td>
                    <div className="flex flex-col items-start gap-1">
                      {u.plan === "PLUS" ? (
                        <span className="badge badge-plus">
                          <Crown size={10} aria-hidden /> Plus
                        </span>
                      ) : (
                        <span className="badge badge-soft">Free</span>
                      )}
                      <span className="text-[0.68rem] font-semibold text-faint">
                        {u.subscriptionStatus.toLowerCase().replace(/_/g, " ")}
                        {u.cancelAtPeriodEnd ? " · cancels at period end" : ""} · {u.provider === "stripe" ? "Stripe" : "sandbox/test"}
                      </span>
                    </div>
                  </td>
                  <td>
                    {u.emailVerified ? (
                      <span className="badge badge-success">
                        <BadgeCheck size={10} aria-hidden /> Verified
                      </span>
                    ) : (
                      <span className="badge badge-demo">
                        <MailWarning size={10} aria-hidden /> Unverified
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-xs text-muted">
                    {u.wishlistCount} saved · {u.alertCount} alerts
                    <span className="block text-faint">
                      {u.sessionCount} sessions · {u.searchCount} searches
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-xs text-muted">{formatDate(u.createdAt, { month: "short", day: "numeric", year: "numeric" })}</td>
                  <td>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {u.role === "ADMIN" ? (
                        <button
                          type="button"
                          onClick={() => setPending({ kind: "role", user: u, next: "USER" })}
                          disabled={isSelf || rowBusy}
                          className="btn btn-secondary btn-sm"
                          title={isSelf ? "You can't change your own role" : "Remove administrator access"}
                        >
                          {rowBusy ? <Spinner size={13} /> : <ShieldOff size={13} aria-hidden />} Make user
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPending({ kind: "role", user: u, next: "ADMIN" })}
                          disabled={rowBusy}
                          className="btn btn-secondary btn-sm"
                          title="Grant administrator access"
                        >
                          {rowBusy ? <Spinner size={13} /> : <Shield size={13} aria-hidden />} Make admin
                        </button>
                      )}
                      {u.plan === "PLUS" ? (
                        <button
                          type="button"
                          onClick={() => setPending({ kind: "plan", user: u, next: "FREE" })}
                          disabled={rowBusy}
                          className="btn btn-secondary btn-sm"
                          title="Move this account to the Free plan"
                        >
                          {rowBusy ? <Spinner size={13} /> : <Crown size={13} aria-hidden />} Move to Free
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPending({ kind: "plan", user: u, next: "PLUS" })}
                          disabled={rowBusy}
                          className="btn btn-secondary btn-sm"
                          title="Grant 30 days of Plus in test mode (no charge)"
                        >
                          {rowBusy ? <Spinner size={13} /> : <FlaskConical size={13} aria-hidden />} Grant test Plus
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="flex items-start gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-faint">
        <FlaskConical size={14} className="mt-0.5 shrink-0" aria-hidden />
        Admin plan changes use sandbox / test-mode subscriptions: granting Plus gives 30 days with no charge and records a clearly labelled sandbox
        payment event; notifications are sent to the affected user. Role and plan changes are written to the audit log.
      </p>

      {/* Confirm modal */}
      <Modal
        open={Boolean(pending)}
        onClose={() => {
          if (!busy) setPending(null);
        }}
        title={
          pending?.kind === "role"
            ? pending.next === "ADMIN"
              ? "Grant administrator access?"
              : "Remove administrator access?"
            : pending?.next === "PLUS"
              ? "Grant DEAL HUNT PLUS (test mode)?"
              : "Move account to the Free plan?"
        }
        size="sm"
      >
        {pending && (
          <>
            <p className="text-sm leading-relaxed text-muted">
              <strong className="text-ink">{pending.user.displayName}</strong> ({pending.user.email})
              {pending.kind === "role" ? (
                pending.next === "ADMIN" ? (
                  <> will get full access to this admin console, including catalog, users, integrations and error logs.</>
                ) : (
                  <> will lose access to the admin console and return to a standard account.</>
                )
              ) : pending.next === "PLUS" ? (
                <>
                  {" "}
                  will be upgraded to DEAL HUNT PLUS in <strong className="text-ink">test mode for 30 days</strong>. No payment is collected; a
                  sandbox payment event of $15.00 (test data) is recorded.
                </>
              ) : (
                <>
                  {" "}
                  will be downgraded to Free immediately. Their saved items, collections, alerts and prompts are kept; Plus-only abilities stop
                  applying. Any Stripe subscription isn&apos;t canceled by this action.
                </>
              )}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button type="button" onClick={() => setPending(null)} disabled={Boolean(busy)} className="btn btn-ghost">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void applyAction(pending)}
                disabled={Boolean(busy)}
                className={cn("btn", pending.kind === "plan" && pending.next === "FREE" ? "btn-danger" : "btn-primary")}
              >
                {busy ? <Spinner size={15} /> : null}
                {pending.kind === "role"
                  ? pending.next === "ADMIN"
                    ? "Make administrator"
                    : "Remove admin access"
                  : pending.next === "PLUS"
                    ? "Grant test Plus"
                    : "Move to Free"}
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
