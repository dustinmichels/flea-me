import { Hono, type Context } from "hono";
import { verifyWithJwks } from "hono/jwt";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "./db";
import { items, KINDS } from "./db/schema";
import { inMassachusetts, OUTSIDE_MA } from "../src/massachusetts";

type Bindings = Env & { DEV_USER_EMAIL?: string };

// Other users see a listing somewhere within this radius of the real spot. Keep in sync with
// AREA_METERS in src/components/MapView.vue.
const FUZZ_METERS = 400;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
// No SVG: it can carry script and is served from our own origin.
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

type AppEnv = { Bindings: Bindings; Variables: { email: string } };
const app = new Hono<AppEnv>().basePath("/api");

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
    kind: row.kind,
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

// Validates the multipart body shared by create and edit; returns an error message or the fields.
async function parseItem(c: Context<AppEnv>) {
  const body = await c.req.parseBody();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const lat = num(body.lat);
  const lng = num(body.lng);
  const photo = body.photo;
  const kind = KINDS.find((k) => k === body.kind) ?? null;

  if (!name || name.length > 100) return "Name is required (max 100 characters)";
  if (description.length > 2000) return "Description is too long (max 2000 characters)";
  // Written so NaN fails too.
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return "A valid location is required";
  if (!inMassachusetts({ lat, lng })) return OUTSIDE_MA;
  if (photo !== undefined && (!(photo instanceof File) || !PHOTO_TYPES.includes(photo.type)))
    return "Photo must be a JPEG, PNG or WebP image";
  if (photo instanceof File && photo.size > MAX_PHOTO_BYTES) return "Photo is too large (max 5 MB)";
  if (!kind) return "Pick a furniture type";

  let photoKey: string | null = null;
  if (photo instanceof File) {
    photoKey = crypto.randomUUID();
    await c.env.PHOTOS.put(photoKey, await photo.arrayBuffer(), {
      httpMetadata: { contentType: photo.type },
    });
  }
  return { name, description, kind, lat, lng, photoKey };
}

app.post("/items", async (c) => {
  const fields = await parseItem(c);
  if (typeof fields === "string") return c.json({ error: fields }, 400);
  const [row] = await getDb(c.env.DB)
    .insert(items)
    .values({ ...fields, ownerEmail: c.get("email"), ...fuzz(fields.lat, fields.lng) })
    .returning();
  return c.json(toPublic(row, c.get("email")), 201);
});

app.patch("/items/:id", async (c) => {
  const db = getDb(c.env.DB);
  const where = and(eq(items.id, Number(c.req.param("id"))), eq(items.ownerEmail, c.get("email")));
  const [old] = await db.select().from(items).where(where);
  if (!old) return c.json({ error: "not found" }, 404);
  const fields = await parseItem(c);
  if (typeof fields === "string") return c.json({ error: fields }, 400);
  // Re-fuzz only when the spot moved; a fresh offset on every save would let others average it out.
  const moved = fields.lat !== old.lat || fields.lng !== old.lng;
  const [row] = await db
    .update(items)
    .set({
      ...fields,
      photoKey: fields.photoKey ?? old.photoKey,
      ...(moved ? fuzz(fields.lat, fields.lng) : {}),
    })
    .where(where)
    .returning();
  if (fields.photoKey && old.photoKey) await c.env.PHOTOS.delete(old.photoKey);
  return c.json(toPublic(row, c.get("email")));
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
