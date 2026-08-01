# Tempo

Tempo is an AI-assisted booking application for solo professionals. Hosts create one-to-one or group booking links, connect Google Calendar, and use an approval-based copilot to draft scheduling changes.

## Local setup

1. Copy `.env.example` to `.env.local` and fill every value.
2. Create a Supabase project for the database. In Google Cloud, configure an OAuth web client with `http://localhost:3000/api/auth/google/callback` as the local redirect URI and add the Calendar scopes requested in `app/api/auth/google/route.ts`.
3. Apply `supabase/migrations/20260729223221_initial_tempo.sql` to the project database.
4. Run `npm install` and `npm run dev`.

The app uses direct Google OAuth for sign-in and Calendar access. Google refresh tokens are encrypted before storage, while a signed, HTTP-only workspace cookie keeps the host signed in for up to 90 days and refreshes while the app is in use. `TOKEN_ENCRYPTION_KEY` must be a high-entropy secret (at least 32 characters) and must not change after production data exists.

## Environment

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Canonical app URL used in booking links and email. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase connection values. |
| `SUPABASE_SECRET_KEY` | Server-only key for booking, cron, and integrations. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Same Google OAuth client configured in Supabase Auth. |
| `TOKEN_ENCRYPTION_KEY` | AES-GCM encryption key material for Google refresh tokens. |
| `OPENAI_API_KEY` | Server-only API key for the Tempo copilot. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Booking and reminder email delivery. |
| `CRON_SECRET` | Bearer token Vercel Cron must send to the reminder route. |

## Verification

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Deployment

Import the repository into Vercel, set the production environment variables, and apply the database migration before promoting the deployment. `vercel.json` schedules hourly reminder processing. Keep Supabase table access disabled for `anon` and `authenticated` API roles; Tempo's server routes use the secret key and RLS remains enabled as defence in depth.

Before inviting external users, complete Google OAuth consent-screen branding and verification appropriate to the Calendar scopes, configure a verified Resend domain, and point Supabase redirect URLs at the production domain.
