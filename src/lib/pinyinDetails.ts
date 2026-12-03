type SoundDetail = {
  pronunciation: string
  strokes?: string[]
}

export const pinyinDetails: Partial<Record<string, SoundDetail>> = {
  a: {
    pronunciation: '嘴巴自然张大，舌头放平，轻轻发出“啊”的音。',
    strokes: ['先从中格右上往左绕，画一个左半圆。', '再从中格右上向下写，到第三线时轻轻向右弯。两笔都在中格。'],
  },
  o: {
    pronunciation: '嘴唇拢圆，舌头略向后缩，保持口形。',
    strokes: ['从中格右上起笔，向左绕一圈，回到起笔处。'],
  },
  e: {
    pronunciation: '嘴唇自然展开，舌头略向后缩，嘴巴半开。',
    strokes: ['从中格中央向右写短横，再向左绕半圈，一笔写成。'],
  },
  i: {
    pronunciation: '嘴角向两边展开，上下牙齿靠近，舌面前部抬高。',
    strokes: ['先在中格写一短竖。', '再在短竖正上方的上格写一点。标声调时去掉这个点。'],
  },
  u: {
    pronunciation: '嘴唇拢圆并向前伸，留一个小圆孔，舌头向后缩。',
    strokes: ['先在中格写竖右弯。', '再在右边写一短竖，两笔都在中格。'],
  },
  ü: {
    pronunciation: '先摆出发 i 的舌位，再把嘴唇拢圆，舌头保持原位。',
    strokes: ['先在中格写 u。', '再在上格从左到右写两点。标声调时保留两点。'],
  },
  b: { pronunciation: '双唇先闭紧，再突然打开，送出的气流较弱。' },
  p: { pronunciation: '双唇先闭紧，再突然打开，送出一股明显的气流。' },
  m: { pronunciation: '双唇闭合，让声音从鼻子里出来。' },
  f: { pronunciation: '上齿轻碰下唇，让气流从缝隙里擦出。' },
  d: { pronunciation: '舌尖抵住上齿龈，再迅速放开，送出的气流较弱。' },
  t: { pronunciation: '舌尖抵住上齿龈，再迅速放开，送出一股明显的气流。' },
  n: { pronunciation: '舌尖抵住上齿龈，让声音从鼻子里出来。' },
  l: { pronunciation: '舌尖抵住上齿龈，让声音从舌头两边出来。' },
  g: { pronunciation: '舌根抬起抵住软腭，再突然放开，送出的气流较弱。' },
  k: { pronunciation: '舌根抬起抵住软腭，再突然放开，送出一股明显的气流。' },
  h: { pronunciation: '舌根靠近软腭，让气流从缝隙里擦出。' },
  j: { pronunciation: '舌面前部贴近硬腭，放开一道窄缝，送出的气流较弱。' },
  q: { pronunciation: '舌面前部贴近硬腭，放开一道窄缝，送出的气流较强。' },
  x: { pronunciation: '舌面前部靠近硬腭，让气流从中间的窄缝里擦出。' },
  zh: { pronunciation: '舌尖翘起，抵住硬腭前部，再稍稍放开，送出的气流较弱。' },
  ch: { pronunciation: '舌尖翘起，抵住硬腭前部，再稍稍放开，送出的气流较强。' },
  sh: { pronunciation: '舌尖翘起靠近硬腭前部，让气流从窄缝擦出。' },
  r: { pronunciation: '舌尖翘起靠近硬腭前部，让气流通过，同时让声带振动。' },
  z: { pronunciation: '舌尖抵住上齿背，再稍稍放开，送出的气流较弱。' },
  c: { pronunciation: '舌尖抵住上齿背，再稍稍放开，送出的气流较强。' },
  s: { pronunciation: '舌尖靠近上齿背，让气流从窄缝擦出。' },
  y: { pronunciation: '在 yi、ya、ye 等音节开头，舌位从接近 i 的位置开始。' },
  w: { pronunciation: '在 wu、wa、wo 等音节开头，先把嘴唇拢圆。' },
  ai: { pronunciation: '先张嘴发 a，连着滑向 i，嘴巴逐渐合拢。' },
  ei: { pronunciation: '从较扁的口形起音，连着滑向 i，嘴角稍向两边展开。' },
  ao: { pronunciation: '先张嘴起音，再把嘴唇逐渐拢圆，连成一个音。' },
  ou: { pronunciation: '先用圆唇起音，再滑向 u，嘴唇收得更圆。' },
  an: { pronunciation: '先发元音，再用舌尖抵住上齿龈，收成前鼻音。' },
  en: { pronunciation: '用较小的口形起音，再用舌尖抵住上齿龈，收成前鼻音。' },
  ang: { pronunciation: '张嘴起音，再抬起舌根，收成后鼻音。' },
  eng: { pronunciation: '用较小的口形起音，再抬起舌根，收成后鼻音。' },
  ong: { pronunciation: '嘴唇拢圆起音，再抬起舌根，收成后鼻音。' },
}

export function unmarkedPinyin(pinyin: string) {
  return pinyin.normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC')
}

export function pinyinTones(pinyin: string) {
  const plain = unmarkedPinyin(pinyin)
  const vowel = plain.match(/a/) ?? plain.match(/[oe]/) ?? plain.match(/[iuü](?!.*[iuü])/)
  if (vowel?.index === undefined) return []

  const index = vowel.index
  return ['\u0304', '\u0301', '\u030c', '\u0300'].map(mark =>
    (plain.slice(0, index + 1) + mark + plain.slice(index + 1)).normalize('NFC'),
  )
}
