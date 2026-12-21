<template>
  <main ref="fullscreenTarget" class="hanzi-page" :class="{ 'game-fullscreen': fullscreen }">
    <div class="desk">
      <header class="heading">
        <h1>
          <svg viewBox="0 0 34 34" width="32" height="32" fill="currentColor" aria-hidden="true">
            <ellipse cx="5.6" cy="14" rx="3.4" ry="4.6" transform="rotate(-30 5.6 14)"/>
            <ellipse cx="13" cy="7.4" rx="3.6" ry="4.9" transform="rotate(-12 13 7.4)"/>
            <ellipse cx="22" cy="7.4" rx="3.6" ry="4.9" transform="rotate(12 22 7.4)"/>
            <ellipse cx="29" cy="14" rx="3.4" ry="4.6" transform="rotate(30 29 14)"/>
            <path d="M17.3 14C13 14 11 18 8 21c-5 5-2 12 4 10 4-1.6 6.4-1.7 10.6 0 6 2 9-5 4-10-3-3-5-7-9.3-7Z"/>
          </svg>
          识字探险
        </h1>
        <div class="tools">
          <RouterLink v-if="auth.isStudent && !fullscreen" to="/">返回首页</RouterLink>
          <button v-if="mode === 'grid' || mode === 'study'" :aria-expanded="settingsOpen"
            aria-controls="hanzi-settings" @click="settingsOpen = !settingsOpen">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h6m4 0h8M3 17h10m4 0h4"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg>
            学习设置
          </button>
          <button v-if="mode === 'grid'" :disabled="!cards.length" @click="printCards">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1"/></svg>
            打印字卡
          </button>
          <button :aria-pressed="fullscreen" @click="toggleFullscreen">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path :d="fullscreen ? 'M3 8h5V3m8 0v5h5m0 8h-5v5m-8 0v-5H3' : 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6'"/>
            </svg>
            {{ fullscreenLabel }}
          </button>
        </div>
      </header>

      <div v-show="settingsOpen && (mode === 'grid' || mode === 'study')" id="hanzi-settings" class="settings">
        <label><input type="checkbox" v-model="pinyin">显示拼音</label>
        <label><input type="checkbox" v-model="words">显示组词</label>
        <label><input type="checkbox" v-model="guide">田字格</label>
        <label><input type="checkbox" v-model="readAloud" @change="stop">点击朗读</label>
        <label v-if="mode === 'grid'"><input type="checkbox" v-model="mixed">打乱顺序</label>
      </div>

      <div class="toolbar">
        <template v-if="mode === 'grid'">
          <select v-model="lesson" aria-label="选择课程">
            <option value="all">全部汉字</option>
            <option v-for="(group, i) in hanziLessons" :key="group.title" :value="i + 1">
              第 {{ i + 1 }} 课 · {{ group.title }}
            </option>
            <option value="custom">自选多课</option>
          </select>
          <span class="count" role="status">{{ groups.length }} 课 · {{ cards.length }} 个字</span>
          <div class="actions">
            <button v-if="review.length" @click="startQuiz(review)">待复习 · {{ review.length }}</button>
            <button class="primary" :disabled="!cards.length" @click="startQuiz(cards)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2.2 0 3.3-1.2 4.6-3.1M14.4 9.1C16 6.6 17 6 19 6h2m-3-3 3 3-3 3"/></svg>
              随机抽认
            </button>
          </div>
        </template>
        <template v-else>
          <button @click="back">‹ {{ lesson === 'all' ? '返回全部' : '返回字卡' }}</button>
          <span v-if="mode !== 'finish'" class="count" role="status">
            {{ mode === 'quiz' ? '随机抽认' : '大字卡' }} · {{ position + 1 }} / {{ mode === 'quiz' ? round.length : cards.length }}
          </span>
          <button v-if="current && (mode === 'study' || revealed)" class="read" @click="readCurrent">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14"/></svg>
            {{ speaking ? '停止' : '朗读' }}
          </button>
        </template>
      </div>

      <template v-if="mode === 'grid'">
        <div v-if="lesson === 'custom'" class="choices" role="group" aria-label="选择要学习的课次">
          <label v-for="(group, i) in hanziLessons" :key="i">
            <input type="checkbox" v-model="selected" :value="i + 1">
            第 {{ i + 1 }} 课 · {{ group.title }}
          </label>
        </div>
        <p v-if="!cards.length" class="empty">请至少选择一课</p>
        <div v-else-if="lesson === 'all'" class="overview">
          <section v-for="row in rows" :key="row.label" class="lesson-row">
            <h2>{{ row.label }}</h2>
            <div class="line">
              <button v-for="card in row.cards" :key="card.char" :data-char="card.char"
                :aria-label="'放大字卡 ' + card.char" @click="study(card)">{{ card.char }}</button>
            </div>
          </section>
        </div>
        <template v-else>
          <div class="card-grid">
            <button v-for="card in pageCards" :key="card.char" class="tile" :data-char="card.char"
              :aria-label="'放大字卡 ' + card.char" @click="study(card)">
              <HanziFace :card="card" :pinyin="pinyin" :words="words" :guide="guide"/>
            </button>
          </div>
          <div v-if="cards.length > pageSize" class="controls">
            <button :disabled="pageStart === 0" @click="position = pageStart - pageSize">上一页</button>
            <span class="count">{{ pageStart + 1 }}–{{ pageStart + pageCards.length }} / {{ cards.length }}</span>
            <button :disabled="pageStart + pageSize >= cards.length" @click="position = pageStart + pageSize">下一页</button>
          </div>
        </template>
      </template>

      <template v-else-if="current">
        <div ref="focusArea" tabindex="-1" class="big-card" aria-live="polite">
          <HanziFace :card="current" :guide="guide" :quiz="mode === 'quiz'"
            :pinyin="mode === 'quiz' ? revealed : pinyin" :words="mode === 'quiz' ? revealed : words"/>
          <p v-if="error" class="notice" role="status">{{ error }}</p>
        </div>
        <div class="controls">
          <template v-if="mode === 'study'">
            <button :disabled="position === 0" @click="position--">上一张</button>
            <button class="primary" :disabled="position === cards.length - 1" @click="position++">下一张</button>
          </template>
          <button v-else-if="!revealed" class="primary" @click="revealed = true">看答案</button>
          <template v-else>
            <button @click="answer(true)">再练练</button>
            <button class="primary" @click="answer(false)">认识了</button>
          </template>
        </div>
      </template>

      <section v-else ref="focusArea" tabindex="-1" class="finish" aria-live="polite">
        <h2>{{ missed.length ? '再练这 ' + missed.length + ' 个字' : '这一轮全认出来了！' }}</h2>
        <p>本轮共 {{ round.length }} 个字，认识了 {{ round.length - missed.length }} 个</p>
        <div v-if="missed.length" class="missed">
          <span v-for="card in missed" :key="card.char">{{ card.char }}</span>
        </div>
        <button v-if="missed.length" class="primary" @click="startQuiz(missed)">再练一轮</button>
        <button v-else class="primary" @click="back">返回学习</button>
      </section>
    </div>
    <HanziPrint v-if="cards.length" :cards="cards" :pinyin="pinyin" :words="words" :guide="guide"/>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import HanziFace from '../components/hanzi/HanziFace.vue'
