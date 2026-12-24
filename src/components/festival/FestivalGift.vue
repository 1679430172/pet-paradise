<template>
  <div v-if="first" class="festival-gift" :class="placement">
    <button type="button" class="festival-open" @click="choose">
      <GiftBox v-if="placement !== 'classroom'" :class="{ waiting: hasUnopened }" />
      <template v-if="placement === 'pet'">{{ multiple ? gifts.length + ' 份礼物' : hasUnopened ? '拆礼物' : '再看祝福' }}</template>
      <template v-else-if="placement === 'classroom'">
        {{ multiple ? '🎁 全班节日祝福' : first.page.icon + ' ' + first.page.classAction }}
      </template>
      <template v-else>
        <span><small>节日祝福</small>{{ multiple ? '有 ' + gifts.length + ' 份礼物等你打开' : first.title }}</span>
        <span aria-hidden="true">›</span>
      </template>
    </button>
    <FestivalInvite
      v-if="invite || picking" :key="invite?.id || 'list'" :invite="invite" :gifts="gifts" :pet="pet"
      @open="open" @later="dismiss" @shown="record($event, 'remind')"
    />
    <FestivalViewer
      v-if="viewing" :key="viewing.id" :festival-key="viewing.festival_key"
      :recipient="recipient" :wish="viewing.content" @ready="record(viewing, 'open')" @close="viewId = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useAuthStore } from '../../stores/auth'
import type { Pet } from '../../stores/pet'
import { useFestivalGifts, type FestivalGift } from '../../composables/useFestivalGifts'
import FestivalInvite from './FestivalInvite.vue'
import FestivalViewer from './FestivalViewer.vue'
import GiftBox from './GiftBox.vue'

const props = defineProps<{ placement: 'pet' | 'dashboard' | 'classroom'; pet?: Pet }>()
const auth = useAuthStore()
const { gifts, foreground, record } = useFestivalGifts()
const first = computed(() => gifts.value[0])
const multiple = computed(() => gifts.value.length > 1)
const hasUnopened = computed(() => gifts.value.some(item => !item.is_read))
const picking = ref(false)
const inviteId = ref<string | null>(null)
const viewId = ref<string | null>(null)
const invite = computed(() => gifts.value.find(item => item.id === inviteId.value))
const viewing = computed(() => gifts.value.find(item => item.id === viewId.value))
const recipient = computed(() => {
  if (auth.isTeacher) return auth.user?.class_name ? `致${auth.user.class_name}的同学们` : '致亲爱的同学们'
  return `致${auth.user?.username || '亲爱的你'}${props.pet ? '和' + props.pet.name : ''}`
})

watchEffect(() => {
  if (!viewing.value) viewId.value = null
  if (!invite.value) inviteId.value = null
  if (!first.value) picking.value = false
  if (!foreground.value || props.placement === 'classroom' || auth.announcementQueueDoneFor !== auth.user?.id) return
  if (picking.value || viewing.value || invite.value) return
  const pending = gifts.value.find(item => item.display_mode === 'invite' && !item.is_read && !item.is_reminded)
  if (pending) inviteId.value = pending.id
})

function dismiss() {
  picking.value = false
  inviteId.value = null
}
function open(gift: FestivalGift) {
  dismiss()
  viewId.value = gift.id
}
function choose() {
  if (multiple.value) picking.value = true
  else if (first.value) open(first.value)
}
</script>

<style scoped>
.festival-open { display: flex; align-items: center; gap: 9px; min-height: 42px; color: #ffe2a4; background: linear-gradient(115deg, #24534e, #0f2436); border: 1px solid #f4d18488; border-radius: 14px; padding: 9px 16px; font-size: .91rem; font-weight: 700; text-align: left; box-shadow: 0 5px 12px #102c4017; }
.festival-open:hover { filter: brightness(1.12); }
.festival-open svg { width: 40px; flex: none; }
.pet { position: absolute; top: 15px; left: 14px; z-index: 5; }
.pet .festival-open { gap: 5px; font-size: .77rem; padding: 4px 12px 4px 7px; border-radius: 22px; box-shadow: 0 4px 10px #29413c30; }
.pet svg { width: 29px; }
.dashboard { margin-bottom: 20px; }
.dashboard .festival-open { width: 100%; gap: 14px; padding: 14px 18px; overflow-wrap: anywhere; font-size: 1rem; }
.dashboard small { display: block; font-size: .74rem; color: #e4efea; font-weight: 500; letter-spacing: .12em; }
.dashboard span:last-child { margin-left: auto; font-size: 1.5rem; }
@media (prefers-reduced-motion: no-preference) {
  .waiting { transform-origin: 50% 85%; animation: gift-nudge 3.8s ease-in-out infinite; }
  @keyframes gift-nudge { 0%, 22%, 100% { transform: rotate(0); } 6%, 16% { transform: rotate(-11deg); } 11% { transform: rotate(10deg); } }
}
</style>
