"use client";

import Link from "next/link";
import { SignInButton, SignedIn, SignedOut } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export default function HomePage() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="mb-12 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm tracking-[0.2em] text-[var(--accent)] uppercase">
            LendLoop
          </p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight md:text-5xl">
            Borrow what you need.
            <br />
            Lend what you don’t.
          </h1>
          <p className="mt-4 max-w-xl text-[var(--muted)]">
            A neighborhood tool-lending board with signed webhooks, role-based
            access, and overdue reminders handled by n8n.
          </p>
        </div>
        <div className="flex gap-3">
          <SignedOut>
            <SignInButton mode="modal">
              <button className="btn btn-primary">Sign in to lend or borrow</button>
            </SignInButton>
          </SignedOut>
          <SignedIn>
            <Link href="/dashboard" className="btn btn-primary">
              Open dashboard
            </Link>
          </SignedIn>
        </div>
      </header>

      <section className="panel p-6">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Available tools</h2>
            <p className="text-sm text-[var(--muted)]">
              Public view shows name and category only — no owner details.
            </p>
          </div>
        </div>

        {!tools && (
          <p className="text-sm text-[var(--muted)]">Loading catalog…</p>
        )}

        {tools && tools.length === 0 && (
          <p className="text-sm text-[var(--muted)]">
            No tools listed yet. Sign in to add the first one.
          </p>
        )}

        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {tools?.map((tool) => (
            <li
              key={tool._id}
              className="rounded-xl border border-[var(--line)] bg-[#0c1310] px-4 py-3"
            >
              <p className="font-medium">{tool.name}</p>
              <p className="text-sm text-[var(--muted)]">{tool.category}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
