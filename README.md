# flea-me

Give away furniture. Sign in with Google, post a photo of what you're getting rid of and where it
is (address search or a pin on the map), and browse what others are giving away on a map.
Other people's listings show as a ~400 m area, not the exact spot; the owner sees the exact pin.
"Contact seller" opens an email to the poster.

## Try the demo

**<https://dustinmichels.github.io/flea-me/>**

The demo is the same app with no backend: there is no login (you are already signed in as a test
user) and listings and photos are stored only in your browser's local storage. Nothing you post is
visible to anyone else, and clearing site data resets it. It is rebuilt from `main` on every push.

## Deployment plan

The real site runs entirely on Cloudflare's free plans, as one Cloudflare Worker on a
`flea-me.<subdomain>.workers.dev` URL:

| Piece                 | Cloudflare product             |
| --------------------- | ------------------------------ |
| Website (HTML/JS/CSS) | Worker static assets           |
| API (`/api/*`)        | Worker                         |
| Listings              | D1 (SQLite)                    |
| Photos                | R2 object storage              |
| Login (Google)        | Cloudflare Access (Zero Trust) |

Maps, tiles and address search use free public services (OpenFreeMap, Photon, Nominatim) called
straight from the browser, so they cost nothing on Cloudflare.

### What the free tier covers

