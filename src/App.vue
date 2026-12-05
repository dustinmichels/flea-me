<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import ItemForm from "./components/ItemForm.vue";
import MapView from "./components/MapView.vue";
import type { Item, LatLng } from "./types";

const base = import.meta.env.BASE_URL;
const demo = import.meta.env.MODE === "demo";

const email = ref("");
const items = ref<Item[]>([]);
const selectedId = ref<number | null>(null);
const hoveredId = ref<number | null>(null);
const posting = ref(false);
const pin = ref<LatLng | null>(null);
const mapView = ref<InstanceType<typeof MapView>>();

const selected = computed(() => items.value.find((i) => i.id === selectedId.value) ?? null);
const contactHref = computed(
  () =>
    selected.value &&
    `mailto:${selected.value.ownerEmail}?subject=${encodeURIComponent(`flea-me: ${selected.value.name}`)}`,
);

onMounted(async () => {
  email.value = (await (await fetch("/api/me")).json()).email;
  items.value = await (await fetch("/api/items")).json();
});

function select(id: number) {
  if (posting.value) return;
  selectedId.value = id;
  hoveredId.value = null; // the list unmounts without firing mouseleave
  if (selected.value) mapView.value?.show(selected.value);
}

function pick(pos: LatLng) {
  if (posting.value) pin.value = pos;
}

function locate(pos: LatLng) {
  pin.value = pos;
  mapView.value?.show(pos, 16);
}

function startPosting() {
  posting.value = true;
  selectedId.value = null;
}

function stopPosting() {
  posting.value = false;
  pin.value = null;
}

function created(item: Item) {
  stopPosting();
  items.value = [item, ...items.value];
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
      <h1 class="flex items-center gap-2 text-xl font-black tracking-tight text-stone-900">
        <img :src="`${base}logo.svg`" alt="" class="size-8 rounded-lg shadow-sm" />
        flea<span class="-ml-2 text-orange-600">·me</span>
      </h1>
      <p class="hidden text-sm text-stone-500 md:block">Free furniture, near you.</p>
      <div class="ml-auto flex items-center gap-3">
        <span v-if="email" class="hidden text-sm text-stone-500 sm:inline">
          {{ email }}
          <template v-if="!demo">
            ·
            <a class="font-medium text-stone-700 hover:text-orange-700" href="/cdn-cgi/access/logout"
              >Log out</a
            >
          </template>
        </span>
        <button v-if="!posting" class="btn" @click="startPosting">+ Post furniture</button>
      </div>
    </header>
    <main class="flex min-h-0 flex-1 flex-col md:flex-row">
      <aside
        class="order-2 min-h-0 flex-1 overflow-y-auto border-t border-stone-200 bg-white p-5 md:order-1 md:w-96 md:flex-none md:border-t-0 md:border-r"
      >
        <ItemForm v-if="posting" :pin @locate="locate" @created="created" @cancel="stopPosting" />
        <article v-else-if="selected" class="flex flex-col gap-4">
          <button
            class="self-start text-sm font-medium text-stone-500 hover:text-orange-700"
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
          <div>
            <h2 class="text-2xl font-bold tracking-tight text-stone-900">{{ selected.name }}</h2>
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
              <button
                class="btn w-full bg-red-600 hover:bg-red-700 focus-visible:outline-red-600"
                @click="remove(selected)"
              >
                Remove listing
              </button>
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
          <h2 class="mb-3 text-xs font-semibold tracking-wider text-stone-400 uppercase">
            {{ items.length }} {{ items.length === 1 ? "item" : "items" }} up for grabs
          </h2>
          <div
            v-if="!items.length"
            class="rounded-2xl border-2 border-dashed border-stone-200 p-8 text-center text-sm text-stone-500"
          >
            Nothing listed yet. Be the first!
          </div>
          <ul class="flex flex-col gap-2">
            <li v-for="item in items" :key="item.id">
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
                <span v-else class="size-16 shrink-0 rounded-xl bg-stone-100 ring-1 ring-stone-200" />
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
        :items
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
