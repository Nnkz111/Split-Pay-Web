# Split Pay Web (`ແບ່ງຈ່າຍ`)

Mobile-first web app where a friend group records who bought what during a hangout, and it calculates who pays whom in **Lao kip (LAK)**.

Built with **Next.js (App Router, TypeScript, Tailwind CSS)** and **Supabase (Postgres + Private Storage)**.

---

## Features (v1)

- **Lao default (`lo`) + English (`en`) switch** remembered on each phone (`src/i18n/lo.ts`, `src/i18n/en.ts`), rendered with `Noto Sans Lao`.
- **No login required**: Create a group once and get a secret link (`/g/[token]`, 192-bit random token) to pin in your group chat.
- **5 mobile-first screens** (375 px phone first, large tap targets):
  1. **Create group** (`/`) — group name, friend names, secret link copy.
  2. **Group home** (`/g/[token]`) — pick "Who are you?" once, upload/replace/remove your bank QR, open & past hangouts, add/rename/hide members.
  3. **Hangout** (`/g/[token]/h/[hangoutId]`) — items list, running total, my share, edit attendees (with review prompt when adding a friend later), optional receipt photos (compressed on phone before upload).
  4. **Add / edit item** (`/g/[token]/h/[hangoutId]/item` & `/item/[itemId]`) — numeric price keypad, paid by (defaults to me), shared by chips with All/None, Save / Save and add another, Delete with Undo.
  5. **Summary** (`/g/[token]/h/[hangoutId]/summary`) — paid/share/balance table, who pays whom with sharp scannable QR code & safety banner, mark paid / undo, expandable item breakdown per person, copy summary as chat text, reopen hangout.
- **Exact integer kip calculation**:
  - Whole kip only, no tax/VAT/service charge.
  - Equal split with leftover kip given +1 each in member-creation order.
  - Greedy min-cash-flow matching (tie-broken by member-creation order).
  - Transfers rounded **down** to multiples of `1,000 ₭`; transfers that round to `0` are hidden.
  - Marking paid records both `amount_kip` (rounded) and `cleared_kip` (exact) so no leftover remains.
  - Balances are always computed on read and never stored.
- **Security & sync**:
  - Row Level Security (RLS) enabled on all tables with zero public policies.
  - `SUPABASE_SERVICE_ROLE_KEY` stays strictly server-side.
  - Private storage bucket served via short-lived signed URLs (10 min).
  - Every API route verifies the record belongs to the token's group (returns `404 Not found` otherwise).
  - Auto-reloads every 5 seconds while page is visible and immediately on tab return.
  - Search engine indexing disabled (`robots.ts`, `metadata.robots`, `X-Robots-Tag: noindex, nofollow, noarchive`).
  - Daily keep-alive cron route (`/api/cron/keepalive` via `vercel.json`) to reduce Supabase free-tier pausing.

---

## Local Preview (no Supabase account needed yet)

When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are **not** set, development mode automatically uses a local file store (`.local-data/`) with HMAC-signed expiring URLs for QR codes and receipts so you can review every screen and flow right away.

```bash
npm install
npm test
npm run dev
```

Open `http://localhost:3000`.

> Note: Production (`next start` / Vercel) requires Supabase keys unless `USE_LOCAL_STORE=true` is explicitly set.

---

## Verification Commands

```bash
npm test          # Calculation engine unit tests (all acceptance cases)
npm run typecheck # TypeScript strict check
npm run lint      # ESLint check
npm run build     # Production build check
```

---

## Setup for Supabase + Vercel (Deployment — do this after reviewing)

### 1. Create Supabase project

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the full contents of [`supabase/migrations/0001_init.sql`](./supabase/migrations/0001_init.sql).
   - Creates all 8 tables (`groups`, `members`, `hangouts`, `hangout_members`, `items`, `item_shares`, `payments`, `receipts`).
   - Enables RLS on all tables with no public policies.
   - Creates the private `split-pay-files` storage bucket (5 MB limit, image MIME types only).
3. In **Project Settings → API**, copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role** key (keep secret, never expose to client!) → `SUPABASE_SERVICE_ROLE_KEY`

### 2. Configure environment variables

Copy `.env.example` to `.env.local` for local Supabase testing:

```env
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
SUPABASE_STORAGE_BUCKET=split-pay-files
CRON_SECRET=your_random_secret_string
```

### 3. Deploy to Vercel

1. Push this repo to GitHub/GitLab/Bitbucket and import it into [vercel.com](https://vercel.com).
2. Add the same environment variables in **Vercel Project Settings → Environment Variables** (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `CRON_SECRET`).
   - Do **not** set `USE_LOCAL_STORE=true` in production.
3. Deploy. Vercel automatically activates the daily cron job in `vercel.json` (`0 9 * * *` → `/api/cron/keepalive`) to query Supabase once a day.
4. Test on a real iPhone and Android phone (including Lao font wrapping, camera/gallery QR upload, scanning a receiver's QR from a second phone, and receipt photo compression).

---

## Project Structure

```text
src/
  app/
    page.tsx                                    # Create group
    g/[token]/page.tsx                          # Group home
    g/[token]/h/[hangoutId]/page.tsx            # Hangout
    g/[token]/h/[hangoutId]/item/page.tsx       # Add item
    g/[token]/h/[hangoutId]/item/[itemId]/page.tsx # Edit item
    g/[token]/h/[hangoutId]/summary/page.tsx    # Summary
    api/
      groups/route.ts                           # POST create group
      g/[token]/...                             # All group/hangout/item/receipt/payment routes
      cron/keepalive/route.ts                   # Daily Supabase keep-alive query
    robots.ts                                   # Disallow search indexing
  components/                                   # Header, Toast, QrModal, QrUploadControl, ItemFormView, LanguageProvider
  hooks/useAutoReload.ts                        # 5s visibility-aware polling
  i18n/                                         # lo.ts (default), en.ts
  lib/
    calc.ts                                     # Pure split calculation engine
    calc.test.ts                                # Unit tests
    client-image.ts                             # Client-side receipt compression
    format.ts                                   # LAK & date formatting
    security.ts                                 # Token gen, image magic-byte check, HMAC signer
    validation.ts                               # Zod schemas
    db/                                         # Unified DataStore (Supabase + local dev store)
supabase/
  migrations/0001_init.sql                      # Postgres schema, RLS, private bucket
vercel.json                                     # Daily cron config
```
