// Run against a local Vite server with the same browser settings as test-hanzi-access.mjs.
import assert from 'node:assert/strict'
import { createHanziPage, launchBrowser } from './test-hanzi-access.mjs'

// Each worksheet row lists only the tones it teaches. 0 denotes a neutral tone.
const lessons = [
  {
    number: 7, size: 304, parts: 2,
    rows: `
      ba12340 bo12340 bi1234 bu1234 pa124 po12340 pi1234 pu1234
      ma12340 mo1234 me0 mi1234 mu234 fa1234 fo2 fu1234
      da1234 de124 di1234 du1234 ta134 te4 ti1234 tu1234
      na1234 ne24 ni1234 nu234 nü34 la1234 le14 li1234 lu1234
      ga1234 ge1234 gu134 ka13 ke1234 ku134 ha1234 he124 hu1234
      ji1234 ju1234 qi1234 qu1234 xi1234 xu1234
      za123 ze24 zu123 ca13 ce4 cu124 sa134 se4 su124
      zha1234 zhe1234 zhu1234 cha1234 che134 chu1234 sha1234 she1234 shu1234
      re34 ru234 ya1234 yo1 wa1234 wo134`,
    examples: { bā: '八岁', qǔ: '领取', nǚ: '女孩', me: '怎么' },
  },
  {
    number: 8, size: 136, parts: 3,
    rows: `
      duo1234 tuo1234 nuo24 gua134 guo1234 kua134 kuo4 hua124 huo1234
      jia1234 qia1234 xia124 zuo1234 cuo1234 suo13
      zhua13 zhuo12 chua1 chuo14 shua134 shuo14 rua2 ruo24`,
    examples: { guā: '西瓜', shuò: '闪烁' },
  },
  {
    number: 9, size: 40, parts: 0,
    rows: 'zi134 ci1234 si134 zhi1234 chi1234 shi12340 ri4 ye1234 yi1234 yu1234 wu1234',
    examples: { zhī: '支持', shi: '扎实' },
  },
]

async function checkRound(page, lesson) {
  // Keep the clicks in the page, yielding to Vue's update microtask after each draw.
  const cards = await page.evaluate(async size => {
    const glyph = tile => tile.textContent.trim().replaceAll('ɑ', 'a').normalize('NFC')
    const cards = []
    for (let i = 0; i <= size; i++) {
      if (i) {
        document.querySelector('.shuffle-button').click()
        await Promise.resolve()
      }
      cards.push({
        pinyin: glyph(document.querySelector('.blend-result .pinyin-tile')),
        parts: Array.from(document.querySelectorAll('.blend-parts .pinyin-tile'), glyph),
        tone: document.querySelector('.blend-result small').textContent.trim(),
        char: document.querySelector('.blend-example strong').textContent.trim(),
        word: document.querySelector('.blend-example span').textContent.trim(),
      })
    }
    return cards
  }, lesson.size)
  const next = cards.pop()
  const seen = new Map()
  for (const { pinyin, parts, tone, char, word } of cards) {
    assert.ok(!seen.has(pinyin), `Lesson ${lesson.number} repeated ${pinyin}`)
    seen.set(pinyin, word)
    assert.ok(char.length === 1 && word.includes(char), `${pinyin} ${char} ${word}`)
    const mark = pinyin.normalize('NFD').match(/[\u0304\u0301\u030c\u0300]/)?.[0]
    const label = { '\u0304': '一声', '\u0301': '二声', '\u030c': '三声', '\u0300': '四声' }[mark] ?? '轻声'
    assert.ok(tone.endsWith(label), pinyin)
    assert.equal(parts.length, lesson.parts, pinyin)
    // j, q and x retain the dots on ü only in the separate final.
    if (parts.length) {
      assert.equal(parts.join(''), pinyin.normalize('NFD').replace(/^([jqx])u/, '$1ü').normalize('NFC'), pinyin)
    }
  }
  assert.notEqual(next.pinyin, cards.at(-1).pinyin)
  assert.ok(seen.has(next.pinyin), `Unexpected round size for lesson ${lesson.number}`)
  for (const row of lesson.rows.trim().split(/\s+/)) {
    const [, base, tones] = /^([a-zü]+)([0-4]+)$/.exec(row)
    for (const tone of tones) {
      const pinyin = (base + ['', '\u0304', '\u0301', '\u030c', '\u0300'][tone]).normalize('NFC')
      assert.ok(seen.get(pinyin), `Missing syllable or example for ${pinyin}`)
    }
  }
  for (const [pinyin, word] of Object.entries(lesson.examples)) {
    assert.ok(seen.get(pinyin).includes(word), `Expected ${word} for ${pinyin}`)
  }
}

