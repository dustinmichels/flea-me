<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ItemForm from './components/ItemForm.vue'
import MapView from './components/MapView.vue'
import type { Item, LatLng } from './types'

const email = ref('')
const items = ref<Item[]>([])
const selectedId = ref<number | null>(null)
const posting = ref(false)
const pin = ref<LatLng | null>(null)
const mapView = ref<InstanceType<typeof MapView>>()

const selected = computed(() => items.value.find((i) => i.id === selectedId.value) ?? null)
const contactHref = computed(
  () => selected.value && `mailto:${selected.value.ownerEmail}?subject=${encodeURIComponent(`flea-me: ${selected.value.name}`)}`,
)

onMounted(async () => {
  email.value = (await (await fetch('/api/me')).json()).email
  items.value = await (await fetch('/api/items')).json()
})

function select(id: number) {
  if (posting.value) return
  selectedId.value = id
  if (selected.value) mapView.value?.show(selected.value)
}

function pick(pos: LatLng) {
  if (posting.value) pin.value = pos
}

function locate(pos: LatLng) {
  pin.value = pos
  mapView.value?.show(pos, 16)
}

function startPosting() {
  posting.value = true
  selectedId.value = null
}

function stopPosting() {
  posting.value = false
  pin.value = null
}

function created(item: Item) {
  stopPosting()
  items.value = [item, ...items.value]
  selectedId.value = item.id
}

async function remove(item: Item) {
  if (!confirm(`Remove "${item.name}"?`)) return
  const res = await fetch(`/api/items/${item.id}`, { method: 'DELETE' })
  if (!res.ok) return alert('Could not remove it. Try again.')
  items.value = items.value.filter((i) => i.id !== item.id)
  selectedId.value = null
}
</script>

<template>
  <header>
    <h1>flea-me</h1>
    <button v-if="!posting" @click="startPosting">Post furniture</button>
    <span v-if="email" class="me">{{ email }} · <a href="/cdn-cgi/access/logout">Log out</a></span>
  </header>
  <main>
    <MapView
      ref="mapView"
      :class="{ picking: posting }"
      :items
      :selected-id="selectedId"
      :pin
      @select="select"
      @pick="pick"
    />
    <aside>
      <ItemForm v-if="posting" :pin @locate="locate" @created="created" @cancel="stopPosting" />
      <article v-else-if="selected" class="detail">
        <button class="link" @click="selectedId = null">← All furniture</button>
        <img :src="selected.photoUrl" :alt="selected.name" />
        <h2>{{ selected.name }}</h2>
        <p class="description">{{ selected.description }}</p>
        <template v-if="selected.mine">
          <p class="hint">Your listing. Remove it once it's gone.</p>
          <button @click="remove(selected)">Remove listing</button>
        </template>
        <template v-else>
          <p class="hint">The map shows an area of about 400 m; ask the seller for the address.</p>
          <a class="button" :href="contactHref!">Contact seller</a>
        </template>
      </article>
      <template v-else>
        <p v-if="!items.length" class="hint">Nothing listed yet. Be the first!</p>
        <ul class="list">
          <li v-for="item in items" :key="item.id">
            <button @click="select(item.id)">
              <img :src="item.photoUrl" alt="" />
              <span>{{ item.name }}</span>
              <small v-if="item.mine">yours</small>
            </button>
          </li>
        </ul>
      </template>
    </aside>
  </main>
</template>

<style>
* {
  box-sizing: border-box;
}
html,
body,
#app {
  height: 100%;
  margin: 0;
}
body {
  font-family: system-ui, sans-serif;
  color: #1f2937;
}
#app {
  display: flex;
  flex-direction: column;
}
header {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid #e5e7eb;
}
header h1 {
  font-size: 1.25rem;
  margin: 0;
}
.me {
  margin-left: auto;
  font-size: 0.875rem;
}
main {
  flex: 1;
  display: flex;
  min-height: 0;
}
.map {
  flex: 1;
}
.map.picking {
  cursor: crosshair;
}
aside {
  width: 360px;
  overflow-y: auto;
  padding: 1rem;
  border-left: 1px solid #e5e7eb;
}
@media (max-width: 700px) {
  main {
    flex-direction: column;
  }
  aside {
    width: auto;
    flex: 1;
    border-left: 0;
    border-top: 1px solid #e5e7eb;
  }
}
button,
.button {
  font: inherit;
  padding: 0.4rem 0.8rem;
  border: 1px solid #2563eb;
  border-radius: 6px;
  background: #2563eb;
  color: white;
  cursor: pointer;
  text-decoration: none;
  display: inline-block;
}
button[type='button'],
button.link {
  background: white;
  color: #2563eb;
}
button.link {
  border: 0;
  padding: 0;
  margin-bottom: 0.5rem;
}
button:disabled {
  opacity: 0.6;
}
.list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.list button {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.5rem;
  background: white;
  color: inherit;
  border: 0;
  border-bottom: 1px solid #e5e7eb;
  border-radius: 0;
  text-align: left;
}
.list img {
  width: 56px;
  height: 56px;
  object-fit: cover;
  border-radius: 4px;
}
.list small {
  margin-left: auto;
  color: #6b7280;
}
.detail img {
  width: 100%;
  border-radius: 6px;
}
.description {
  white-space: pre-wrap;
}
.hint {
  font-size: 0.875rem;
  color: #6b7280;
}
.error {
  color: #b91c1c;
}
.item-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.item-form h2 {
  margin: 0;
}
.item-form label {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.item-form input,
.item-form textarea {
  font: inherit;
  padding: 0.4rem;
}
.item-form fieldset {
  border: 1px solid #e5e7eb;
  border-radius: 6px;
}
.row {
  display: flex;
  gap: 0.5rem;
}
.row input {
  flex: 1;
}
</style>
