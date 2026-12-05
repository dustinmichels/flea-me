<script setup lang="ts">
import { ref } from 'vue'
import type { Item, LatLng } from '../types'

const MAX_PHOTO_SIDE = 1600

const props = defineProps<{ pin: LatLng | null }>()
const emit = defineEmits<{ locate: [pos: LatLng]; created: [item: Item]; cancel: [] }>()

const name = ref('')
const description = ref('')
const address = ref('')
const photo = ref<File | null>(null)
const busy = ref(false)
const error = ref('')

// Re-encoding shrinks phone photos and drops their EXIF data, which often includes the GPS
// position of the seller's home.
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that photo'))), 'image/jpeg', 0.85),
  )
}

async function findAddress() {
  error.value = ''
  const q = address.value.trim()
  if (!q) return
  // OpenStreetMap Nominatim: free, max 1 request/second, so only on explicit search.
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`)
  const [hit] = res.ok ? await res.json() : []
  if (!hit) {
    error.value = 'Address not found. Try clicking the map instead.'
    return
  }
  emit('locate', { lat: Number(hit.lat), lng: Number(hit.lon) })
}

async function submit() {
  error.value = ''
  if (!props.pin) return void (error.value = 'Set a location: search an address or click the map.')
  if (!photo.value) return void (error.value = 'Add a photo.')
  busy.value = true
  try {
    const form = new FormData()
    form.set('name', name.value)
    form.set('description', description.value)
    form.set('lat', String(props.pin.lat))
    form.set('lng', String(props.pin.lng))
    form.set('photo', await shrink(photo.value), 'photo.jpg')
    const res = await fetch('/api/items', { method: 'POST', body: form })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error ?? 'Upload failed')
    emit('created', body)
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="item-form" @submit.prevent="submit">
    <h2>Post furniture</h2>
    <label>
      What is it?
      <input v-model="name" required maxlength="100" placeholder="Oak dining table" />
    </label>
    <label>
      Details
      <textarea v-model="description" maxlength="2000" rows="4" placeholder="Size, condition, pickup times…"></textarea>
    </label>
    <label>
      Photo
      <input
        type="file"
        accept="image/*"
        required
        @change="photo = ($event.target as HTMLInputElement).files?.[0] ?? null"
      />
    </label>
    <fieldset>
      <legend>Location</legend>
      <div class="row">
        <input
          v-model="address"
          aria-label="Address"
          placeholder="Street address"
          @keydown.enter.prevent="findAddress"
        />
        <button type="button" @click="findAddress">Find</button>
      </div>
      <p class="hint">
        {{ pin ? 'Pin set. Click the map to move it.' : 'Or click the map to drop a pin.' }}
        Others only see an area of about 400 m around it.
      </p>
    </fieldset>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="row">
      <button type="submit" :disabled="busy">{{ busy ? 'Posting…' : 'Post' }}</button>
      <button type="button" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
