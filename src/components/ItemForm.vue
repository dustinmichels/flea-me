<script setup lang="ts">
import { ref, watch } from "vue";
import { searchAddresses, type Place } from "../addresses";
import { inMassachusetts, OUTSIDE_MA } from "../massachusetts";
import KindPicker from "./KindPicker.vue";
import type { Item, Kind, LatLng } from "../types";

const MAX_PHOTO_SIDE = 1600;

const props = defineProps<{ pin: LatLng | null; item?: Item | null }>();
const emit = defineEmits<{ locate: [pos: LatLng]; saved: [item: Item]; cancel: [] }>();

const name = ref(props.item?.name ?? "");
const description = ref(props.item?.description ?? "");
const address = ref("");
const photo = ref<File | null>(null);
const kind = ref<Kind | null>(props.item?.kind ?? null);
const busy = ref(false);
const error = ref("");
// A pin was set (e.g. by clicking the map), so an earlier out-of-state search no longer applies.
watch(
  () => props.pin,
  () => {
    if (error.value === OUTSIDE_MA) error.value = "";
  },
);

// Re-encoding shrinks phone photos and drops their EXIF data, which often includes the GPS
// position of the seller's home.
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not read that photo"))),
      "image/jpeg",
      0.85,
    ),
  );
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: Partial<
    Record<"name" | "housenumber" | "street" | "city" | "state" | "country", string>
  >;
};

const suggestions = ref<Place[]>([]);
const active = ref(-1);
let timer: ReturnType<typeof setTimeout> | undefined;
let pending: AbortController | undefined;

// Results near Boston, Somerville and Medford rank first; elsewhere still matches.
const FOCUS = "lat=42.39&lon=-71.1&zoom=14&location_bias_scale=0.1";
const FOCUS_BOX = "-71.19,42.45,-70.99,42.23"; // Nominatim viewbox: west,north,east,south

// Photon (komoot, OSM data): free, no key, and unlike Nominatim it allows search-as-you-type.
async function photon(q: string, limit: number, signal?: AbortSignal): Promise<Place[]> {
  const res = await fetch(
    `https://photon.komoot.io/api/?${FOCUS}&limit=${limit}&q=${encodeURIComponent(q)}`,
    { signal },
  );
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const { features }: { features: PhotonFeature[] } = await res.json();
  const places = features.map(({ geometry, properties: p }) => ({
    label: [
      ...new Set([
        p.name,
        [p.housenumber, p.street].filter(Boolean).join(" "),
        p.city,
        p.state,
        p.country,
      ]),
    ]
      .filter(Boolean)
      .join(", "),
    pos: { lat: geometry.coordinates[1], lng: geometry.coordinates[0] },
  }));
  // OSM often has several objects at one address (building, shop, station).
  return places.filter((p, i) => places.findIndex((o) => o.label === p.label) === i);
}

