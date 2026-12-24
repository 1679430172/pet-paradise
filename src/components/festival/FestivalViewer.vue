<template>
  <Teleport to="body">
    <dialog ref="dialog" class="festival-viewer" :aria-label="festival?.name || '节日祝福'" @cancel.prevent="emit('close')">
      <header>
        <button type="button" autofocus @click="emit('close')"><span aria-hidden="true">‹</span> 返回</button>
        <strong>{{ festival?.icon }} {{ festival?.name }}</strong>
      </header>
      <div class="stage">
        <iframe
          v-if="url && !failed" ref="frame" :src="url" :title="festival?.name"
          sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'"
          referrerpolicy="no-referrer" @load="onLoad" @error="failed = true"
        />
        <div v-if="!url || failed" class="placeholder" role="status">
          <h2>祝福页暂时无法打开</h2>
          <p>{{ wish }}</p>
          <button v-if="url" type="button" @click="retry">重新加载</button>
        </div>
        <div v-else-if="!ready" class="placeholder" role="status">正在打开祝福…</div>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { getFestival, festivalUrl } from '../../data/festivals'

const props = defineProps<{ festivalKey: string; recipient: string; wish: string }>()
const emit = defineEmits<{ close: []; ready: [] }>()
const dialog = ref<HTMLDialogElement>()
const frame = ref<HTMLIFrameElement>()
const festival = computed(() => getFestival(props.festivalKey))
const url = computed(() => festivalUrl(props.festivalKey, props.recipient, props.wish))
const ready = ref(false)
const failed = ref(false)
let timeout: ReturnType<typeof setTimeout>

function loaded() {
  if (ready.value || failed.value) return
  clearTimeout(timeout)
  ready.value = true
  emit('ready')
}
function onLoad() {
  if (!festival.value?.waitForReady) loaded()
}
function onMessage(event: MessageEvent) {
  // The sandbox has an opaque origin. Only the active child may signal this viewer.
  if (!frame.value || event.source !== frame.value.contentWindow) return
  if (event.data?.type === 'pet-festival-ready') loaded()
  if (event.data?.type === 'pet-festival-close') emit('close')
}
function retry() {
  clearTimeout(timeout)
  failed.value = false
  ready.value = false
  timeout = setTimeout(() => { failed.value = true }, 20000)
}
onMounted(() => {
  window.addEventListener('message', onMessage)
  dialog.value?.showModal()
  retry()
})
onBeforeUnmount(() => {
  clearTimeout(timeout)
  window.removeEventListener('message', onMessage)
  dialog.value?.close()
})
</script>

<style scoped>
:global(html:has(dialog.festival-viewer[open])) { overflow: hidden; }
.festival-viewer { position: fixed; inset: 0; width: 100%; height: 100%; height: 100dvh; max-width: none; max-height: none; padding: 0; margin: 0; border: none; color: #f9e8c9; background: #07111b; }
.festival-viewer[open] { display: flex; flex-direction: column; }
.festival-viewer::backdrop { background: #07111b; }
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: calc(5px + env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 5px max(12px, env(safe-area-inset-left)); border-bottom: 1px solid #ffe6b01c; }
header strong { font-size: .86rem; font-weight: 500; letter-spacing: .06em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button { display: inline-flex; gap: 7px; align-items: center; flex-shrink: 0; min-height: 40px; padding: 0 15px; border-radius: 24px; background: #f4d0a012; color: inherit; font: inherit; font-size: 14px; }
button:hover { background: #f4d0a024; }
button span { font: 26px/1 Georgia, serif; margin-top: -3px; }
.stage { flex: 1; min-height: 0; position: relative; }
iframe, .placeholder { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.placeholder { display: flex; flex-direction: column; justify-content: safe center; align-items: center; gap: 18px; padding: 22px; background: radial-gradient(ellipse at 50% 80%, #122d3f, #07111b); text-align: center; overflow: auto; }
.placeholder p { max-width: 34em; white-space: pre-wrap; overflow-wrap: anywhere; }
.placeholder h2 { font-size: 1.15rem; }
</style>
