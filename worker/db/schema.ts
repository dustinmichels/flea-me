import { sql } from "drizzle-orm";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const KINDS = [
  "table",
  "chair",
  "couch",
  "bed",
  "dresser",
  "shelf",
  "lamp",
  "mirror",
  "appliance",
  "bike",
  "other",
] as const;

export const items = sqliteTable("items", {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  description: text().notNull().default(""),
  kind: text({ enum: KINDS }).notNull(),
  ownerEmail: text().notNull(),
  // R2 key in the PHOTOS bucket; null when posted without a photo.
  photoKey: text(),
  // Exact location: only ever returned to the owner.
  lat: real().notNull(),
  lng: real().notNull(),
  // Randomly offset location, fixed at creation so repeated requests can't be averaged out.
  approxLat: real().notNull(),
  approxLng: real().notNull(),
  createdAt: integer({ mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});
