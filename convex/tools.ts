import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { canManageTool, getCurrentUser, requireUser } from "./lib/auth";

/** Public catalog — name + category only (no owner PII). */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_available", (q) => q.eq("available", true))
      .collect();
    return tools.map((t) => ({
      _id: t._id,
      name: t.name,
      category: t.category,
    }));
  },
});

/** Authenticated catalog with availability + optional category filter. */
export const listAuthenticated = query({
  args: { category: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    let tools = await ctx.db.query("tools").collect();
    if (args.category) {
      tools = tools.filter((t) => t.category === args.category);
    }

    return await Promise.all(
      tools.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          ...t,
          ownerTrusted: owner?.trustedLender ?? false,
          isMine: t.ownerId === user._id,
        };
      }),
    );
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const name = args.name.trim();
    if (!name || name.length > 120) throw new Error("Invalid tool name");
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name,
      category: args.category.trim() || "other",
      condition: args.condition.trim() || "good",
      description: args.description.trim().slice(0, 1000),
      available: true,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.optional(v.string()),
    category: v.optional(v.string()),
    condition: v.optional(v.string()),
    description: v.optional(v.string()),
    available: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found");
    if (!canManageTool(user, tool)) throw new Error("Forbidden");

    const { toolId, ...patch } = args;
    const cleaned: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(patch)) {
      if (val !== undefined) cleaned[k] = typeof val === "string" ? val.trim() : val;
    }
    await ctx.db.patch(toolId, cleaned);
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found");
    if (!canManageTool(user, tool)) throw new Error("Forbidden");

    const openLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();
    const blocking = openLoans.some((l) =>
      ["requested", "approved", "active", "overdue"].includes(l.status),
    );
    if (blocking) throw new Error("Cannot delete tool with open loans");

    await ctx.db.delete(args.toolId);
  },
});
