import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { isTimestampFresh, verifySignature } from "./lib/hmac";

const http = httpRouter();

/**
 * GET /overdue — n8n scheduled workflow polls this.
 * Secured with HMAC headers using an empty body + timestamp.
 */
http.route({
  path: "/overdue",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!secret) {
      return new Response("Webhook secret not configured", { status: 500 });
    }

    const timestamp = request.headers.get("X-LendLoop-Timestamp") ?? "";
    const signature = request.headers.get("X-LendLoop-Signature") ?? "";
    if (!isTimestampFresh(timestamp)) {
      return new Response("Stale timestamp", { status: 401 });
    }
    const ok = await verifySignature(secret, "", timestamp, signature);
    if (!ok) return new Response("Invalid signature", { status: 401 });

    const overdue = await ctx.runQuery(internal.automation.listOverdueInternal, {});
    return Response.json({ overdue });
  }),
});

/**
 * POST /reminders — n8n write-back after sending a reminder.
 * Idempotent via idempotencyKey.
 */
http.route({
  path: "/reminders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!secret) {
      return new Response("Webhook secret not configured", { status: 500 });
    }

    const timestamp = request.headers.get("X-LendLoop-Timestamp") ?? "";
    const signature = request.headers.get("X-LendLoop-Signature") ?? "";
    const body = await request.text();

    if (!isTimestampFresh(timestamp)) {
      return new Response("Stale timestamp", { status: 401 });
    }
    const ok = await verifySignature(secret, body, timestamp, signature);
    if (!ok) return new Response("Invalid signature", { status: 401 });

    let parsed: {
      loanId: string;
      idempotencyKey: string;
      summary?: string;
    };
    try {
      parsed = JSON.parse(body);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    if (!parsed.loanId || !parsed.idempotencyKey) {
      return new Response("loanId and idempotencyKey required", { status: 400 });
    }

    const result = await ctx.runMutation(internal.automation.recordReminder, {
      loanId: parsed.loanId as any,
      idempotencyKey: parsed.idempotencyKey,
      summary: parsed.summary ?? "Reminder sent",
    });

    return Response.json(result);
  }),
});

export default http;
