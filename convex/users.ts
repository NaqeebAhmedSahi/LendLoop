import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUser, requireIdentity, requireUser, assertAdmin } from "./lib/auth";

/** Upsert the signed-in Clerk user into our users table. First user can be promoted to admin via env bootstrap. */
export const ensureMe = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: identity.email ?? existing.email,
        name: identity.name ?? existing.name,
      });
      return existing._id;
    }

    const bootstrapAdmin = process.env.BOOTSTRAP_ADMIN_CLERK_ID === identity.subject;

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: identity.email ?? "unknown@example.com",
      name: identity.name,
      role: bootstrapAdmin ? "admin" : "member",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    return await getCurrentUser(ctx);
  },
});

export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    trusted: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    assertAdmin(actor);
    await ctx.db.patch(args.userId, { trustedLender: args.trusted });
  },
});

export const listUsersAdmin = query({
  args: {},
  handler: async (ctx) => {
    const actor = await getCurrentUser(ctx);
    if (!actor || actor.role !== "admin") return [];
    return await ctx.db.query("users").collect();
  },
});
