# flea-me

Give away furniture. Sign in with Google, post a photo of what you're getting rid of and where it
is (address search or a pin on the map), and browse what others are giving away on a map.
Other people's listings show as a ~400 m area, not the exact spot; the owner sees the exact pin.
"Contact seller" opens an email to the poster.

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

Config lives in `wrangler.jsonc`.

## Already done

- D1 database `flea-me` created (id `2cbc3bda-5f3e-433e-8eee-22fe3fb2f615`) and bound as `DB`.
- Migration `0000` applied to the remote database and the local one.

## What you need to do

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

## Local development

```sh
cp .dev.vars.example .dev.vars   # once; sets DEV_USER_EMAIL, which bypasses Access locally
bun run db:migrate:local         # once, and after each new migration
bun run dev                      # one Vite server: Vue app + Worker (workerd, local D1/R2)
```

`DEV_USER_EMAIL` must only ever be in `.dev.vars` (gitignored). If it is set in production, it
disables login.

## Changing the schema

```sh
# edit worker/db/schema.ts
bun run db:generate        # writes a new SQL file to drizzle/
bun run db:migrate:local
bun run db:migrate:remote  # before or together with the deploy that needs it
```

After editing `wrangler.jsonc`, run `bun run types` to regenerate `worker-configuration.d.ts`.

## Address data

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

### Massachusetts only

Listings outside Massachusetts are refused, by the app (map clicks and address search) and by
the Worker. The check uses `src/massachusetts.json`, the state outline from the US Census
cartographic boundary file. `bun run massachusetts` rebuilds it (downloads the file; needs
`duckdb`).
