// Demo build only (`--mode demo`): stands in for the /api Worker inside the browser, so the UI
// runs on static hosting. Everyone is the same test user; items live in localStorage.
// shortcut: localStorage caps out around 5 MB (a handful of photos); move to IndexedDB if that bites.
import type { Item } from "./types";

const KEY = "flea-me-demo-items";
const EMAIL = "test@example.com";

const load = (): Item[] => JSON.parse(localStorage.getItem(KEY) ?? "[]");
const save = (items: Item[]) => localStorage.setItem(KEY, JSON.stringify(items));
const json = (body: unknown, status = 200) => Response.json(body, { status });

const realFetch = window.fetch.bind(window);

window.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (!url.startsWith("/api/")) return realFetch(input, init);
  const method = init?.method ?? "GET";

  if (url === "/api/me") return json({ email: EMAIL });
  if (url === "/api/items" && method === "GET") return json(load());
  if (url === "/api/items" && method === "POST") {
    const form = init!.body as FormData;
    const photo = form.get("photo");
    let photoUrl = null;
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
      id: Date.now(),
      name,
      description: String(form.get("description") ?? "").trim(),
      lat: Number(form.get("lat")),
      lng: Number(form.get("lng")),
      photoUrl,
      mine: true,
      ownerEmail: EMAIL,
      createdAt: new Date().toISOString(),
    };
    save([item, ...load()]); // throws when storage is full; ItemForm shows the error
    return json(item, 201);
  }
  const del = url.match(/^\/api\/items\/(\d+)$/);
  if (del && method === "DELETE") {
    save(load().filter((i) => i.id !== Number(del[1])));
    return new Response(null, { status: 204 });
  }
  return json({ error: "not found" }, 404);
};