// Nominatim forbids autocomplete (max 1 request/second), so it only serves explicit searches. It
// finds house numbers more reliably than Photon, so Find tries it first.
async function nominatim(q: string): Promise<Place[]> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&viewbox=${FOCUS_BOX}&q=${encodeURIComponent(q)}`,
  );
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const hits: { display_name: string; lat: string; lon: string }[] = await res.json();
  return hits.map((h) => ({
    label: h.display_name,
    pos: { lat: Number(h.lat), lng: Number(h.lon) },
  }));
}

function closeSuggestions() {
  clearTimeout(timer);
  pending?.abort();
  suggestions.value = [];
  active.value = -1;
}

function suggest() {
  closeSuggestions();
  const q = address.value.trim();
  if (q.length < 3) return;
  timer = setTimeout(() => {
    const ctrl = (pending = new AbortController());
    let local: Place[] = [];
    let remote: Place[] = [];
    const show = () => {
      if (!ctrl.signal.aborted) suggestions.value = [...local, ...remote].slice(0, 5);
    };
    searchAddresses(q, 5, (found) => {
      local = found;
      show();
    }).catch(() => {});
    // Fetch extra to survive dedupe. Errors: aborted by newer typing, or Photon is down; Find
    // still falls back to Nominatim.
    photon(q, 8, ctrl.signal).then(
      (found) => {
        remote = found.filter((p) => inMassachusetts(p.pos)); // pick() would refuse the rest
        show();
      },
      () => {},
    );
  }, 300);
}

function move(step: number) {
  active.value = Math.max(-1, Math.min(suggestions.value.length - 1, active.value + step));
}

function pick(place: Place) {
  closeSuggestions();
  address.value = place.label;
  if (!inMassachusetts(place.pos)) return void (error.value = OUTSIDE_MA);
  emit("locate", place.pos);
}

async function findAddress() {
  error.value = "";
  const chosen = suggestions.value[active.value];
  if (chosen) return pick(chosen);
  closeSuggestions();
  const q = address.value.trim();
  if (!q) return;
  let local: Place[] = [];
  await searchAddresses(q, 1, (found) => (local = found)).catch(() => {});
  const hit =
    local[0] ?? (await nominatim(q).catch(() => []))[0] ?? (await photon(q, 1).catch(() => []))[0];
  if (!hit) {
    error.value = "Address not found. Try clicking the map instead.";
    return;
  }
  pick(hit);
}

async function submit() {
  error.value = "";
  if (!kind.value) return void (error.value = "Pick a type, or Other.");
  if (!props.pin) return void (error.value = "Set a location: search an address or click the map.");
  busy.value = true;
  try {
    const form = new FormData();
    form.set("name", name.value);
    form.set("description", description.value);
    form.set("kind", kind.value);
    form.set("lat", String(props.pin.lat));
    form.set("lng", String(props.pin.lng));
    if (photo.value) form.set("photo", await shrink(photo.value), "photo.jpg");
    const res = await fetch(props.item ? `/api/items/${props.item.id}` : "/api/items", {
      method: props.item ? "PATCH" : "POST",
      body: form,
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? "Upload failed");
    emit("saved", body);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="flex flex-col gap-5" @submit.prevent="submit">
    <div>
      <h2 class="text-2xl font-bold tracking-tight text-stone-900">
        {{ item ? "Edit listing" : "Post furniture" }}
      </h2>
      <p class="mt-1 text-sm text-stone-500">
        {{ item ? "Update the details or move the pin." : "Give something a second home." }}
      </p>
    </div>
    <div class="label items-start">
      Type
      <KindPicker v-model="kind" label="Type" placeholder="Choose…" />
    </div>
    <label class="label">
      What is it?
      <input v-model="name" class="field" required maxlength="100" placeholder="Oak dining table" />
    </label>
    <label class="label">
      Details
      <textarea
        v-model="description"
        class="field"
        maxlength="2000"
        rows="4"
        placeholder="Size, condition, pickup times…"
      ></textarea>
    </label>
    <label class="label">
      Photo <span class="font-normal text-stone-400">(optional)</span>
      <input
        type="file"
        accept="image/*"
        class="text-sm text-stone-500 file:mr-3 file:rounded-full file:border-0 file:bg-orange-50 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-orange-700 hover:file:bg-orange-100"
        @change="photo = ($event.target as HTMLInputElement).files?.[0] ?? null"
      />
    </label>
    <fieldset class="flex flex-col gap-2 rounded-2xl bg-stone-50 p-4 ring-1 ring-stone-200">
      <legend class="float-left mb-1 text-sm font-medium text-stone-700">Location</legend>
      <div class="flex gap-2">
        <div class="relative flex-1">
          <input
            v-model="address"
            class="field"
            role="combobox"
            aria-label="Address"
            aria-autocomplete="list"
            aria-controls="address-options"
            :aria-expanded="suggestions.length > 0"
            :aria-activedescendant="active >= 0 ? `address-option-${active}` : undefined"
            autocomplete="off"
            placeholder="Street address"
            @input="suggest"
            @blur="closeSuggestions"
            @keydown.down.prevent="move(1)"
            @keydown.up.prevent="move(-1)"
            @keydown.esc="closeSuggestions"
            @keydown.enter.prevent="findAddress"
          />
          <ul
            v-if="suggestions.length"
            id="address-options"
            role="listbox"
            class="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-white text-sm shadow-lg ring-1 ring-stone-200"
          >
            <li
              v-for="(s, i) in suggestions"
              :id="`address-option-${i}`"
              :key="i"
              role="option"
              :aria-selected="i === active"
              class="cursor-pointer px-3 py-2"
              :class="
                i === active ? 'bg-orange-50 text-orange-700' : 'text-stone-700 hover:bg-stone-50'
              "
              @mousedown.prevent="pick(s)"
            >
              {{ s.label }}
            </li>
          </ul>
        </div>
        <button type="button" class="btn-ghost" @click="findAddress">Find</button>
      </div>
      <p class="text-xs text-stone-500">
        <span :class="pin ? 'font-medium text-emerald-700' : ''">
          {{ pin ? "✓ Pin set. Click the map to move it." : "Or click the map to drop a pin." }}
        </span>
        Others only see an area of about 400 m around it.
      </p>
    </fieldset>
    <p
      v-if="error"
      class="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200"
      role="alert"
    >
      {{ error }}
    </p>
    <div class="flex gap-2">
      <button type="submit" class="btn flex-1" :disabled="busy">
        {{ busy ? "Saving…" : item ? "Save" : "Post" }}
      </button>
      <button type="button" class="btn-ghost" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