async function checkCustomPractice(page, teacher) {
  const picker = page.locator('.practice-picker')
  const button = (name, root = page) => root.getByRole('button', { name, exact: true })
  const option = (group, name) => button(name, picker.getByRole('group', { name: group, exact: true }))
  const start = button('开始练习', picker)
  const adjust = button('调整范围')
  const result = page.locator('.blend-result .pinyin-tile')
  const shuffle = page.locator('.shuffle-button')
  const dialog = page.getByRole('dialog')
  const round = (parts, size, rows) => checkRound(page, { number: 10, parts, size, rows, examples: {} })
  await page.locator('.lesson-options button').nth(9).click()
  await button('字母', picker).click()
  assert.ok(await start.isDisabled())
  await option('声母', 'b').click()
  await option('声母', 'zh').click()
  await option('韵母', 'ü').click()
  await start.click()
  const letters = new Set()
  for (let i = 0; i < 3; i++) {
    if (i) await shuffle.click()
    letters.add((await result.textContent()).trim())
  }
  assert.deepEqual(letters, new Set(['b', 'zh', 'ü']))
  const last = await result.textContent()
  await result.click()
  assert.match(await dialog.getByRole('heading', { level: 3 }).textContent(), /学习(声母|单韵母)/)
  await button('关闭', dialog).click()
  if (!teacher) return

  await adjust.click()
  assert.equal(await option('声母', 'zh').getAttribute('aria-pressed'), 'true')
  await option('声母', '清空').click()
  await button('取消', picker).click()
  assert.equal(await result.textContent(), last)
  await adjust.click()
  assert.equal(await option('声母', 'zh').getAttribute('aria-pressed'), 'true')
  await button('两拼', picker).click()
  await option('声母', 'q').click()
  await option('韵母', 'u').click()
  assert.ok(await start.isDisabled())
  await option('韵母', '清空').click()
  await option('韵母', 'ü').click()
  await start.click()
  await round(2, 4, 'qu1234')

  await adjust.click()
  await button('三拼', picker).click()
  await option('声母', 'g').click()
  await option('介母', 'u').click()
  await option('韵母', 'a').click()
  await start.click()
  await round(3, 3, 'gua134')
  await result.click()
  assert.match(await dialog.locator('.tone-samples').textContent(), /西瓜/)
  await button('关闭', dialog).click()

  await adjust.click()
  await button('整体认读', picker).click()
  await option('整体认读音节', 'shi').click()
  await start.click()
  await page.reload()
  await result.waitFor()
  await round(0, 5, 'shi12340')
  await adjust.click()
  await option('整体认读音节', '全选').click()
  await option('整体认读音节', '清空').click()
  assert.ok(await start.isDisabled())
  await option('整体认读音节', 'ri').click()
  await start.click()
  assert.equal((await result.textContent()).trim(), 'rì')
  assert.ok(await shuffle.isDisabled())
}

const browser = await launchBrowser()
try {
  const errors = []
  for (const role of ['teacher', 'student']) {
    const teacher = role === 'teacher'
    const page = await createHanziPage(browser, teacher ? { role } : { role, viewport: { width: 375, height: 812 } })
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(teacher ? '/#/teacher/pinyin' : '/#/pinyin')
    const result = page.locator('.blend-result .pinyin-tile')
    const dialog = page.getByRole('dialog')
    for (const lesson of lessons) {
      await page.locator('.lesson-options button').nth(lesson.number - 1).click()
      await result.waitFor()
      if (teacher) await checkRound(page, lesson)
      const before = await result.getAttribute('aria-label')
      await page.locator('.shuffle-button').click()
      const after = await result.getAttribute('aria-label')
      assert.notEqual(after, before)
      await result.click()
      const sample = await dialog.locator('.study-samples .pinyin-ruled').first().getAttribute('aria-label')
      assert.equal(after, `查看音节 ${sample} 的学习卡`)
      const tone = dialog.locator(`.tone-samples [aria-label="${sample}"]`)
      assert.equal(await tone.count(), 1)
      const example = await page.locator('.blend-example span').textContent()
      assert.ok((await dialog.locator('.tone-samples').textContent()).includes(example))
      if (lesson.parts === 0) assert.doesNotMatch(await dialog.locator('.study-pronunciation').textContent(), /分开读/)
      await dialog.getByRole('button', { name: '关闭' }).click()
      await dialog.waitFor({ state: 'detached' })
    }
    await checkCustomPractice(page, teacher)
  }
  assert.deepEqual(errors, [])
  console.log('PASS: pinyin rounds, tones, examples, ü spelling, whole syllables, custom ranges, teacher and mobile student cards')
} finally {
  await browser.close()
}
