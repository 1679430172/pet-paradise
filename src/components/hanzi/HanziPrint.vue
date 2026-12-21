<template>
  <Teleport to="body">
    <div class="hanzi-print" aria-hidden="true">
      <div v-for="(sheet, i) in sheets" :key="i" class="hanzi-sheet">
        <HanziFace
          v-for="card in sheet" :key="card.char" :card="card"
          :pinyin="pinyin" :words="words" :guide="guide"
        />
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { HanziCard } from '../../data/hanzi'
import HanziFace from './HanziFace.vue'

const props = defineProps<{ cards: HanziCard[]; pinyin: boolean; words: boolean; guide: boolean }>()
const sheets = computed(() => {
  const pages = []
  for (let i = 0; i < props.cards.length; i += 12) pages.push(props.cards.slice(i, i + 12))
  return pages
})
</script>

<style>
.hanzi-print { display: none; }
@page hanzi-cards { size: A4 portrait; margin: 10mm; }
@media print {
  body:has(> .hanzi-print) > :not(.hanzi-print) { display: none !important; }
  body:has(> .hanzi-print) { background: white; min-height: 0; }
  .hanzi-print { display: block; page: hanzi-cards; }
  .hanzi-sheet {
    --char-size: 34mm; --word-size: 4.9mm; --sound-size: 5.5mm; --face-gap: 2mm;
    display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(4, 66mm);
    gap: 3mm; break-inside: avoid;
  }
  .hanzi-sheet + .hanzi-sheet { break-before: page; }
  .hanzi-sheet .hanzi-face { border: .25mm solid #888; border-radius: 4mm; }
}
</style>