import HanziPrint from '../components/hanzi/HanziPrint.vue'
import { useHanziStudy } from '../composables/useHanziStudy'
import { useHanziSpeech } from '../composables/useHanziSpeech'
import { hanziLessons } from '../data/hanzi'
import { useGameFullscreen } from '../lib/useGameFullscreen'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const { fullscreen, fullscreenLabel, toggleFullscreen } = useGameFullscreen()
const { speak, stop, speaking, error } = useHanziSpeech()
const {
  lesson, selected, mixed, groups, cards, mode, position, pageStart, pageSize, pageCards,
  current, revealed, round, missed, review, returnToGrid, study, startQuiz, answer,
} = useHanziStudy(auth.user!.id)
const pinyin = ref(true)
const words = ref(true)
const guide = ref(false)
const readAloud = ref(true)
const settingsOpen = ref(false)
const focusArea = ref<HTMLElement>()
const rows = computed(() => mixed.value
  ? [{ label: '全部', cards: cards.value }]
  : hanziLessons.map((group, i) => ({ label: '第 ' + (i + 1) + ' 课', cards: group.cards })))

function readCurrent() {
  if (speaking.value) stop()
  else if (current.value) speak(current.value, mode.value === 'quiz' || words.value)
}

watch([current, revealed], () => {
  stop()
  if (readAloud.value && current.value && (mode.value === 'study' || revealed.value)) speak(current.value)
})

