import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc } from "../_generated/dataModel";

type Ctx = QueryCtx | MutationCtx;

export async function requireIdentity(ctx: Ctx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthenticated");
  }
  return identity;
}

export async function getCurrentUser(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject))
    .unique();
}

export async function requireUser(ctx: Ctx): Promise<Doc<"users">> {
  const user = await getCurrentUser(ctx);
  if (!user) {
    throw new Error("User profile missing — call users.ensureMe first");
  }
  return user;
}

export function assertAdmin(user: Doc<"users">) {
  if (user.role !== "admin") {
    throw new Error("Forbidden: admin role required");
  }
}

export function canManageTool(user: Doc<"users">, tool: Doc<"tools">) {
  return user.role === "admin" || tool.ownerId === user._id;
}

export function canActOnLoan(user: Doc<"users">, loan: Doc<"loans">) {
  return (
    user.role === "admin" ||
    loan.lenderId === user._id ||
    loan.borrowerId === user._id
  );
}