Free-plan limits (from Cloudflare's pricing pages, December 2026):

| Product       | Free limit                                                    | What uses it here                            |
| ------------- | ------------------------------------------------------------- | -------------------------------------------- |
| Workers       | 100,000 requests/day, 10 ms CPU per request                   | every `/api` call, including each photo view |
| Static assets | unlimited, free                                               | the website itself                           |
| D1            | 5 M rows read/day, 100 k rows written/day, 5 GB storage       | loading the map reads every listing once     |
| R2            | 10 GB stored, 1 M writes/month, 10 M reads/month, free egress | photo uploads and views                      |
| Access        | 50 users                                                      | everyone who signs in                        |

Rough expectations for this app:

- **Users: 50.** Cloudflare Access Free allows 50 people to sign in. This is the first limit you
  will hit. Beyond that, Zero Trust is paid per user, or login would need to move off Access.
- **Visits: thousands per day.** A visit costs about 2 Worker requests (`/api/me`, `/api/items`)
  plus one per photo shown. Browsers cache photos for a year, so repeat visits are cheaper. With
  around 20 photos per visit that is ~4,500 visits/day before the 100 k request cap.
- **Listings: thousands.** Each map load reads every listing, so 1,000 listings allows ~5,000
  map loads/day under the 5 M rows-read cap. Writes (posting/editing) are nowhere near their cap.
- **Photos: tens of thousands.** Photos are resized in the browser to at most 1600 px (a few
  hundred KB each), so 10 GB holds roughly 30,000.

When a daily limit is exceeded, Cloudflare returns errors (429) for the rest of the day (resets
00:00 UTC); there is no surprise bill on the Free plan. The Workers Paid plan ($5/month) raises
every limit far beyond what this app needs, apart from the Access user cap.

## Developer guide

Vue frontend (`src/`) + Hono API (`worker/`) in one Vite project, deployed as a single Cloudflare
Worker via `@cloudflare/vite-plugin`:

- **Static site**: Vite's client build (`dist/client`), served as Worker static assets (SPA fallback).
- **API**: `/api/*`, handled by the Worker in `worker/index.ts`.
- **Database**: Cloudflare D1 (`flea-me`), accessed with Drizzle. Migrations live in `drizzle/`.
- **Photos**: Cloudflare R2 bucket `flea-me-photos`, bound as `PHOTOS`, served at `/api/photos/:key`.
- **Map**: MapLibre GL with OpenFreeMap vector tiles (OpenStreetMap data). Address search suggests
  house numbers from local assessor data (see [Address data](#address-data)), then OpenStreetMap
  places via Photon. "Find" tries local data, then Nominatim, then Photon.
- **Login**: Cloudflare Access (Zero Trust) sits in front of the site. The Worker also verifies
  the Access JWT on every `/api` request and exposes the user's email at `/api/me`.
- **Demo**: `src/demo.ts` replaces the API with a fake one backed by `localStorage`.
  `.github/workflows/demo.yml` builds it (`bun run build:demo`) and publishes it to GitHub Pages.

Config lives in `wrangler.jsonc`.

### Already done

- D1 database `flea-me` created (id `2cbc3bda-5f3e-433e-8eee-22fe3fb2f615`) and bound as `DB`.
- Migration `0000` applied to the remote database and the local one.

### Deploying to Cloudflare

1. **Create the photo bucket, migrate, deploy**

   ```sh
   bun install
   bunx wrangler r2 bucket create flea-me-photos
   bun run db:migrate:remote   # 0001 drops and recreates the `items` table
   bun run deploy
   ```

   If wrangler asks you to register a `workers.dev` subdomain, accept. Note the URL
   (`https://flea-me.<your-subdomain>.workers.dev`). Opening `/api/items` there returns `401`
   until step 3 is done. That is expected.

2. **Turn on Cloudflare Access**

   - Dashboard → **Workers & Pages** → `flea-me` → **Settings** → **Domains & Routes** →
     `workers.dev` → enable **Cloudflare Access**.
   - If this is your first time using Zero Trust, Cloudflare asks you to pick a team name and the
     Free plan (up to 50 users). It may ask for a payment method even on Free.
   - The dialog shows the **Team domain** (`https://<team>.cloudflareaccess.com`) and the
     **AUD tag**. Copy both.
   - **Sign in with Google**: Zero Trust → **Settings → Authentication → Login methods** → add
     **Google** (needs an OAuth client ID/secret from Google Cloud Console; the dialog walks you
     through it). Then on the `flea-me` app, allow only Google as a login method.
   - Dashboard → **Zero Trust** → **Access** → **Applications** → the `flea-me` app → **Policies**:
     set who may log in. For an open exchange use _Include → Everyone_ (anyone who signs in with
     Google); to limit it, use _Include → Emails / Emails ending in_.

3. **Tell the Worker about Access**, then redeploy

   In `wrangler.jsonc`:

   ```jsonc
   "vars": {
     "TEAM_DOMAIN": "https://<team>.cloudflareaccess.com",
     "POLICY_AUD": "<aud tag>"
   }
   ```

   ```sh
   bun run deploy
   ```

   Visit the URL: you should get the Access login page, then the app showing "Signed in as …".

### Local development

```sh
cp .dev.vars.example .dev.vars   # once; sets DEV_USER_EMAIL, which bypasses Access locally
bun run db:migrate:local         # once, and after each new migration
bun run dev                      # one Vite server: Vue app + Worker (workerd, local D1/R2)
bun run dev:demo                 # or: the backend-free demo, as on GitHub Pages
```

`DEV_USER_EMAIL` must only ever be in `.dev.vars` (gitignored). If it is set in production, it
disables login.

### Changing the schema

```sh
# edit worker/db/schema.ts
bun run db:generate        # writes a new SQL file to drizzle/
bun run db:migrate:local
bun run db:migrate:remote  # before or together with the deploy that needs it
```

After editing `wrangler.jsonc`, run `bun run types` to regenerate `worker-configuration.d.ts`.

### Address data

`public/addresses/` (committed) lists every assessed address in Cambridge, Medford and Somerville
with a point inside its parcel, one JSON file per town plus `index.json`. The browser downloads a
town's file on the first address search that needs it: all towns, or only the town named after a
comma ("8 Willow Ave, Somerville"). Addresses elsewhere fall back to Nominatim and Photon. It is
built from MassGIS Level 3 property tax parcels, which are not committed (`data/` is gitignored):

- About the dataset: <https://www.mass.gov/info-details/massgis-data-property-tax-parcels>
- Download by town: <https://massgis.maps.arcgis.com/apps/instant/basic/index.html?appid=bbec3e3efc7d44f08eca4120bccf8bb7>

To rebuild, download each town's **shapefile** zip (e.g. `L3_SHP_M274_SOMERVILLE.zip`) into
`data/`, then run `bun run addresses` (needs `duckdb` on your PATH). Only the `…Assess_….dbf`
table inside each zip is used. After downloading a newer year (the file names contain it, e.g.
`CY25_FY25`), update its `st_read` path in `scripts/addresses.sql`. To add a town, add both a
`st_read` block and a `COPY` line for its file there.

Boston is downloaded but left out of the build for now (its file is about 1.2 MB gzipped).

#### Massachusetts only

Listings outside Massachusetts are refused, by the app (map clicks and address search) and by
the Worker. The check uses `src/massachusetts.json`, the state outline from the US Census
cartographic boundary file. `bun run massachusetts` rebuilds it (downloads the file; needs
`duckdb`).
