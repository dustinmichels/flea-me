import { Hono } from "hono";
import { verifyWithJwks } from "hono/jwt";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "./db";
import { items } from "./db/schema";

type Bindings = Env & { DEV_USER_EMAIL?: string };

// Other users see a listing somewhere within this radius of the real spot. Keep in sync with
// AREA_METERS in src/components/MapView.vue.
const FUZZ_METERS = 400;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
// No SVG: it can carry script and is served from our own origin.
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const app = new Hono<{ Bindings: Bindings; Variables: { email: string } }>().basePath("/api");

// Cloudflare Access sits in front of the Worker and forwards a signed JWT; verify it so the
// Worker can't be reached around Access (e.g. via a route Access doesn't cover).
app.use(async (c, next) => {
  const { DEV_USER_EMAIL, TEAM_DOMAIN, POLICY_AUD } = c.env;
  if (DEV_USER_EMAIL) {
    // Local only: set in .dev.vars, never in wrangler.jsonc.
    c.set("email", DEV_USER_EMAIL.toLowerCase());
    return next();
  }
  const token = c.req.header("Cf-Access-Jwt-Assertion");
  if (!token || !TEAM_DOMAIN || !POLICY_AUD) return c.json({ error: "unauthorized" }, 401);
  try {
    const payload = await verifyWithJwks(token, {
      jwks_uri: `${TEAM_DOMAIN}/cdn-cgi/access/certs`,
      allowedAlgorithms: ["RS256"],
      verification: { iss: TEAM_DOMAIN, aud: POLICY_AUD },
    });
    c.set("email", String(payload.email).toLowerCase());
  } catch {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
});

type Row = typeof items.$inferSelect;

// The exact location goes to the owner only; everyone else gets the fuzzed one.
function toPublic(row: Row, email: string) {
  const mine = row.ownerEmail === email;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    photoUrl: row.photoKey && `/api/photos/${row.photoKey}`,
    lat: mine ? row.lat : row.approxLat,
    lng: mine ? row.lng : row.approxLng,
    mine,
    ownerEmail: row.ownerEmail,
    createdAt: row.createdAt,
  };
}

// Uniform random point within FUZZ_METERS of (lat, lng).
function fuzz(lat: number, lng: number) {
  const r = FUZZ_METERS * Math.sqrt(Math.random());
  const t = 2 * Math.PI * Math.random();
  const metersPerDegree = 111_320;
  return {
    approxLat: lat + (r * Math.cos(t)) / metersPerDegree,
    approxLng: lng + (r * Math.sin(t)) / (metersPerDegree * Math.cos((lat * Math.PI) / 180)),
  };
}

// Number('') is 0, so an empty field would otherwise pass as a valid coordinate.
const num = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

app.get("/me", (c) => c.json({ email: c.get("email") }));

app.get("/items", async (c) => {
  const rows = await getDb(c.env.DB)
    .select()
    .from(items)
    .orderBy(desc(items.createdAt), desc(items.id));
  return c.json(rows.map((row) => toPublic(row, c.get("email"))));
});

app.post("/items", async (c) => {
  const body = await c.req.parseBody();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const lat = num(body.lat);
  const lng = num(body.lng);
  const photo = body.photo;

  if (!name || name.length > 100)
    return c.json({ error: "Name is required (max 100 characters)" }, 400);
  if (description.length > 2000)
    return c.json({ error: "Description is too long (max 2000 characters)" }, 400);
  // Written so NaN fails too.
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))
    return c.json({ error: "A valid location is required" }, 400);
  if (photo !== undefined && (!(photo instanceof File) || !PHOTO_TYPES.includes(photo.type)))
    return c.json({ error: "Photo must be a JPEG, PNG or WebP image" }, 400);
  if (photo instanceof File && photo.size > MAX_PHOTO_BYTES)
    return c.json({ error: "Photo is too large (max 5 MB)" }, 400);

  let photoKey = null;
  if (photo instanceof File) {
    photoKey = crypto.randomUUID();
    await c.env.PHOTOS.put(photoKey, await photo.arrayBuffer(), {
      httpMetadata: { contentType: photo.type },
    });
  }
  const [row] = await getDb(c.env.DB)
    .insert(items)
    .values({
      name,
      description,
      ownerEmail: c.get("email"),
      photoKey,
      lat,
      lng,
      ...fuzz(lat, lng),
    })
    .returning();
  return c.json(toPublic(row, c.get("email")), 201);
});

app.delete("/items/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const [row] = await getDb(c.env.DB)
    .delete(items)
    .where(and(eq(items.id, id), eq(items.ownerEmail, c.get("email"))))
    .returning();
  if (!row) return c.json({ error: "not found" }, 404);
  if (row.photoKey) await c.env.PHOTOS.delete(row.photoKey);
  return c.body(null, 204);
});

app.get("/photos/:key", async (c) => {
  const obj = await c.env.PHOTOS.get(c.req.param("key"));
  if (!obj) return c.json({ error: "not found" }, 404);
  return c.body(obj.body, 200, {
    "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
});

export default app;
