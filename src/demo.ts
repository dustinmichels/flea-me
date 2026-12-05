// Demo build only (`--mode demo`): stands in for the /api Worker inside the browser, so the UI
// runs on static hosting. Everyone is the same test user; items live in localStorage.
// shortcut: localStorage caps out around 5 MB (a handful of photos); move to IndexedDB if that bites.
import type { Item, Kind } from "./types";

const KEY = "flea-me-demo-items";
// Separate flag so browsers that saved items before seeding existed still get the samples once,
// and deleting every sample doesn't bring them back.
const SEEDED_KEY = "flea-me-demo-seeded";
const EMAIL = "test@example.com";

// First visit (nothing stored yet) starts with neighbours' items scattered around Somerville and
// Medford. Photos are hotlinked Wikimedia Commons thumbnails (CC0 / CC BY-SA).
const commons = (path: string) => `https://upload.wikimedia.org/wikipedia/commons/thumb/${path}`;
const seedItems: [string, string, Kind, string | null][] = [
  [
    "Oak dining table",
    "Seats six, a few scratches on top. Leaves included. You carry.",
    "table",
    commons("2/2b/Dining_table_brown.jpg/500px-Dining_table_brown.jpg"),
  ],
  [
    "Red drum shade floor lamp",
    "Works great, just redecorating. Bulb included.",
    "lamp",
    commons(
      "2/23/2026.11.15_Red_drum_shade_floor_lamp.jpg/500px-2026.11.15_Red_drum_shade_floor_lamp.jpg",
    ),
  ],
  [
    "Antique chest of drawers",
    "Heavy! Drawers stick a little in summer. Bring a friend.",
    "dresser",
    commons(
      "6/69/Chest_of_Drawers_MET_85J_ACF3111R7.jpg/500px-Chest_of_Drawers_MET_85J_ACF3111R7.jpg",
    ),
  ],
  [
    "Carved wooden armchair",
    "Grandma's chair, needs a new seat cushion.",
    "chair",
    commons("9/99/Armchair_MET_DT8323.jpg/500px-Armchair_MET_DT8323.jpg"),
  ],
  [
    "Microwave",
    "Heats fine, turntable is a bit noisy. On the porch.",
    "appliance",
    commons("b/bb/Microwave_Oven.jpg/500px-Microwave_Oven.jpg"),
  ],
  [
    "Kids' bike",
    "Outgrown. Tires need air, otherwise good to go.",
    "bike",
    commons("0/02/Bicycle_reflections.jpg/500px-Bicycle_reflections.jpg"),
  ],
  [
    "Tall bookcase",
    "Five shelves, solid wood. Books not included.",
    "shelf",
    commons("d/dc/Bookcase_in_Olten.jpg/500px-Bookcase_in_Olten.jpg"),
  ],
  [
    "Moroccan wall mirror",
    "Ornate frame, about 2 ft across. Hanging wire attached.",
    "mirror",
    "https://upload.wikimedia.org/wikipedia/commons/b/bc/Moroccan_wall_mirror_simo.boualam_issamy.jpg",
  ],
  [
    "Grey three-seat couch",
    "No pets, no smoke. Cushion covers are washable. On the curb Saturday.",
    "couch",
    null,
  ],
  ["Twin bed frame", "Metal, disassembled, all the bolts are in a bag.", "bed", null],
];
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const seed = (): Item[] =>
  seedItems.map(([name, description, kind, photoUrl], i) => ({
    id: i + 1,
    name,
    description,
    kind,
    lat: between(42.38, 42.43), // Somerville to Medford
    lng: between(-71.13, -71.08),
    photoUrl,
    mine: false,
    ownerEmail: `neighbour${i + 1}@example.com`,
    createdAt: new Date(Date.now() - between(0, 7 * 86_400_000)).toISOString(),
  }));

// Demo items saved before every item needed a type have none.
const load = (): Item[] => {
  const items: Item[] = JSON.parse(localStorage.getItem(KEY) ?? "[]").map((i: Item) => ({
    ...i,
    kind: i.kind ?? "other",
  }));
  if (localStorage.getItem(SEEDED_KEY) === null) {
    // Saved so the random spots stay put across reloads. Seed ids 1–10 can't clash with Date.now() ids.
    items.push(...seed());
    save(items);
    localStorage.setItem(SEEDED_KEY, "1");
  }
  return items;
};
const save = (items: Item[]) => localStorage.setItem(KEY, JSON.stringify(items));
const json = (body: unknown, status = 200) => Response.json(body, { status });

const realFetch = window.fetch.bind(window);

window.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (!url.startsWith("/api/")) return realFetch(input, init);
  const method = init?.method ?? "GET";

  if (url === "/api/me") return json({ email: EMAIL });
  if (url === "/api/items" && method === "GET") return json(load());
  const id = Number(url.match(/^\/api\/items\/(\d+)$/)?.[1]);
  const old = load().find((i) => i.id === id);
  if ((url === "/api/items" && method === "POST") || (old && method === "PATCH")) {
    const form = init!.body as FormData;
    const photo = form.get("photo");
    let photoUrl = old?.photoUrl ?? null;
    if (photo instanceof Blob) {
      const reader = new FileReader();
      // Promise.withResolvers isn't in this project's TS lib.
      photoUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(photo);
      });
    }
    const name = String(form.get("name") ?? "").trim();
    if (!name) return json({ error: "Name is required" }, 400);
    const item: Item = {
      id: old?.id ?? Date.now(),
      name,
      description: String(form.get("description") ?? "").trim(),
      kind: (form.get("kind") as Kind | null) ?? "other",
      lat: Number(form.get("lat")),
      lng: Number(form.get("lng")),
      photoUrl,
      mine: true,
      ownerEmail: EMAIL,
      createdAt: old?.createdAt ?? new Date().toISOString(),
    };
    // Both throw when storage is full; ItemForm shows the error.
    if (old) save(load().map((i) => (i.id === id ? item : i)));
    else save([item, ...load()]);
    return json(item, old ? 200 : 201);
  }
  if (old && method === "DELETE") {
    save(load().filter((i) => i.id !== id));
    return new Response(null, { status: 204 });
  }
  return json({ error: "not found" }, 404);
};
