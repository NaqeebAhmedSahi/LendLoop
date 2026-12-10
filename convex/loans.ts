import { mutation, query, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { getCurrentUser, requireUser } from "./lib/auth";
import { signPayload } from "./lib/hmac";

async function notifyN8n(
  eventType: string,
  payload: Record<string, unknown>,
) {
  const webhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!webhookUrl || !secret) {
    console.log("n8n webhook not configured; skipping outbound notify", eventType);
    return;
  }

  const body = JSON.stringify({ eventType, ...payload });
  const timestamp = String(Date.now());
  const signature = await signPayload(secret, body, timestamp);

  await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-LendLoop-Timestamp": timestamp,
      "X-LendLoop-Signature": signature,
    },
    body,
  });
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

export const incomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

export const adminAllLoans = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user || user.role !== "admin") return [];
    const loans = await ctx.db.query("loans").collect();
    return await enrichLoans(ctx, loans);
  },
});

export const automationForLoan = query({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];
    const loan = await ctx.db.get(args.loanId);
    if (!loan) return [];
    if (
      user.role !== "admin" &&
      loan.lenderId !== user._id &&
      loan.borrowerId !== user._id
    ) {
      return [];
    }
    return await ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", args.loanId))
      .collect();
  },
});

async function enrichLoans(
  ctx: { db: { get: (id: any) => Promise<any> } },
  loans: any[],
) {
  return Promise.all(
    loans.map(async (loan) => {
      const tool = await ctx.db.get(loan.toolId);
      return { ...loan, toolName: tool?.name ?? "Unknown tool" };
    }),
  );
}

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const borrower = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found");
    if (!tool.available) throw new Error("Tool unavailable");
    if (tool.ownerId === borrower._id) throw new Error("Cannot borrow your own tool");

    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      borrowerId: borrower._id,
      lenderId: tool.ownerId,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "requested",
    });

    const lender = await ctx.db.get(tool.ownerId);
    await ctx.scheduler.runAfter(0, internal.loans.dispatchStatusNotify, {
      loanId,
      eventType: "loan.requested",
      notifyEmail: lender?.email,
    });

    return loanId;
  },
});

export const respond = mutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found");
    if (loan.lenderId !== user._id && user.role !== "admin") {
      throw new Error("Forbidden");
    }
    if (loan.status !== "requested") throw new Error("Loan is not pending");

    const nextStatus = args.decision === "approved" ? "approved" : "declined";
    await ctx.db.patch(loan._id, { status: nextStatus });

    if (args.decision === "approved") {
      await ctx.db.patch(loan.toolId, { available: false });
      await ctx.db.patch(loan._id, { status: "active" });
    }

    const borrower = await ctx.db.get(loan.borrowerId);
    await ctx.scheduler.runAfter(0, internal.loans.dispatchStatusNotify, {
      loanId: loan._id,
      eventType: `loan.${args.decision}`,
      notifyEmail: borrower?.email,
    });
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found");
    if (loan.lenderId !== user._id && user.role !== "admin") {
      throw new Error("Forbidden");
    }
    if (!["active", "approved", "overdue"].includes(loan.status)) {
      throw new Error("Loan cannot be marked returned");
    }
    await ctx.db.patch(loan._id, { status: "returned" });
    await ctx.db.patch(loan.toolId, { available: true });

    const borrower = await ctx.db.get(loan.borrowerId);
    await ctx.scheduler.runAfter(0, internal.loans.dispatchStatusNotify, {
      loanId: loan._id,
      eventType: "loan.returned",
      notifyEmail: borrower?.email,
    });
  },
});

export const dispatchStatusNotify = internalMutation({
  args: {
    loanId: v.id("loans"),
    eventType: v.string(),
    notifyEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) return;
    const tool = await ctx.db.get(loan.toolId);
    await notifyN8n(args.eventType, {
      loanId: loan._id,
      status: loan.status,
      toolName: tool?.name,
      notifyEmail: args.notifyEmail ?? null,
      endDate: loan.endDate,
    });
  },
});
