<template>
  <svg class="pinyin-glyph" width="100%" height="100%" aria-hidden="true" focusable="false">
    <text x="50%" y="66.6667%" text-anchor="middle">{{ glyph }}</text>
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ pinyin: string }>()
const glyph = computed(() => props.pinyin.normalize('NFD').replaceAll('a', 'ɑ').normalize('NFC'))
</script>

<style scoped>
.pinyin-glyph { display: block; fill: currentColor; }
</style>
