import { twoPartExamples, threePartExamples, wholeExamples, type PinyinExample } from '../data/pinyin'

type SoundGroup = { title?: string; sounds: string[] }
type Lesson =
  | { title: string; category: string; soundGroups: SoundGroup[] }
  | { title: string; category: string; examples: PinyinExample[] }
  | { title: string; category: string; custom: true }

export const pinyinLessons: Lesson[] = [
  {
    title: '单韵母', category: '韵母',
    soundGroups: [{ sounds: ['a', 'o', 'e', 'i', 'u', 'ü'] }],
  },
  {
    title: '双唇音和唇齿音', category: '声母',
    soundGroups: [
      { title: '双唇音', sounds: ['b', 'p', 'm'] },
      { title: '唇齿音', sounds: ['f'] },
    ],
  },
  {
    title: '舌尖中音、舌根音和舌面音', category: '声母',
    soundGroups: [
      { title: '舌尖中音', sounds: ['d', 't', 'n', 'l'] },
      { title: '舌根音', sounds: ['g', 'k', 'h'] },
      { title: '舌面音', sounds: ['j', 'q', 'x'] },
    ],
  },
  {
    title: '翘舌音和平舌音', category: '声母',
    soundGroups: [
      { title: '翘舌音', sounds: ['zh', 'ch', 'sh', 'r'] },
      { title: '平舌音', sounds: ['z', 'c', 's'] },
    ],
  },
  {
    title: 'y、w', category: '隔音字母',
    soundGroups: [{ sounds: ['y', 'w'] }],
  },
  {
    title: '复韵母和鼻韵母', category: '韵母选读',
    soundGroups: [
      { title: '复韵母', sounds: ['ai', 'ei', 'ao', 'ou'] },
      { title: '鼻韵母', sounds: ['an', 'en', 'ang', 'eng'] },
    ],
  },
  {
    title: '声母 + 韵母', category: '两拼', examples: twoPartExamples,
  },
  {
    title: '声母 + 介母 + 韵母', category: '三拼', examples: threePartExamples,
  },
  {
    title: '整体认读音节', category: '整体认读', examples: wholeExamples,
  },
  {
    title: '自选拼读', category: '自定义练习', custom: true,
  },
]

// 每课独立抽取，切换课程保留本轮剩余的音节。下一轮的首题避开上一轮的末题。
export function createPinyinDraw<T>(examples: T[]) {
  let remaining: T[] = []
  let previous: T | undefined
  return () => {
    if (!examples.length) return
    if (!remaining.length) remaining = examples.slice()
    let index = Math.floor(Math.random() * remaining.length)
    if (remaining[index] === previous && remaining.length > 1) {
      index = (index + 1 + Math.floor(Math.random() * (remaining.length - 1))) % remaining.length
    }
    previous = remaining.splice(index, 1)[0]
    return previous
  }
}
