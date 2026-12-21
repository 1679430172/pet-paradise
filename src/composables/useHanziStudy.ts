import { computed, ref, shallowRef, watch } from 'vue'
import { allHanzi, hanziLessons, type HanziCard } from '../data/hanzi'

function shuffle(cards: HanziCard[]) {
  const result = cards.slice()
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

export function useHanziStudy(userId: string) {
  const lesson = ref<number | 'all' | 'custom'>('all')
  const selected = ref([1, 2])
  const mixed = ref(false)
  const groups = computed(() => hanziLessons.filter((_, i) =>
    lesson.value === 'all' || (lesson.value === 'custom' ? selected.value.includes(i + 1) : lesson.value === i + 1),
  ))
  const cards = computed(() => {
    const deck = groups.value.flatMap(group => group.cards)
    return mixed.value ? shuffle(deck) : deck
  })
  const mode = ref<'grid' | 'study' | 'quiz' | 'finish'>('grid')
  const position = ref(0)
  const pageSize = 6
  const pageStart = computed(() => Math.floor(position.value / pageSize) * pageSize)
  const pageCards = computed(() => cards.value.slice(pageStart.value, pageStart.value + pageSize))

  // A quiz keeps a fixed deck even as answers change the review list.
  const round = shallowRef<HanziCard[]>([])
  const missed = ref<HanziCard[]>([])
  const revealed = ref(false)
  const current = computed(() => mode.value === 'quiz'
    ? round.value[position.value]
    : mode.value === 'study' ? cards.value[position.value] : undefined)
  const storageKey = 'hanzi-review:' + userId
  const pending = ref(new Set<string>())
  try {
    pending.value = new Set(localStorage.getItem(storageKey) || '')
  } catch { /* Private browsing still supports review during this visit. */ }
  const review = computed(() => allHanzi.filter(card => pending.value.has(card.char)))

  function returnToGrid() {
    if (mode.value !== 'study') position.value = 0
    mode.value = 'grid'
    revealed.value = false
    round.value = []
    missed.value = []
  }
  watch(cards, () => {
    position.value = 0
    returnToGrid()
  })

  function study(card: HanziCard) {
    position.value = cards.value.indexOf(card)
    mode.value = 'study'
  }

  function startQuiz(deck: HanziCard[]) {
    if (!deck.length) return
    round.value = shuffle(deck)
    position.value = 0
    missed.value = []
    revealed.value = false
    mode.value = 'quiz'
  }

  function answer(again: boolean) {
    const card = current.value
    if (!card || mode.value !== 'quiz' || !revealed.value) return
    if (again) {
      missed.value.push(card)
      pending.value.add(card.char)
    } else {
      pending.value.delete(card.char)
    }
    try {
      localStorage.setItem(storageKey, review.value.map(item => item.char).join(''))
    } catch { /* Keep the in-memory list when storage is unavailable. */ }
    revealed.value = false
    position.value++
    if (position.value === round.value.length) mode.value = 'finish'
  }

  return {
    lesson, selected, mixed, groups, cards, mode, position, pageStart, pageSize, pageCards,
    current, revealed, round, missed, review, returnToGrid, study, startQuiz, answer,
  }
}
