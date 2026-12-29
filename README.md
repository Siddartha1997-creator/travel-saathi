# Travel Saathi

Travel Saathi helps families find a co-passenger who can offer friendly, voluntary guidance to a loved one on the same flight. People can post a request or offer, find a matching trip, and suggest a thank-you amount that both sides can discuss.

The web app is installable as a PWA. Its application shell is cached for offline loading; live API operations still require a network connection.

## Run locally

```sh
npm install
npm run dev
```

With `VITE_API_BASE_URL` unset, the UI runs in preview mode with browser-local posts. Vercel serves the UI and the JavaScript serverless API from the same project.

## Project layout

- `src/ui/` — React interface and styles
- `src/backend/` — frontend API client and shared validation/serialization
- `src/data/` — static OurAirports/OpenFlights datasets for airport autocomplete, airline names, and tracker links
- `api/assistance.js` — Vercel Node.js Function (`GET /api/assistance`, `POST /api/assistance`)
- `api/flight-lookup.js` — Vercel Node.js Function (`GET /api/flight-lookup`) calling AeroDataBox via RapidAPI with Supabase caching
- `api/interests.js` — Vercel Node.js Function (`GET / POST / DELETE /api/interests`) for authenticated, user-specific **Offer to help** / **Ask about this trip** connections
- `supabase/functions/` — Supabase Edge Functions (`assistance`, `flight-lookup`, `interests`) and shared Deno helpers (`_shared/`)
- `supabase/config.toml` — Edge Function settings (`verify_jwt = false` for public endpoints)
- `.github/workflows/deploy-functions.yml` — GitHub Actions workflow to auto-deploy Edge Functions on pushes to `main`
- `public/manifest.webmanifest` — install metadata and icons
- `public/sw.js` — offline app-shell service worker
- `supabase/migrations/` — assistance-posts and flight-lookup-cache table schemas
- `.env.example` — environment variable names and local examples

## Supabase and Vercel setup

1. In Supabase, run the migrations in `supabase/migrations/` in order in the SQL Editor (`20261223220000_create_assistance_posts.sql`, `20261224202000_add_request_for_fields.sql`, `20261224213000_create_flight_lookup_cache.sql`, then `20261224215000_add_languages_and_tags.sql`).
2. In Vercel, open the project’s **Settings → Environment Variables** and add:
   - `VITE_API_BASE_URL` = `/api` (Production, Preview, and Development)
   - `VITE_SUPABASE_URL` = your Supabase project URL (enables email sign in / sign up)
   - `VITE_SUPABASE_ANON_KEY` = your Supabase anon/publishable key (safe for the browser; enables email sign in / sign up)
   - `SUPABASE_URL` = your Supabase project URL, such as `https://your-project.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = the server-side service role/secret key from Supabase
   - `SUPABASE_ASSISTANCE_TABLE` = `assistance_posts` (optional; this is the default)
   - `RAPIDAPI_KEY` = your server-only RapidAPI key for AeroDataBox
   - `RAPIDAPI_HOST` = `aerodatabox.p.rapidapi.com` (optional; this is the default)
   - `SUPABASE_FLIGHT_CACHE_TABLE` = `flight_lookup_cache` (optional; this is the default)
3. Keep `SUPABASE_SERVICE_ROLE_KEY` and `RAPIDAPI_KEY` server-only: do not prefix them with `VITE_`, expose them in browser code, or commit a filled-in `.env` file. For local `npm run dev`, place `RAPIDAPI_KEY` in `.env.local` (gitignored).
4. Redeploy after setting or changing environment variables. `VITE_API_BASE_URL` is embedded into the frontend at build time.
5. In Vercel project settings, use the repository root as the project root and the Vite build command/output (`npm run build`, `dist`). Vercel automatically discovers the Node.js function in `api/`.

The function uses Supabase service credentials on the server while the table has Row Level Security enabled. The API currently has no user authentication, identity verification, or rate limiting, so add those before using it with real users. Suggested amounts are not processed payments; both people should agree directly.

## Auto-deploy backend as Supabase Edge Functions (GitHub Actions)

The same `assistance` and `flight-lookup` endpoints live in `supabase/functions/` and deploy automatically via [`.github/workflows/deploy-functions.yml`](.github/workflows/deploy-functions.yml) on pushes to `main` (or manually via **workflow_dispatch**).

1. Run the SQL migrations in `supabase/migrations/` in order in the Supabase SQL Editor.
2. In your GitHub repo (**Settings → Secrets and variables → Actions**), add:
   - `SUPABASE_ACCESS_TOKEN` — a personal access token from **Supabase Dashboard → Account → Access Tokens**
   - `SUPABASE_PROJECT_ID` — your project Reference ID from **Project Settings → General**
3. In **Supabase Dashboard → Edge Functions → Secrets** (or via `supabase secrets set`), add:
   - `RAPIDAPI_KEY` — your AeroDataBox RapidAPI key (required for `flight-lookup`)
   - `RAPIDAPI_HOST` = `aerodatabox.p.rapidapi.com` (optional; default)
   - `ALLOWED_ORIGIN` = your deployed frontend URL (optional; defaults to `*`)
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (and/or `VAPID_KEYS_JSON`) — enables background Web Push notifications when the app is closed
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase Edge Functions.
4. Set `VITE_API_BASE_URL` and `VITE_VAPID_PUBLIC_KEY` in your frontend host (e.g. Vercel) to:
   - `VITE_API_BASE_URL` = `https://<your-project-ref>.supabase.co/functions/v1`
   - `VITE_VAPID_PUBLIC_KEY` = same value as `VAPID_PUBLIC_KEY` (browser-safe)
   - Redeploy the frontend so Vite embeds the URL.

> Note: `supabase/config.toml` sets `verify_jwt = false` on both functions to match the current unauthenticated API. Add user authentication and re-enable verification (or enforce JWT checks inside the handlers) before opening to untrusted traffic. Also note that `src/backend/validation.js` / `flightLookup.js` (Node/Vercel) and `supabase/functions/_shared/` (Deno) should be kept in sync when changing API rules.

## Install the PWA

Deploy the site over HTTPS (Vercel provides HTTPS), then use the browser’s install option. On iOS/iPadOS, open the site in Safari and choose **Share → Add to Home Screen**. After the first successful load, the app shell is available offline; searches and posting still require a connection.
