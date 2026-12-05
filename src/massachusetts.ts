// Shared by the app and the Worker: listings must be in Massachusetts.
import outline from "./massachusetts.json";
import type { LatLng } from "./types";

export const OUTSIDE_MA = "Sorry, this service is for Massachusetts residents only";

// Even-odd ray casting over every ring, so islands and holes need no special casing.
export function inMassachusetts({ lat, lng }: LatLng): boolean {
  let inside = false;
  for (const polygon of outline.geometry.coordinates as number[][][][])
    for (const ring of polygon)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi = 0, yi = 0] = ring[i]!;
        const [xj = 0, yj = 0] = ring[j]!;
        if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
  return inside;
}
