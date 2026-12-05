<script setup lang="ts">
import { ChevronDown, LayoutGrid } from "@lucide/vue";
import { computed, ref, useId, useTemplateRef } from "vue";
import { KIND_ICONS } from "../furniture";
import type { Kind } from "../types";

// One box showing the current type; clicking it opens a menu of every type.
const kind = defineModel<Kind | null>({ required: true });
// `anyLabel` adds a "no type" option (for filtering); without it a type must be chosen.
const props = defineProps<{ label: string; placeholder: string; anyLabel?: string }>();

const id = useId();
const box = useTemplateRef<HTMLElement>("box");
const menu = useTemplateRef<HTMLElement>("menu");
const pos = ref({});
const options = computed(() => [
  ...(props.anyLabel ? [null] : []),
  ...(Object.keys(KIND_ICONS) as Kind[]),
]);

// Drop down from the box, right-aligned when there isn't room to its right. Popovers render in
// the top layer, so the scrolling sidebar can't clip the menu.
function place(e: Event) {
  if ((e as ToggleEvent).newState !== "open") return;
  const r = box.value!.getBoundingClientRect();
  const fitsRight = r.left + 288 <= innerWidth - 8; // 288px = w-72
  pos.value = {
    top: `${r.bottom + 4}px`,
    ...(fitsRight ? { left: `${r.left}px` } : { right: `${innerWidth - r.right}px` }),
  };
}

function choose(k: Kind | null) {
  kind.value = k;
  menu.value!.hidePopover();
}
</script>

<template>
  <button
    ref="box"
    type="button"
    :popovertarget="id"
    aria-haspopup="true"
    :aria-label="`${label}: ${kind ?? anyLabel ?? placeholder}`"
    class="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-sm font-medium text-stone-800 capitalize shadow-sm ring-1 ring-stone-300 ring-inset hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:outline-none"
  >
    <component :is="kind ? KIND_ICONS[kind] : LayoutGrid" class="size-4 text-orange-600" />
    <span :class="{ 'text-stone-400': !kind && !anyLabel }">
      {{ kind ?? anyLabel ?? placeholder }}
    </span>
    <ChevronDown class="size-4 text-stone-400" />
  </button>
  <div
    :id
    ref="menu"
    popover
    :aria-label="label"
    :style="pos"
    class="inset-auto w-72 max-w-[calc(100vw-1rem)] rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-stone-200"
    @beforetoggle="place"
  >
    <div class="grid grid-cols-2 gap-1">
      <button
        v-for="k in options"
        :key="k ?? 'any'"
        type="button"
        class="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium capitalize transition"
        :class="
          kind === k
            ? 'bg-orange-50 text-orange-700 ring-1 ring-orange-300'
            : 'text-stone-700 hover:bg-stone-100'
        "
        :aria-pressed="kind === k"
        @click="choose(k)"
      >
        <component :is="k ? KIND_ICONS[k] : LayoutGrid" class="size-5 shrink-0" />
        {{ k ?? anyLabel }}
      </button>
    </div>
  </div>
</template>
