<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, onMounted, ref, watch } from "vue";
import ItemForm from "./components/ItemForm.vue";
import KindPicker from "./components/KindPicker.vue";
import MapView from "./components/MapView.vue";
import { KIND_ICONS } from "./furniture";
import { inMassachusetts, OUTSIDE_MA } from "./massachusetts";
import type { Item, Kind, LatLng } from "./types";

const base = import.meta.env.BASE_URL;
const demo = import.meta.env.MODE === "demo";

const email = ref("");
const items = ref<Item[]>([]);
const selectedId = ref<number | null>(null);
const hoveredId = ref<number | null>(null);
const filter = ref<Kind | null>(null);
const posting = ref(false);
// The listing being edited while posting; null when posting a new one.
const editing = ref<Item | null>(null);
const pin = ref<LatLng | null>(null);
const mapView = ref<InstanceType<typeof MapView>>();

const selected = computed(() => items.value.find((i) => i.id === selectedId.value) ?? null);
const shown = computed(() =>
  filter.value ? items.value.filter((i) => i.kind === filter.value) : items.value,
);
const contactHref = computed(
  () =>
    selected.value &&
    `mailto:${selected.value.ownerEmail}?subject=${encodeURIComponent(`flea-me: ${selected.value.name}`)}`,
);

// The selected item lives in the URL as ?item=<id> so listings can be shared and back/forward work.
// A query string, not a path, so the static GitHub Pages demo needs no SPA fallback.
const itemFromUrl = () => Number(new URLSearchParams(location.search).get("item")) || null;

function selectFromUrl() {
  const id = itemFromUrl();
  if (id && items.value.some((i) => i.id === id)) select(id);
  else selectedId.value = null;
}

watch(selectedId, (id) => {
  if (id === itemFromUrl()) return;
  const url = new URL(location.href);
  if (id) url.searchParams.set("item", String(id));
  else url.searchParams.delete("item");
  history.pushState(null, "", url);
});

onMounted(async () => {
  addEventListener("popstate", selectFromUrl);
  email.value = (await (await fetch("/api/me")).json()).email;
  items.value = await (await fetch("/api/items")).json();
  selectFromUrl();
});

function select(id: number) {
  if (posting.value) return;
  selectedId.value = id;
  hoveredId.value = null; // the list unmounts without firing mouseleave
  if (selected.value) mapView.value?.show(selected.value);
}

function pick(pos: LatLng) {
  if (!posting.value) return;
  if (!inMassachusetts(pos)) return alert(OUTSIDE_MA);
  pin.value = pos;
}

function locate(pos: LatLng) {
  pin.value = pos;
  mapView.value?.show(pos, 16);
}

function startPosting(item: Item | null = null) {
  posting.value = true;
  editing.value = item;
  pin.value = item && { lat: item.lat, lng: item.lng };
  selectedId.value = null;
}

function stopPosting() {
  posting.value = false;
  pin.value = null;
  selectedId.value = editing.value?.id ?? null;
  editing.value = null;
}

function saved(item: Item) {
  const old = editing.value;
  stopPosting();
  items.value = old
    ? items.value.map((i) => (i.id === item.id ? item : i))
    : [item, ...items.value];
  selectedId.value = item.id;
}

async function remove(item: Item) {
  if (!confirm(`Remove "${item.name}"?`)) return;
  const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
  if (!res.ok) return alert("Could not remove it. Try again.");
  items.value = items.value.filter((i) => i.id !== item.id);
  selectedId.value = null;
}
</script>

