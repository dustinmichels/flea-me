export type LatLng = { lat: number; lng: number };
// Keep in sync with KINDS in worker/db/schema.ts.
export type Kind =
  | "table"
  | "chair"
  | "couch"
  | "bed"
  | "dresser"
  | "shelf"
  | "lamp"
  | "mirror"
  | "appliance"
  | "bike"
  | "other";

// Shape returned by /api/items. lat/lng are exact for your own items, approximate otherwise.
export type Item = LatLng & {
  id: number;
  name: string;
  description: string;
  kind: Kind;
  photoUrl: string | null;
  mine: boolean;
  ownerEmail: string;
  createdAt: string;
};
