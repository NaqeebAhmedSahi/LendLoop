# LendLoop

**Borrow what you need. Lend what you don’t.**

Fluence take-home: neighborhood tool-lending board with Clerk auth, Convex backend (RBAC enforced in mutations), and n8n automation secured by HMAC-signed webhooks.

## Stack

- **Next.js 15** (App Router) + TypeScript + Tailwind
- **Clerk** authentication
- **Convex** data + HTTP actions
- **n8n** (Docker) for request notifications + daily overdue reminders

## Architecture

```
Browser ──► Next.js (Clerk session)
              │
              ▼
           Convex
        (tools / loans / users)
              │  HMAC-signed POST
              ▼
             n8n  ──► mock notify (email/Slack swap-in)
              │  HMAC-signed GET /overdue + POST /reminders
              ▼
           Convex HTTP actions
```

### Security choices

| Concern | Approach |
|---|---|
| AuthN | Clerk JWT validated by Convex (`auth.config.ts`) |
| AuthZ | Server-side checks in Convex mutations (owner / party / admin) — not UI-only |
| Public catalog | Returns **name + category only** (no owner PII) |
| Webhooks | `timestamp.body` HMAC-SHA256 + 5-minute freshness window |
| Secrets | Env vars / n8n credentials — **not** in exported workflow JSON |
| Idempotency | Reminder write-backs keyed by `reminder:{loanId}:{YYYY-MM-DD}` |
| Failures | Overdue workflow routes HTTP errors to an error hook (wire n8n Error Trigger in prod) |

### Roles

- **member** — create/edit/delete own listings; request borrows; approve/decline incoming; mark own loans returned
- **admin** — all member powers + view all loans + mark Trusted Lender  
  Bootstrap: set Convex env `BOOTSTRAP_ADMIN_CLERK_ID` to your Clerk user id before first `ensureMe`.

## Local setup

### 1. App deps

```bash
npm install --legacy-peer-deps
cp .env.example .env.local
```

### 2. Clerk

1. Create a Clerk application.
2. Enable a JWT template named **`convex`**.
3. Put publishable/secret keys in `.env.local`.
4. Note the Frontend API issuer domain for Convex auth config.

### 3. Convex

```bash
npx convex dev
```

Set Convex environment variables:

- `CLERK_JWT_ISSUER_DOMAIN` (also used via `auth.config.ts`)
- `N8N_WEBHOOK_SECRET`
- `N8N_REQUEST_WEBHOOK_URL` (n8n webhook URL after import)
- `BOOTSTRAP_ADMIN_CLERK_ID` (optional)

Copy `NEXT_PUBLIC_CONVEX_URL` into `.env.local`.

### 4. n8n

```bash
docker compose up -d
# UI: http://localhost:5678
```

Import:

- `n8n/workflows/loan-request-notification.json`
- `n8n/workflows/overdue-reminders.json`

Set n8n env:

- `N8N_WEBHOOK_SECRET` — same as Convex
- `CONVEX_SITE_URL` — `https://<deployment>.convex.site` (Convex HTTP actions host)

Activate both workflows. Copy the request-notification webhook URL into Convex `N8N_REQUEST_WEBHOOK_URL`.

### 5. Run Next.js

```bash
npm run dev
```

Open http://localhost:3000 → public catalog → **Sign in to lend or borrow** → `/dashboard`.

## Deliverables checklist

- [x] Public page with tagline + name/category-only list + sign-in CTA  
- [x] Authenticated listing / borrow / approve / return flows  
- [x] Admin trusted-lender + all-loans views  
- [x] RBAC in Convex functions  
- [x] Two n8n workflows (request notify + overdue reminders)  
- [x] Bidirectional HMAC verification  
- [x] Idempotent reminder write-back + automation trail on loans  
- [x] `docker-compose.yml` for n8n  
- [x] README with setup, architecture, production notes  

## What I’d change for production

1. Replace mock notification sinks with SES/Slack and structured audit logs (no secrets / PHI in log bodies).  
2. Move HMAC verify into a shared Convex helper tested with golden vectors; rotate secrets via dual-key overlap.  
3. Add Convex indexes for overdue scans instead of filtering `active` in memory.  
4. Rate-limit HTTP actions; require mTLS or IP allowlist for n8n → Convex if self-hosted.  
5. Playwright e2e for the borrow lifecycle; contract tests for webhook signatures.  
6. Use Clerk organizations / roles instead of a single bootstrap admin env flag.  

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Next.js + Turbopack |
| `npx convex dev` | Convex sync + codegen |
| `docker compose up -d` | Local n8n |
