<script setup lang="ts">
import {
  type ExpressionSpecification,
  type GeoJSONSource,
  LngLatBounds,
  Map as MapLibre,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { Polygon } from "geojson";
import type { Item, LatLng } from "../types";

// The worker is loaded relative to the library file by default, which breaks once Vite bundles it.
setWorkerUrl(new URL(workerUrl, location.href).href);

// Matches FUZZ_METERS in server/src/index.ts: other people's items are drawn as an area, not a point.
const AREA_METERS = 400;
const ITEM_LAYERS = ["item-areas", "item-points"];

const props = defineProps<{ items: Item[]; selectedId: number | null; pin: LatLng | null }>();
const emit = defineEmits<{ select: [id: number]; pick: [pos: LatLng] }>();

const el = ref<HTMLElement>();
let map: MapLibre;
let ready = false;
let fitted = false;
const pinMarker = new Marker({ color: "#1c1917" });
const tooltip = new Popup({ closeButton: false, closeOnClick: false, offset: 10 });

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

function drawItems() {
  if (!ready) return;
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
  if (!fitted && props.items.length) {
    fitted = true;
    const bounds = new LngLatBounds();
    for (const i of props.items) bounds.extend([i.lng, i.lat]);
    map.fitBounds(bounds, { maxZoom: 13, padding: 60, duration: 0 });
  }
}

function drawPin() {
  if (props.pin) pinMarker.setLngLat([props.pin.lng, props.pin.lat]).addTo(map);
  else pinMarker.remove();
}

onMounted(() => {
  map = new MapLibre({
    container: el.value!,
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: [0, 20],
    zoom: 1.5,
    attributionControl: { compact: true },
  });
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");

  map.on("load", () => {
    map.addSource("items", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    const color: ExpressionSpecification = ["case", ["get", "selected"], "#c2410c", "#f97316"];
    map.addLayer({
      id: "item-areas",
      type: "fill",
      source: "items",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": color, "fill-opacity": ["case", ["get", "selected"], 0.35, 0.2] },
    });
    map.addLayer({
      id: "item-outlines",
      type: "line",
      source: "items",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "line-color": color, "line-width": ["case", ["get", "selected"], 3, 1.5] },
    });
    map.addLayer({
      id: "item-points",
      type: "circle",
      source: "items",
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-color": color,
        "circle-radius": ["case", ["get", "selected"], 10, 8],
        "circle-stroke-color": "#fff",
        "circle-stroke-width": 2,
      },
    });
    ready = true;
    drawItems();
  });

  for (const layer of ITEM_LAYERS) {
    map.on("mousemove", layer, (e) => {
      map.getCanvas().style.cursor = "pointer";
      tooltip.setLngLat(e.lngLat).setText(e.features![0]!.properties.name).addTo(map);
    });
    map.on("mouseleave", layer, () => {
      map.getCanvas().style.cursor = "";
      tooltip.remove();
    });
  }

  map.on("click", (e) => {
    const [hit] = ready ? map.queryRenderedFeatures(e.point, { layers: ITEM_LAYERS }) : [];
    if (hit) emit("select", hit.properties.id);
    else emit("pick", { lat: e.lngLat.lat, lng: e.lngLat.lng });
  });

  drawPin();
});

onBeforeUnmount(() => map.remove());

watch(() => [props.items, props.selectedId], drawItems);
watch(() => props.pin, drawPin);

defineExpose({
  show(pos: LatLng, zoom = Math.max(map.getZoom(), 14)) {
    map.flyTo({ center: [pos.lng, pos.lat], zoom });
  },
});
</script>

<template>
  <!-- Inner container: Vue's class patching on the root would wipe MapLibre's own classes. -->
  <div>
    <div ref="el" class="size-full"></div>
  </div>
</template>
