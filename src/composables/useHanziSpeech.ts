import { onBeforeUnmount, ref } from 'vue'
import type { HanziCard } from '../data/hanzi'

// 单念多音字时缺少上下文，用同音字固定本课的读音。组词保留原文。
const readings: Record<string, string> = {
  '长 cháng': '常',
  '分 fēn': '芬',
  '吐 tǔ': '土',
  '看 kàn': '瞰',
  '中 zhōng': '钟',
}

function mandarinVoice(voices: SpeechSynthesisVoice[]) {
  const mandarin = voices.filter(voice =>
    /^(zh|cmn)([-_]hans)?([-_](cn|sg))?$/i.test(voice.lang),
  )
  return mandarin.find(voice => voice.localService) ?? mandarin[0]
}

export function useHanziSpeech() {
  const speaking = ref(false)
  const error = ref('')
  let active: SpeechSynthesisUtterance | undefined
  let timeout: number | undefined

  function finish(utterance: SpeechSynthesisUtterance, message = '') {
    // 快速翻卡时，上一张的取消事件可能晚于下一张开始朗读。
    if (active !== utterance) return
    window.clearTimeout(timeout)
    active = undefined
    speaking.value = false
    error.value = message
  }

  function stop() {
    error.value = ''
    if (!active) return
    finish(active)
    window.speechSynthesis.cancel()
  }

  function speak(card: HanziCard, includeWords = false) {
    stop()
    if (typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      error.value = '当前浏览器不支持朗读，请换用支持语音合成的浏览器。'
      return
    }

    const synth = window.speechSynthesis
    const sound = readings[card.char + ' ' + card.pinyin] ?? card.char
    const text = includeWords ? [sound, ...card.words].join('。') : sound
    try {
      const utterance = new window.SpeechSynthesisUtterance(text)
      // 部分设备首次点读尚未返回语音列表，可直接按语言交给系统选择。
      const voice = mandarinVoice(synth.getVoices?.() ?? [])
      if (voice) utterance.voice = voice
      utterance.lang = voice?.lang.replaceAll('_', '-') ?? 'zh-CN'
      utterance.rate = 0.85
      utterance.onend = () => finish(utterance)
      utterance.onerror = event => {
        const unavailable = event.error === 'language-unavailable' || event.error === 'voice-unavailable'
        finish(utterance, unavailable ? '请在设备上安装普通话语音包后重试。' : '暂时无法朗读，请重试。')
      }
      active = utterance
      speaking.value = true
      timeout = window.setTimeout(() => {
        if (active !== utterance) return
        stop()
        error.value = '朗读超时，请检查设备的普通话语音设置。'
      }, 15000)
      synth.speak(utterance)
    } catch {
      if (active) finish(active)
      error.value = '无法朗读，请检查设备的普通话语音设置。'
    }
  }

  onBeforeUnmount(stop)
  return { speak, stop, speaking, error }
}
