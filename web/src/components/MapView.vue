<script setup lang="ts">
import L from 'leaflet'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Item, LatLng } from '../types'

// Matches FUZZ_METERS in server/src/index.ts: other people's items are drawn as an area, not a point.
const AREA_METERS = 400

const props = defineProps<{ items: Item[]; selectedId: number | null; pin: LatLng | null }>()
const emit = defineEmits<{ select: [id: number]; pick: [pos: LatLng] }>()

const el = ref<HTMLElement>()
let map: L.Map
const itemLayer = L.layerGroup()
let pinMarker: L.CircleMarker | undefined
let fitted = false

function drawItems() {
  itemLayer.clearLayers()
  for (const item of props.items) {
    const selected = item.id === props.selectedId
    const style = { color: selected ? '#c2410c' : '#2563eb', weight: selected ? 3 : 1, fillOpacity: 0.25 }
    const shape = item.mine
      ? L.circleMarker([item.lat, item.lng], { ...style, radius: 8 })
      : L.circle([item.lat, item.lng], { ...style, radius: AREA_METERS })
    shape
      .bindTooltip(item.name)
      .on('click', (e) => {
        L.DomEvent.stopPropagation(e)
        emit('select', item.id)
      })
      .addTo(itemLayer)
  }
  if (!fitted && props.items.length) {
    fitted = true
    map.fitBounds(L.latLngBounds(props.items.map((i) => [i.lat, i.lng])), { maxZoom: 13, padding: [40, 40] })
  }
}

function drawPin() {
  pinMarker?.remove()
  pinMarker = props.pin
    ? L.circleMarker([props.pin.lat, props.pin.lng], { radius: 9, color: '#c2410c', fillOpacity: 0.9 }).addTo(map)
    : undefined
}

onMounted(() => {
  map = L.map(el.value!).setView([20, 0], 2)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map)
  itemLayer.addTo(map)
  map.on('click', (e) => emit('pick', { lat: e.latlng.lat, lng: e.latlng.lng }))
  drawItems()
  drawPin()
})

onBeforeUnmount(() => map.remove())

watch(() => [props.items, props.selectedId], drawItems)
watch(() => props.pin, drawPin)

defineExpose({
  show(pos: LatLng, zoom = Math.max(map.getZoom(), 14)) {
    map.setView([pos.lat, pos.lng], zoom)
  },
})
</script>

<template>
  <div ref="el" class="map"></div>
</template>