watch(mode, async () => {
  settingsOpen.value = false
  await nextTick()
  focusArea.value?.focus()
})

async function back() {
  const source = mode.value === 'study' ? current.value : undefined
  returnToGrid()
  await nextTick()
  if (source) document.querySelector<HTMLElement>('[data-char="' + source.char + '"]')?.focus()
}

async function printCards() {
  stop()
  if (fullscreen.value) await toggleFullscreen()
  await nextTick()
  window.print()
}

function onKey(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return
  if ((event.target as HTMLElement)?.closest('select, input, [role="dialog"], dialog')) return
  if (event.key === 'Escape' && !fullscreen.value && mode.value !== 'grid') void back()
  if (mode.value !== 'study') return
  if (event.key === 'ArrowLeft' && position.value > 0) position.value--
  if (event.key === 'ArrowRight' && position.value < cards.value.length - 1) position.value++
}

onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<style scoped>
.hanzi-page {
  --ink: #203c39; --leaf: #176c5b; --edge: #dfe6df;
  --kaishu: 'KaiTi', 'STKaiti', 'Kaiti SC', 'FangSong', 'Noto Serif SC', serif;
  min-height: 100dvh; padding: 28px var(--page-gutter) 40px; color: var(--ink);
  background: var(--color-bg);
}
.desk { max-width: 1240px; margin: 0 auto; container-type: inline-size; }
.heading, .tools, h1, .toolbar, .actions, .settings, .controls {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
}
.heading, .toolbar { justify-content: space-between; }
.heading { padding-bottom: 20px; border-bottom: 1px solid #e8e5da; }
h1 { font-size: clamp(23px, 3cqw, 32px); font-weight: 700; line-height: 1.3; }
h1 svg { color: #e65786; }
button, select, .tools a {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 44px;
  padding: 9px 16px; border: 1px solid var(--edge); border-radius: 12px; color: var(--ink);
  background: white; font-size: 16px; font-weight: 500; line-height: 1.4;
}
button svg { fill: none; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; stroke: currentColor; width: 18px; height: 18px; }
.tools button, .tools a { padding-inline: 12px; font-size: 15px; }
button:disabled { opacity: .45; cursor: default; }
.primary { color: white; background: var(--leaf); border-color: var(--leaf); }
.tools button[aria-expanded=true], .read { color: var(--leaf); border-color: #96c9b9; }
button:enabled:hover, .tools a:hover, select:hover { border-color: var(--leaf); box-shadow: 0 2px 6px #15574714; }
.primary:hover { background: #105b4e; }
:is(button, select, a, input):focus-visible { outline: 3px solid #348e7e; outline-offset: 2px; }
.settings, .choices { padding: 10px 18px; background: white; border-radius: 14px; border: 1px solid var(--edge); }
.settings { gap: 2px 24px; margin-top: 14px; }
.choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(176px, 1fr)); margin-bottom: 18px; }
label { display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 15px; min-height: 44px; }
input { width: 18px; height: 18px; accent-color: var(--leaf); cursor: pointer; }
.toolbar { margin: 20px 0; gap: 12px; }
select { max-width: 100%; min-width: 148px; padding-right: 10px; cursor: pointer; }
.count { color: #536c64; font-size: 15px; font-variant-numeric: tabular-nums; }
.toolbar .count { margin-right: auto; }
.overview { display: grid; gap: 8px; }
.lesson-row {
  display: grid; grid-template-columns: clamp(80px, 10cqw, 114px) minmax(0, 1fr); align-items: start;
  padding: 5px 8px 5px 0; background: white; border: 1px solid var(--edge); border-radius: 15px;
}
.lesson-row h2 {
  line-height: clamp(44px, 4.6cqw, 56px); font-size: clamp(14px, 1.55cqw, 17px);
  font-variant-numeric: tabular-nums; color: var(--leaf); text-align: center; border-right: 1px solid var(--edge);
}
.line { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); padding-left: 8px; gap: 2px; }
@container (min-width: 940px) {
  .line { grid-template-columns: repeat(18, minmax(0, 1fr)); }
}
.line button {
  padding: 0; min-width: 0; height: clamp(44px, 4.6cqw, 56px); border-color: transparent;
  border-radius: 10px; font: 500 clamp(28px, 3.25cqw, 40px)/1 var(--kaishu);
}
.line button:enabled:hover, .line button:focus-visible { background: #edf7f3; box-shadow: none; }
.card-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(8px, 1.6cqw, 20px); }
.tile {
  --char-size: clamp(72px, 12cqw, 155px); --word-size: clamp(15px, 2.4cqw, 28px);
  --sound-size: clamp(19px, 2.8cqw, 32px); --face-gap: clamp(6px, 1.1cqw, 14px);
  padding: 0; min-height: clamp(165px, 26cqw, 318px); border-radius: 18px; box-shadow: 0 2px 0 #dfe6df80;
}
.big-card, .finish {
  background: white; border: 1px solid var(--edge); border-radius: 20px; outline: none;
  display: grid; justify-items: center; align-content: center; padding: 20px; min-height: 330px;
}
.big-card {
  --char-size: clamp(150px, min(47cqw, 39dvh), 450px);
  --word-size: clamp(22px, min(6cqw, 5dvh), 52px);
  --sound-size: clamp(30px, min(7cqw, 5dvh), 58px);
  --face-gap: clamp(10px, 1.5dvh, 20px);
  position: relative; min-height: max(330px, calc(100dvh - 318px)); padding: 0;
  grid-template-columns: 1fr; grid-template-rows: 1fr;
}
.big-card :deep(.hanzi-face) { padding: 18px 0; }
.big-card :deep(.serial) { top: 14px; right: 18px; font-size: 16px; }
.controls { margin-top: 18px; justify-content: center; gap: clamp(10px, 2cqw, 24px); }
.controls button, .finish button { min-width: 120px; min-height: 48px; font-size: 18px; }
.finish { gap: 18px; text-align: center; }
.finish h2 { color: var(--leaf); }
.missed { font: 500 36px/1.4 var(--kaishu); display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; }
.notice, .empty { padding: 0 12px 12px; color: #865327; font-size: 14px; text-align: center; }
.game-fullscreen { padding: 14px clamp(12px, 3vw, 44px); }
.game-fullscreen .desk { max-width: 1600px; }
.game-fullscreen .big-card { --char-size: clamp(150px, min(48cqw, 44dvh), 640px); min-height: max(330px, calc(100dvh - 260px)); }
@media (max-width: 1023px) {
  .hanzi-page:not(.game-fullscreen) { padding: 16px 14px calc(100px + env(safe-area-inset-bottom)); }
  .hanzi-page:not(.game-fullscreen) .big-card { min-height: max(250px, calc(100dvh - 360px)); }
}
@container (max-width: 700px) {
  .heading { padding-bottom: 12px; }
  .tools, .actions { gap: 6px; }
  .tools a, .tools button, .toolbar button, select { padding-inline: 10px; font-size: 14px; gap: 5px; }
  select { min-width: 0; font-size: 16px; max-width: 100%; field-sizing: content; }
  .settings { gap: 0 14px; padding: 4px 12px; }
  .toolbar { margin: 14px 0; gap: 8px; }
  .lesson-row { grid-template-columns: 56px minmax(0, 1fr); padding: 4px 5px 4px 0; }
  .lesson-row h2 { font-size: 12px; }
  .line { padding-left: 2px; gap: 0; }
  .count { font-size: 14px; }
  .card-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tile { --char-size: clamp(62px, 18cqw, 106px); --word-size: clamp(13px, 3.7cqw, 21px); min-height: clamp(152px, 40cqw, 222px); }
}
@container (max-width: 510px) {
  .tools { width: 100%; }
  .tools button, .tools a { flex: auto; padding-inline: 6px; }
  .tools button svg { display: none; }
  .toolbar:has(select) .count { order: 3; flex-basis: 100%; }
  .toolbar:has(.actions button + button) .count { order: 0; flex-basis: auto; }
  .actions:has(button + button) { width: 100%; }
  .actions:has(button + button) button { flex: 1; }
  .toolbar select { max-width: calc(100% - 117px); padding: 8px 4px; }
  .choices { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 6px 10px; gap: 0 6px; }
  .choices label { font-size: 13px; }
  .choices input { flex: none; }
  .controls button { min-width: 98px; padding-inline: 10px; font-size: 16px; }
  .big-card :deep(.serial) { font-size: 13px; right: 10px; top: 9px; }
}
@container (max-width: 350px) {
  .toolbar .count { font-size: 13px; }
  .toolbar button { padding-inline: 7px; }
  .choices label { font-size: 12px; gap: 4px; }
}
</style>
