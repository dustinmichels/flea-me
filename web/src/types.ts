export type LatLng = { lat: number; lng: number };

// Shape returned by /api/items. lat/lng are exact for your own items, approximate otherwise.
export type Item = LatLng & {
  id: number;
  name: string;
  description: string;
  photoUrl: string;
  mine: boolean;
  ownerEmail: string;
  createdAt: string;
};