<template>
  <div class="flex h-dvh flex-col bg-stone-100 text-stone-800 antialiased">
    <header
      class="z-10 flex items-center gap-3 border-b border-stone-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6"
    >
      <h1>
        <button
          type="button"
          class="group flex items-center gap-2 rounded-lg text-xl font-black tracking-tight text-stone-900 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-orange-600 motion-safe:active:scale-90"
          @click="
            filter = null;
            selectedId = null;
            mapView?.reset();
          "
        >
          <img
            :src="`${base}logo.svg`"
            alt=""
            class="size-8 rounded-lg shadow-sm transition-transform duration-200 motion-safe:group-hover:-rotate-12 motion-safe:group-hover:scale-110 motion-safe:group-active:rotate-12"
          />
          flea<span class="-ml-2 text-orange-600 transition-colors group-hover:text-orange-500"
            >·me</span
          >
        </button>
      </h1>
      <p class="hidden text-sm text-stone-500 md:block">
        Free furniture in Somerville · Cambridge · Medford
      </p>
      <div class="ml-auto flex items-center gap-3">
        <span v-if="email" class="hidden text-sm text-stone-500 sm:inline">
          {{ email }}
          <template v-if="!demo">
            ·
            <a
              class="font-medium text-stone-700 hover:text-orange-700"
              href="/cdn-cgi/access/logout"
              >Log out</a
            >
          </template>
        </span>
        <button v-if="!posting" class="btn" @click="startPosting()">+ Post furniture</button>
      </div>
    </header>
    <main class="flex min-h-0 flex-1 flex-col md:flex-row">
      <aside
        class="order-2 min-h-0 flex-1 overflow-y-auto border-t border-stone-200 bg-white p-5 md:order-1 md:w-md md:flex-none md:border-t-0 md:border-r"
      >
        <ItemForm
          v-if="posting"
          :key="editing?.id ?? 'new'"
          :pin
          :item="editing"
          @locate="locate"
          @saved="saved"
          @cancel="stopPosting"
        />
        <article v-else-if="selected" class="flex flex-col gap-4">
          <button
            class="-ml-3 self-start rounded-full px-4 py-2.5 text-base font-medium text-stone-600 hover:bg-orange-50 hover:text-orange-700 active:bg-orange-100"
            @click="selectedId = null"
          >
            ← All furniture
          </button>
          <img
            v-if="selected.photoUrl"
            class="aspect-4/3 w-full rounded-2xl object-cover shadow-sm ring-1 ring-stone-200"
            :src="selected.photoUrl"
            :alt="selected.name"
          />
          <div
            v-else
            class="grid aspect-4/3 w-full place-items-center rounded-2xl bg-stone-100 text-stone-400 ring-1 ring-stone-200"
            :title="`Type: ${selected.kind}`"
          >
            <component
              :is="KIND_ICONS[selected.kind]"
              class="size-20"
              :aria-label="selected.kind"
            />
          </div>
          <div>
            <h2 class="flex items-center gap-2 text-2xl font-bold tracking-tight text-stone-900">
              <span class="shrink-0" :title="`Type: ${selected.kind}`">
                <component
                  :is="KIND_ICONS[selected.kind]"
                  class="size-7 text-orange-600"
                  :aria-label="selected.kind"
                />
              </span>
              {{ selected.name }}
            </h2>
            <p class="mt-1 text-sm text-stone-600">Type: {{ selected.kind }}</p>
            <p class="mt-1 text-xs text-stone-400">
              Posted {{ new Date(selected.createdAt).toLocaleDateString() }}
            </p>
          </div>
          <p v-if="selected.description" class="whitespace-pre-wrap text-stone-700">
            {{ selected.description }}
          </p>
          <div class="rounded-2xl bg-stone-50 p-4 ring-1 ring-stone-200">
            <template v-if="selected.mine">
              <p class="mb-3 text-sm text-stone-500">Your listing. Remove it once it's gone.</p>
              <div class="flex gap-2">
                <button class="btn-ghost flex-1" @click="startPosting(selected)">Edit</button>
                <button
                  class="btn flex-1 bg-red-600 hover:bg-red-700 focus-visible:outline-red-600"
                  @click="remove(selected)"
                >
                  Remove
                </button>
              </div>
            </template>
            <template v-else>
              <p class="mb-3 text-sm text-stone-500">
                The map shows an area of about 400 m; ask the seller for the address.
              </p>
              <a class="btn w-full" :href="contactHref!">Contact seller</a>
            </template>
          </div>
        </article>
        <template v-else>
          <div class="mb-3 flex items-center justify-between gap-3">
            <h2 class="text-xs font-semibold tracking-wider text-stone-400 uppercase">
              {{ shown.length }} {{ shown.length === 1 ? "item" : "items" }} up for grabs
            </h2>
            <div class="flex items-center gap-1">
              <KindPicker
                v-model="filter"
                label="Filter by type"
                placeholder=""
                any-label="All types"
              />
              <button
                v-if="filter"
                type="button"
                aria-label="Clear filter"
                title="Clear filter"
                class="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 focus-visible:outline-2 focus-visible:outline-orange-600"
                @click="filter = null"
              >
                <X class="size-4" />
              </button>
            </div>
          </div>
          <div
            v-if="!shown.length"
            class="rounded-2xl border-2 border-dashed border-stone-200 p-8 text-center text-sm text-stone-500"
          >
            {{
              items.length ? "Nothing of that type right now." : "Nothing listed yet. Be the first!"
            }}
          </div>
          <ul class="flex flex-col gap-2">
            <li v-for="item in shown" :key="item.id">
              <button
                class="group flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-orange-600"
                :class="{ 'bg-stone-50': hoveredId === item.id }"
                @click="select(item.id)"
                @mouseenter="hoveredId = item.id"
                @mouseleave="hoveredId = null"
              >
                <img
                  v-if="item.photoUrl"
                  class="size-16 shrink-0 rounded-xl object-cover ring-1 ring-stone-200"
                  :src="item.photoUrl"
                  alt=""
                />
                <span
                  v-else
                  class="grid size-16 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-400 ring-1 ring-stone-200"
                >
                  <component :is="KIND_ICONS[item.kind]" class="size-7" />
                </span>
                <span class="min-w-0 flex-1">
                  <span
                    class="block truncate font-semibold text-stone-900 group-hover:text-orange-700"
                    :class="{ 'text-orange-700': hoveredId === item.id }"
                  >
                    {{ item.name }}
                  </span>
                  <span class="block truncate text-sm text-stone-500">{{ item.description }}</span>
                </span>
                <span
                  v-if="item.mine"
                  class="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-800"
                  >yours</span
                >
              </button>
            </li>
          </ul>
        </template>
      </aside>
      <MapView
        ref="mapView"
        class="order-1 h-[45dvh] md:order-2 md:h-auto md:flex-1"
        :class="{ picking: posting }"
        :items="shown"
        :selected-id="selectedId"
        :hovered-id="hoveredId"
        :pin
        @select="select"
        @hover="hoveredId = $event"
        @pick="pick"
      />
    </main>
  </div>
</template>
