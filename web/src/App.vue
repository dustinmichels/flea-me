<script setup lang="ts">
import { onMounted, ref } from 'vue'

type Item = { id: number; name: string }

const items = ref<Item[]>([])
const name = ref('')

async function load() {
  items.value = await (await fetch('/api/items')).json()
}

async function add() {
  if (!name.value.trim()) return
  await fetch('/api/items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.value }),
  })
  name.value = ''
  await load()
}

onMounted(load)
</script>

<template>
  <h1>flea-me</h1>
  <form @submit.prevent="add">
    <input v-model="name" placeholder="New item" aria-label="New item name" />
    <button type="submit">Add</button>
  </form>
  <ul>
    <li v-for="item in items" :key="item.id">{{ item.name }}</li>
  </ul>
</template>
