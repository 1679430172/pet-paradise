import { threePartExamples, twoPartExamples, wholeExamples, type PinyinExample } from '../data/pinyin'
import { pinyinDetails, unmarkedPinyin } from './pinyinDetails'

type Part = 'initials' | 'medials' | 'finals' | 'whole'
export type PracticeGroup = { key: Part; label: string; sounds: string[] }

// 按发音卡的教学顺序列出本题库实际用到的部件。
function soundsAt(examples: PinyinExample[], index: number) {
  const sounds = new Set(examples.map(item => unmarkedPinyin(item.parts[index]!)))
  return Object.keys(pinyinDetails).filter(sound => sounds.has(sound))
}

const initials: PracticeGroup = { key: 'initials', label: '声母', sounds: soundsAt(twoPartExamples, 0) }
const finals: PracticeGroup = { key: 'finals', label: '韵母', sounds: soundsAt(twoPartExamples, 1) }
const threePartGroups: PracticeGroup[] = [
  { ...initials, sounds: soundsAt(threePartExamples, 0) },
  { key: 'medials', label: '介母', sounds: soundsAt(threePartExamples, 1) },
  { ...finals, sounds: soundsAt(threePartExamples, 2) },
]
const whole: PracticeGroup = {
  key: 'whole', label: '整体认读音节',
  sounds: [...new Set(wholeExamples.map(item => unmarkedPinyin(item.pinyin)))],
}

export const practiceModes = {
  letters: { label: '字母', groups: [initials, finals] },
  two: { label: '两拼', groups: [initials, finals] },
  three: { label: '三拼', groups: threePartGroups },
  whole: { label: '整体认读', groups: [whole] },
}
export type PracticeMode = keyof typeof practiceModes
export type PracticeRange = { mode: PracticeMode } & Record<Part, string[]>

export function emptyRange(mode: PracticeMode): PracticeRange {
  return { mode, initials: [], medials: [], finals: [], whole: [] }
}

export function practiceCards(range: PracticeRange): (string | PinyinExample)[] {
  const { mode, initials, medials, finals, whole } = range
  if (mode === 'letters') return [...initials, ...finals]
  if (mode === 'whole') return wholeExamples.filter(item => whole.includes(unmarkedPinyin(item.pinyin)))

  // 匹配拆开后的部件，保留 ü 与 u 的区别，例如 q + ǚ → qǔ。
  const examples = mode === 'two' ? twoPartExamples : threePartExamples
  return examples.filter(({ parts }) =>
    initials.includes(parts[0]!) &&
    (mode === 'two' || medials.includes(parts[1]!)) &&
    finals.includes(unmarkedPinyin(parts[parts.length - 1]!)),
  )
}

export function rangeSummary(range: PracticeRange) {
  return practiceModes[range.mode].groups.flatMap(({ key, sounds, label }) => {
    const chosen = range[key]
    if (!chosen.length) return []
    return chosen.length === sounds.length ? '全部' + label : chosen.join('、')
  }).join(range.mode === 'letters' ? '、' : ' + ')
}

export function readPracticeRange(storageKey: string): PracticeRange | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (!saved || typeof saved.mode !== 'string' || !Object.hasOwn(practiceModes, saved.mode)) return
    const range = emptyRange(saved.mode)
    for (const { key, sounds } of practiceModes[range.mode].groups) {
      if (Array.isArray(saved[key])) range[key] = sounds.filter(sound => saved[key].includes(sound))
    }
    if (practiceCards(range).length) return range
  } catch {
    // 浏览器禁用存储或保存的范围损坏时，重新选择即可。
  }
}
