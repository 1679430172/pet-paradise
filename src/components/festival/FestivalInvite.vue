<template>
  <Teleport to="body">
    <dialog ref="dialog" class="festival-invite" aria-labelledby="festival-title" @cancel.prevent="emit('later')" @click.self="emit('later')">
      <div class="letter">
        <div class="portrait" aria-hidden="true">
          <PetAvatar v-if="pet" :species="pet.species" :level="pet.level" :size="116" :border="false" />
          <GiftBox :class="{ small: pet }" />
        </div>
        <p class="from">{{ pet ? pet.name + ' 给你留了一份礼物' : '来自宠物乐园的祝福' }}</p>
        <h2 id="festival-title">{{ invite ? invite.title : '节日礼物' }}</h2>
        <template v-if="invite">
          <p class="tip">{{ pet ? '主人，快来看看我准备的惊喜吧！' : '打开这份祝福，和班里的同学一起分享吧！' }}</p>
          <button type="button" class="unbox" @click="emit('open', invite)">拆开礼物</button>
        </template>
        <template v-else>
          <button v-for="gift in gifts" :key="gift.id" type="button" class="choice" @click="emit('open', gift)">
            <span aria-hidden="true">{{ gift.page.icon }}</span>
            <span>{{ gift.title }}<small>{{ gift.page.name }} · {{ gift.is_read ? '再看一次' : '打开祝福' }}</small></span>
            <span aria-hidden="true">›</span>
          </button>
        </template>
        <button type="button" class="later" @click="emit('later')">{{ invite ? '晚点再看' : '返回' }}</button>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { FestivalGift } from '../../composables/useFestivalGifts'
import type { Pet } from '../../stores/pet'
import PetAvatar from '../pet/PetAvatar.vue'
import GiftBox from './GiftBox.vue'

const props = defineProps<{ invite?: FestivalGift; gifts: FestivalGift[]; pet?: Pet }>()
const emit = defineEmits<{ open: [gift: FestivalGift]; later: []; shown: [gift: FestivalGift] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => {
  dialog.value?.showModal()
  if (props.invite) emit('shown', props.invite)
})
onBeforeUnmount(() => dialog.value?.close())
</script>

<style scoped>
:global(html:has(dialog.festival-invite[open])) { overflow: hidden; }
dialog { width: min(388px, calc(100% - 32px)); max-width: none; max-height: 90dvh; margin: auto; padding: 0; color: #fff6dc; background: #102732; border: 1px solid #ffe8ab68; border-radius: 25px; box-shadow: 0 24px 90px #0618295e; }
dialog::backdrop { background: #15152c75; backdrop-filter: blur(5px); }
.letter { padding: 30px clamp(18px, 5vw, 34px) 14px; background: radial-gradient(ellipse at 50% 18%, #325b58, transparent 64%), linear-gradient(155deg, #183848, #081522); text-align: center; overflow-wrap: anywhere; }
.portrait { position: relative; width: 126px; height: 116px; display: grid; place-items: center; margin: auto auto 18px; }
.portrait::before, .portrait::after { content: '✦'; position: absolute; color: #ffdea2; font-size: 26px; left: -25px; top: 38%; text-shadow: 12px -42px 0 #ffda8c8c, -12px 35px 3px #ffda8c68; }
.portrait::after { left: auto; right: -21px; top: 24%; font-size: 18px; }
.portrait svg { width: 88px; filter: drop-shadow(0 6px 12px #11192e55); transform: rotate(-7deg); }
.portrait .small { width: 56px; position: absolute; right: -5px; bottom: -2px; transform: rotate(9deg); }
.from { font-size: .8rem; color: #ffd996; letter-spacing: .09em; }
h2 { font-size: 1.5rem; line-height: 1.35; margin: 8px 0 14px; text-wrap: balance; }
.tip { color: #d0e3de; font-size: .9rem; margin-bottom: 24px; }
button { display: block; width: 100%; min-height: 46px; font-size: .95rem; color: inherit; border-radius: 14px; }
.unbox { background: linear-gradient(100deg,#ffe8ab,#edb76e); color: #503219; font-weight: 800; }
.later { background: none; color: #cbd9d8; font-size: .85rem; margin-top: 4px; }
.choice { display: grid; grid-template-columns: auto 1fr auto; gap: 12px; align-items: center; padding: 11px 14px; background: #ffffff13; text-align: left; margin-bottom: 8px; }
.choice small { display: block; color: #ffd996; }
.choice span:first-child { font-size: 1.6rem; }
button:hover { filter: brightness(1.12); }
</style>
