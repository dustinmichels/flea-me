<script setup lang="ts">
import {
  type ExpressionSpecification,
  type GeoJSONSource,
  Map as MapLibre,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { LoaderCircle } from "@lucide/vue";
import { h, onBeforeUnmount, onMounted, ref, render, watch } from "vue";
import type { Polygon } from "geojson";
import { KIND_ICONS } from "../furniture";
import type { Item, LatLng } from "../types";

// The worker is loaded relative to the library file by default, which breaks once Vite bundles it.
setWorkerUrl(new URL(workerUrl, location.href).href);

// Matches FUZZ_METERS in worker/index.ts: other people's items are drawn as an area, not a point.
const AREA_METERS = 400;
const ITEM_LAYERS = ["item-areas", "item-points"];

const props = defineProps<{
  items: Item[];
  selectedId: number | null;
  hoveredId: number | null;
  pin: LatLng | null;
}>();
const emit = defineEmits<{
  select: [id: number];
  hover: [id: number | null];
  pick: [pos: LatLng];
}>();

const el = ref<HTMLElement>();
let map: MapLibre;
let ready = false;
const loading = ref(true);
const pinMarker = new Marker({ color: "#1c1917" });
const tooltip = new Popup({ closeButton: false, closeOnClick: false, offset: 10 });
let mapHoverId: number | null = null; // item under the cursor, so list hovers can be told apart
let listTooltip = false; // tooltip currently belongs to a list hover
let tooltipItem: number | null = null; // item the tooltip content was built for; rebuilt only on change

// 48-gon approximating a circle of `meters` around `pos` (fine at these sizes).
function circle(pos: LatLng, meters: number): Polygon {
  const dLat = meters / 111_320;
  const dLng = dLat / Math.cos((pos.lat * Math.PI) / 180);
  const ring = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return [pos.lng + dLng * Math.cos(a), pos.lat + dLat * Math.sin(a)];
  });
  return { type: "Polygon", coordinates: [ring] };
}

// Tooltip content: the item's type icon and name.
function labelItem(id: number) {
  if (tooltipItem === id) return;
  const item = props.items.find((i) => i.id === id);
  if (!item) return;
  const el = document.createElement("div");
  render(
    h("div", { class: "flex items-center gap-1.5" }, [
      h(KIND_ICONS[item.kind], { class: "size-4 shrink-0 text-orange-600" }),
      item.name,
    ]),
    el,
  );
  tooltip.setDOMContent(el);
  tooltipItem = id;
}

function drawItems() {
  if (!ready) return;
  tooltipItem = null; // an edited item may have a new name or type
  (map.getSource("items") as GeoJSONSource).setData({
    type: "FeatureCollection",
    features: props.items.map((item) => ({
      type: "Feature",
      id: item.id,
      properties: { id: item.id, name: item.name, selected: item.id === props.selectedId },
      geometry: item.mine
        ? { type: "Point", coordinates: [item.lng, item.lat] }
        : circle(item, AREA_METERS),
    })),
  });
}

function drawPin() {
  if (props.pin) pinMarker.setLngLat([props.pin.lng, props.pin.lat]).addTo(map);
  else pinMarker.remove();
}

// Initial view, between Somerville and Medford, MA; the header logo flies back here.
const HOME = { center: [-71.105, 42.405] as [number, number], zoom: 12.5 };

onMounted(() => {
  map = new MapLibre({
    container: el.value!,
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: HOME.center,
    zoom: HOME.zoom,
    minZoom: 9, // roughly eastern Massachusetts; further out isn't useful for local listings
    attributionControl: { compact: true },
  });
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");

  map.on("load", () => {
    // MapLibre opens the compact attribution on first render; start it collapsed (the "i" button still expands it).
    el.value!.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    map.addSource("items", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    // Hover (from map or list) is feature-state so it restyles without re-setting the data.
    const active: ExpressionSpecification = [
      "any",
      ["get", "selected"],
      ["boolean", ["feature-state", "hover"], false],
    ];
    const color: ExpressionSpecification = ["case", active, "#c2410c", "#f97316"];
    map.addLayer({
      id: "item-areas",
      type: "fill",
      source: "items",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": color, "fill-opacity": ["case", active, 0.35, 0.2] },
    });
    map.addLayer({
      id: "item-outlines",
      type: "line",
      source: "items",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "line-color": color, "line-width": ["case", active, 3, 1.5] },
    });
    map.addLayer({
      id: "item-points",
      type: "circle",
      source: "items",
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-color": color,
        "circle-radius": ["case", active, 10, 8],
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    });
    ready = true;
    loading.value = false;
    drawItems();
  });

  // Label whatever is under the cursor: an item if there is one, else the topmost named base-map feature.
  map.on("mousemove", (e) => {
    const features = map.queryRenderedFeatures(e.point);
    const item = features.find((f) => f.source === "items");
    const label = !item && features.find((f) => f.properties.name)?.properties.name;
    map.getCanvas().style.cursor = item ? "pointer" : "";
    if (item) labelItem(item.properties.id);
    else if (label) {
      tooltip.setText(label);
      tooltipItem = null;
    }
    if (item || label) tooltip.setLngLat(e.lngLat).addTo(map);
    else tooltip.remove();
    mapHoverId = item ? item.properties.id : null;
    listTooltip = false;
    emit("hover", mapHoverId);
  });
  map.on("mouseout", () => {
    map.getCanvas().style.cursor = "";
    tooltip.remove();
    mapHoverId = null;
    emit("hover", null);
  });

  map.on("click", (e) => {
    const [hit] = ready ? map.queryRenderedFeatures(e.point, { layers: ITEM_LAYERS }) : [];
    if (hit) emit("select", hit.properties.id);
    else emit("pick", { lat: e.lngLat.lat, lng: e.lngLat.lng });
  });

  drawPin();
});

onBeforeUnmount(() => map.remove());

watch(() => [props.items, props.selectedId], drawItems);
watch(
  () => props.hoveredId,
  (id, old) => {
    if (!ready) return;
    if (old != null) map.setFeatureState({ source: "items", id: old }, { hover: false });
    if (id != null) map.setFeatureState({ source: "items", id }, { hover: true });
    const item = id !== mapHoverId && props.items.find((i) => i.id === id);
    if (item) {
      labelItem(item.id);
      tooltip.setLngLat([item.lng, item.lat]).addTo(map);
      listTooltip = true;
    } else if (listTooltip) {
      tooltip.remove();
      listTooltip = false;
    }
  },
);
watch(() => props.pin, drawPin);

defineExpose({
  show(pos: LatLng, zoom = Math.max(map.getZoom(), 14)) {
    map.flyTo({ center: [pos.lng, pos.lat], zoom });
  },
  reset() {
    map.flyTo(HOME);
  },
});
</script>

<template>
  <!-- Inner container: Vue's class patching on the root would wipe MapLibre's own classes. -->
  <div class="relative">
    <div ref="el" class="size-full"></div>
    <div
      v-if="loading"
      class="absolute inset-0 grid place-items-center bg-stone-100"
      role="status"
      aria-label="Loading map"
    >
      <LoaderCircle class="size-8 animate-spin text-stone-500" />
    </div>
  </div>
</template>
