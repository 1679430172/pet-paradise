<template>
  <div class="practice-picker">
    <div class="practice-modes" role="group" aria-label="练习方式">
      <button
        v-for="(mode, key) in practiceModes" :key="key"
        type="button" :aria-pressed="draft.mode === key"
        @click="changeMode(key)"
      >{{ mode.label }}</button>
    </div>
    <p class="hint">{{ hints[draft.mode] }}</p>

    <div
      v-for="group in groups" :key="group.key"
      class="picker-group" role="group" :aria-label="group.label"
    >
      <div class="group-header">
        <h3>{{ group.label }}</h3>
        <small>已选 {{ draft[group.key].length }} / {{ group.sounds.length }}</small>
        <button
          type="button" :disabled="draft[group.key].length === group.sounds.length"
          @click="draft[group.key] = group.sounds.slice()"
        >全选</button>
        <button type="button" :disabled="!draft[group.key].length" @click="draft[group.key] = []">清空</button>
      </div>
      <div class="choices">
        <button
          v-for="sound in group.sounds" :key="sound"
          type="button" :aria-label="sound" :aria-pressed="draft[group.key].includes(sound)"
          @click="toggle(group, sound)"
        >{{ sound.replaceAll('a', 'ɑ') }}</button>
      </div>
    </div>

    <div class="picker-footer">
      <p role="status" :class="{ warning: !count && !missing.length }">
        <template v-if="count">可练习 <strong>{{ count }}</strong> 个{{ draft.mode === 'letters' ? '字母' : '音节' }}</template>
        <template v-else-if="draft.mode === 'letters'">请至少选一个字母</template>
        <template v-else-if="missing.length">请选择{{ missing.join('、') }}</template>
        <template v-else>题库里没有这个组合，请换一组字母。</template>
      </p>
      <div class="actions">
        <button v-if="initialRange" type="button" @click="emit('cancel')">取消</button>
        <button class="start" type="button" :disabled="!count" @click="emit('start', draft)">开始练习</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  emptyRange, practiceCards, practiceModes, type PracticeGroup, type PracticeMode, type PracticeRange,
} from '../../lib/pinyinPractice'

const props = defineProps<{ initialRange?: PracticeRange }>()
const emit = defineEmits<{ start: [range: PracticeRange]; cancel: [] }>()
const hints = {
  letters: '选出想认读的字母，可以只选声母或韵母。',
  two: '选声母和韵母，练习两拼。j、q、x 跟 ü 相拼时，记得选 ü。',
  three: '分别选声母、介母和韵母，例如 g + u + a。',
  whole: '选出想练习的整体认读音节，随机抽取不同声调。',
}
const draft = ref(props.initialRange ? { ...props.initialRange } : emptyRange('letters'))
const groups = computed(() => practiceModes[draft.value.mode].groups)
const count = computed(() => practiceCards(draft.value).length)
const missing = computed(() => groups.value.filter(group => !draft.value[group.key].length).map(group => group.label))

function changeMode(mode: PracticeMode) {
  if (draft.value.mode !== mode) draft.value = emptyRange(mode)
}

function toggle({ key, sounds }: PracticeGroup, sound: string) {
  const picked = new Set(draft.value[key])
  if (picked.has(sound)) picked.delete(sound)
  else picked.add(sound)
  draft.value[key] = sounds.filter(value => picked.has(value))
}
</script>

<style scoped>
.practice-picker { container-type: inline-size; }
button {
  border-radius: 11px;
  color: var(--purple);
  background: transparent;
  font-weight: 600;
  cursor: pointer;
}
button:disabled { opacity: .45; cursor: default; }
button:focus-visible { outline: 3px solid var(--purple); outline-offset: 2px; }
.practice-modes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  background: #f2ebff;
  border-radius: 14px;
}
.practice-modes button { min-height: 42px; font-size: .95rem; }
.practice-modes button[aria-pressed="true"] { color: white; background: var(--purple); }
.hint { margin: 12px 0 16px; color: #635575; font-size: .95rem; }
.picker-group + .picker-group { margin-top: 16px; }
.group-header, .picker-footer, .actions { display: flex; align-items: center; gap: 8px; }
.group-header { margin-bottom: 6px; }
.group-header h3 { font-size: 1rem; }
.group-header small { margin-right: auto; color: #635575; }
.group-header button { min-height: 36px; padding: 0 6px; font-size: .88rem; }
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(50px, 1fr));
  gap: 8px;
}
.choices button {
  position: relative;
  min-height: 44px;
  border: 1px solid #dcd0f4;
  background: white;
  color: var(--ink);
  font: 400 1.25rem Arial, sans-serif;
}
.choices button[aria-pressed="true"] { border-color: #8962bf; color: var(--purple); background: var(--lavender); }
.choices button[aria-pressed="true"]::after {
  content: '✓';
  position: absolute;
  top: 1px;
  right: 3px;
  font-size: .7rem;
  font-weight: 700;
}
@media (hover: hover) {
  button:not(:disabled, [aria-pressed="true"], .start):hover { background: #f7f1ff; }
  .choices button:hover { border-color: #8962bf; }
}
.picker-footer {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid #e8dff1;
  justify-content: space-between;
  flex-wrap: wrap;
  color: var(--purple);
}
.picker-footer strong { font-size: 1.2rem; }
.picker-footer .warning { color: #9a4318; }
.actions { margin-left: auto; }
.actions button { min-height: 44px; padding: 8px 16px; }
.actions .start { background: var(--purple); color: white; }
@container (max-width: 380px) {
  .practice-modes { grid-template-columns: 1fr 1fr; }
  .choices { grid-template-columns: repeat(auto-fill, minmax(46px, 1fr)); gap: 6px; }
  .group-header { gap: 4px; }
  .group-header small { font-size: .75rem; }
  .actions { width: 100%; }
  .actions .start { flex: 1; }
}
</style>
