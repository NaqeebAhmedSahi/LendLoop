import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";

/** Loans past endDate that are still active/approved. */
export const listOverdueInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = new Date().toISOString().slice(0, 10);
    const active = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .collect();
    const overdueMarked = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "overdue"))
      .collect();

    const candidates = [...active, ...overdueMarked].filter(
      (l) => l.endDate < today,
    );

    return Promise.all(
      candidates.map(async (loan) => {
        const borrower = await ctx.db.get(loan.borrowerId);
        const tool = await ctx.db.get(loan.toolId);
        return {
          loanId: loan._id,
          endDate: loan.endDate,
          status: loan.status,
          toolName: tool?.name,
          borrowerEmail: borrower?.email,
        };
      }),
    );
  },
});

export const recordReminder = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    summary: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey),
      )
      .unique();

    if (existing) {
      return { ok: true, deduped: true, eventId: existing._id };
    }

    const loan = await ctx.db.get(args.loanId as Id<"loans">);
    if (!loan) {
      return { ok: false, error: "loan_not_found" };
    }

    if (loan.status === "active") {
      await ctx.db.patch(loan._id, {
        status: "overdue",
        lastReminderAt: Date.now(),
        lastReminderKey: args.idempotencyKey,
      });
    } else {
      await ctx.db.patch(loan._id, {
        lastReminderAt: Date.now(),
        lastReminderKey: args.idempotencyKey,
      });
    }

    const eventId = await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType: "reminder.sent",
      idempotencyKey: args.idempotencyKey,
      payloadSummary: args.summary.slice(0, 500),
      createdAt: Date.now(),
    });

    return { ok: true, deduped: false, eventId };
  },
});
