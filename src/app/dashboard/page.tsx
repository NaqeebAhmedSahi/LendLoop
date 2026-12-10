"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Id } from "../../../convex/_generated/dataModel";

const CATEGORIES = [
  "power tools",
  "garden",
  "kitchen",
  "camping",
  "other",
];

export default function DashboardPage() {
  const ensureMe = useMutation(api.users.ensureMe);
  const me = useQuery(api.users.me);
  const [category, setCategory] = useState("");
  const tools = useQuery(api.tools.listAuthenticated, {
    category: category || undefined,
  });
  const myListings = useQuery(api.tools.myListings);
  const myRequests = useQuery(api.loans.myRequests);
  const incoming = useQuery(api.loans.incomingRequests);
  const adminLoans = useQuery(api.loans.adminAllLoans);
  const users = useQuery(api.users.listUsersAdmin);

  const createTool = useMutation(api.tools.create);
  const removeTool = useMutation(api.tools.remove);
  const requestBorrow = useMutation(api.loans.requestBorrow);
  const respond = useMutation(api.loans.respond);
  const markReturned = useMutation(api.loans.markReturned);
  const setTrusted = useMutation(api.users.setTrustedLender);

  const [form, setForm] = useState({
    name: "",
    category: "garden",
    condition: "good",
    description: "",
  });
  const [borrow, setBorrow] = useState({
    toolId: "" as Id<"tools"> | "",
    startDate: "",
    endDate: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void ensureMe().catch(() => undefined);
  }, [ensureMe]);

  const isAdmin = me?.role === "admin";

  const toolOptions = useMemo(
    () => (tools ?? []).filter((t) => !t.isMine && t.available),
    [tools],
  );

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createTool(form);
      setForm({ name: "", category: "garden", condition: "good", description: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create tool");
    } finally {
      setBusy(false);
    }
  }

  async function onBorrow(e: React.FormEvent) {
    e.preventDefault();
    if (!borrow.toolId) return;
    setBusy(true);
    setError("");
    try {
      await requestBorrow({
        toolId: borrow.toolId,
        startDate: borrow.startDate,
        endDate: borrow.endDate,
      });
      setBorrow({ toolId: "", startDate: "", endDate: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Borrow request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/" className="text-sm text-[var(--accent)]">
            ← LendLoop
          </Link>
          <h1 className="mt-1 text-3xl font-semibold">Dashboard</h1>
          <p className="text-sm text-[var(--muted)]">
            {me
              ? `${me.email} · role ${me.role}${me.trustedLender ? " · trusted lender" : ""}`
              : "Syncing profile…"}
          </p>
        </div>
        <UserButton afterSignOutUrl="/" />
      </header>

      {error && (
        <p className="mb-4 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="mb-3 text-lg font-semibold">List a tool</h2>
          <form className="space-y-3" onSubmit={onCreate}>
            <input
              className="input"
              placeholder="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <select
              className="input"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              className="input"
              placeholder="Condition"
              value={form.condition}
              onChange={(e) => setForm({ ...form, condition: e.target.value })}
              required
            />
            <textarea
              className="input min-h-24"
              placeholder="Short description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              required
            />
            <button className="btn btn-primary" disabled={busy} type="submit">
              Publish listing
            </button>
          </form>
        </section>

        <section className="panel p-5">
          <h2 className="mb-3 text-lg font-semibold">Request to borrow</h2>
          <form className="space-y-3" onSubmit={onBorrow}>
            <select
              className="input"
              value={borrow.toolId}
              onChange={(e) =>
                setBorrow({ ...borrow, toolId: e.target.value as Id<"tools"> })
              }
              required
            >
              <option value="">Select available tool</option>
              {toolOptions.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name} ({t.category})
                </option>
              ))}
            </select>
            <input
              className="input"
              type="date"
              value={borrow.startDate}
              onChange={(e) => setBorrow({ ...borrow, startDate: e.target.value })}
              required
            />
            <input
              className="input"
              type="date"
              value={borrow.endDate}
              onChange={(e) => setBorrow({ ...borrow, endDate: e.target.value })}
              required
            />
            <button className="btn btn-primary" disabled={busy} type="submit">
              Send request
            </button>
          </form>
        </section>
      </div>

      <section className="panel mt-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">All tools</h2>
          <select
            className="input max-w-xs"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <ul className="space-y-2">
          {(tools ?? []).map((t) => (
            <li
              key={t._id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3 py-2"
            >
              <div>
                <p className="font-medium">
                  {t.name}{" "}
                  <span className="text-sm text-[var(--muted)]">
                    · {t.category} · {t.available ? "available" : "on loan"}
                    {t.ownerTrusted ? " · trusted lender" : ""}
                  </span>
                </p>
                <p className="text-sm text-[var(--muted)]">{t.description}</p>
              </div>
              {t.isMine && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() =>
                    void removeTool({ toolId: t._id }).catch((err) =>
                      setError(err instanceof Error ? err.message : "Delete failed"),
                    )
                  }
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <LoanList title="My listings" empty="No listings yet." items={(myListings ?? []).map((t) => ({
          id: t._id,
          label: `${t.name} · ${t.available ? "available" : "on loan"}`,
        }))} />

        <LoanList
          title="My requests"
          empty="No borrow requests."
          items={(myRequests ?? []).map((l) => ({
            id: l._id,
            label: `${l.toolName} · ${l.status} · ${l.startDate}→${l.endDate}`,
          }))}
        />

        <section className="panel p-5">
          <h2 className="mb-3 text-lg font-semibold">Incoming requests</h2>
          {(incoming ?? []).length === 0 && (
            <p className="text-sm text-[var(--muted)]">No incoming requests.</p>
          )}
          <ul className="space-y-3">
            {(incoming ?? []).map((l) => (
              <li key={l._id} className="rounded-xl border border-[var(--line)] p-3">
                <p className="text-sm">
                  {l.toolName} · {l.status} · {l.startDate}→{l.endDate}
                </p>
                {l.status === "requested" && (
                  <div className="mt-2 flex gap-2">
                    <button
                      className="btn btn-primary"
                      type="button"
                      onClick={() =>
                        void respond({ loanId: l._id, decision: "approved" })
                      }
                    >
                      Approve
                    </button>
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() =>
                        void respond({ loanId: l._id, decision: "declined" })
                      }
                    >
                      Decline
                    </button>
                  </div>
                )}
                {["active", "overdue"].includes(l.status) && (
                  <button
                    className="btn btn-ghost mt-2"
                    type="button"
                    onClick={() => void markReturned({ loanId: l._id })}
                  >
                    Mark returned
                  </button>
                )}
                <AutomationTrail loanId={l._id} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      {isAdmin && (
        <section className="panel mt-6 p-5">
          <h2 className="mb-3 text-lg font-semibold">Admin</h2>
          <p className="mb-3 text-sm text-[var(--muted)]">
            View all loans and mark trusted lenders.
          </p>
          <ul className="mb-4 space-y-2">
            {(adminLoans ?? []).map((l) => (
              <li key={l._id} className="text-sm">
                {l.toolName} · {l.status} · {l.endDate}
              </li>
            ))}
          </ul>
          <ul className="space-y-2">
            {(users ?? []).map((u) => (
              <li
                key={u._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3 py-2"
              >
                <span className="text-sm">
                  {u.email} · {u.role}
                  {u.trustedLender ? " · trusted" : ""}
                </span>
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() =>
                    void setTrusted({ userId: u._id, trusted: !u.trustedLender })
                  }
                >
                  {u.trustedLender ? "Unmark trusted" : "Mark trusted lender"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function LoanList({
  title,
  empty,
  items,
}: {
  title: string;
  empty: string;
  items: { id: string; label: string }[];
}) {
  return (
    <section className="panel p-5">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {items.length === 0 && (
        <p className="text-sm text-[var(--muted)]">{empty}</p>
      )}
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="text-sm">
            {item.label}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AutomationTrail({ loanId }: { loanId: Id<"loans"> }) {
  const events = useQuery(api.loans.automationForLoan, { loanId });
  if (!events || events.length === 0) return null;
  const latest = [...events].sort((a, b) => b.createdAt - a.createdAt)[0];
  const days = Math.floor((Date.now() - latest.createdAt) / (1000 * 60 * 60 * 24));
  return (
    <p className="mt-2 text-xs text-[var(--muted)]">
      Automation: {latest.payloadSummary}
      {days === 0 ? " (today)" : ` (${days}d ago)`}
    </p>
  );
}
