<template>
  <span class="hanzi-face">
    <span v-if="!quiz" class="serial">{{ card.lesson }}-{{ card.index }}</span>
    <span v-if="pinyin" class="phonetic" lang="zh-Latn">{{ card.pinyin }}</span>
    <span class="character" :class="{ guide }">{{ card.char }}</span>
    <span v-if="words" class="examples">
      <span v-for="word in card.words" :key="word">{{ word }}</span>
    </span>
  </span>
</template>

<script setup lang="ts">
import type { HanziCard } from '../../data/hanzi'

defineProps<{
  card: HanziCard
  pinyin: boolean
  words: boolean
  guide: boolean
  quiz?: boolean
}>()
</script>

<style scoped>
.hanzi-face {
  position: relative; width: 100%; height: 100%; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: var(--face-gap, 10px);
  font-family: 'KaiTi', 'STKaiti', 'Kaiti SC', 'FangSong', 'Noto Serif SC', serif;
  color: #1d3536; line-height: 1.2;
}
.serial { position: absolute; right: 10px; top: 9px; font: 13px/1.2 Arial, sans-serif; color: #62746d; }
.phonetic { font: 500 var(--sound-size)/1.25 Arial, sans-serif; letter-spacing: .045em; color: #176857; }
.character {
  position: relative; display: grid; place-items: center; width: 1.08em; height: 1.08em;
  font-size: var(--char-size); font-weight: 500; line-height: 1; flex: none;
}
.guide { border: 1.5px solid #ca827b; isolation: isolate; }
.guide::before, .guide::after { content: ''; position: absolute; z-index: -1; }
.guide::before { width: 100%; top: 50%; border-top: 1px dashed #dda29a; }
.guide::after { height: 100%; left: 50%; border-left: 1px dashed #dda29a; }
.examples { display: flex; font-size: var(--word-size); white-space: nowrap; }
.examples span + span::before { content: '·'; margin: 0 .34em; color: #678077; }
@media screen and (max-width: 490px) {
  .serial { font-size: 11px; top: 6px; right: 6px; }
  .examples span + span::before { margin: 0 .13em; }
}
@media print {
  .serial { right: 3mm; top: 2mm; font-size: 9pt; }
  .hanzi-face, .serial, .phonetic, .examples span + span::before { color: #171717; }
}
</style>
