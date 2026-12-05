// Demo build only (`--mode demo`): stands in for the /api Worker inside the browser, so the UI
// runs on static hosting. Everyone is the same test user; items live in localStorage.
// shortcut: localStorage caps out around 5 MB (a handful of photos); move to IndexedDB if that bites.
import type { Item, Kind } from "./types";

const KEY = "flea-me-demo-items";
const EMAIL = "test@example.com";

// Demo items saved before every item needed a type have none.
const load = (): Item[] =>
  JSON.parse(localStorage.getItem(KEY) ?? "[]").map((i: Item) => ({
    ...i,
    kind: i.kind ?? "other",
  }));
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
