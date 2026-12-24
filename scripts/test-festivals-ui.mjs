// Use a local Vite server. All profiles, sessions, announcements and receipts stay in memory.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { APP_URL, launchBrowser } from './test-hanzi-access.mjs'

const origin = new URL(APP_URL).origin
const base = { points: 0, is_admin: false, teacher_id: null, created_at: new Date().toISOString() }
const admin = { ...base, id: randomUUID(), username: '管理员', role: 'teacher', is_admin: true }
const teacher = { ...base, id: randomUUID(), username: '林老师', role: 'teacher', class_name: '向日葵一班' }
const student = { ...base, id: randomUUID(), username: '小舟', role: 'student', teacher_id: teacher.id }
const pet = {
  id: randomUUID(), owner_id: student.id, name: '小云', species: '云朵猫', appearance: { color: '#c9dcec' },
  level: 1, xp: 0, hunger: 100, happiness: 100, cleanliness: 100, badges: [], last_fed_at: null,
}
const history = []
const reads = new Set()
const reminded = new Set()
const errors = []
const loginPassword = randomUUID()
let adminSignedOut = false
const key = (profile, item) => profile.id + '/' + item.id
const wish = '愿每一颗星星都陪你长大 & 闪闪发光！'
const browser = await launchBrowser()

async function createPage(profile, width = 1280) {
  const page = await browser.newPage({
    // The Playwright service-worker blocker reads navigator.serviceWorker in sandboxed frames.
    baseURL: APP_URL, viewport: { width, height: 860 },
  })
  page.setDefaultTimeout(15000)
  page.on('pageerror', error => errors.push(error.message))
  const token = randomUUID()
  await page.addInitScript(({ id, isAdmin, token }) => {
    if (window.top !== window || isAdmin) return // Exercise real admin login against mock endpoints.
    localStorage.setItem('pet_user_id', id)
    localStorage.setItem('pet_session_expires_at', String(Date.now() + 30 * 60 * 1000))
    localStorage.setItem('photo_checkin_session:' + id, token)
    localStorage.setItem('photo_checkin_renewed_at:' + id, String(Date.now()))
  }, { id: profile.id, isAdmin: profile.is_admin, token })
  await page.context().route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    const resource = url.pathname.split('/rest/v1/')[1]
    const send = json => route.fulfill({ json })
    const fail = message => {
      errors.push(message)
      return route.fulfill({ status: 400, json: { message } })
    }
    if (!resource) {
      if (url.pathname.includes('/auth/v1/')) return route.fulfill({ status: 400, json: { message: 'No audit identity' } })
      if (url.pathname.endsWith('/functions/v1/photo-checkins')) return send({ ok: true })
      if (url.origin === origin && request.method() === 'GET') return route.continue()
      if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' })
      return route.abort()
    }
    if (resource === 'profiles') {
      if (url.searchParams.has('id')) return send(profile)
      return send(url.searchParams.get('role') === 'eq.teacher' ? [teacher] : [student])
    }
    if (resource === 'pets') return send([pet])
    if (resource === 'settings') return send({ value: {} })
    if (resource === 'rpc/teacher_award_total') return send(0)
    if (resource === 'task_completions') return send([])
    if (['tasks', 'pet_cosmetics', 'shop_items', 'shop_orders', 'user_items', 'rpc/get_tenant_features'].includes(resource)) return send([])
    if (resource === 'announcements' && request.method() === 'GET' && !profile.is_admin) {
      return send(history.filter(item => !item.festival_key && item.enabled))
    }
    if (!resource.startsWith('rpc/')) return fail('Unexpected table access ' + resource)
    const args = request.postDataJSON()
    if (profile.is_admin && resource === 'rpc/sign_in_with_login_log') return send([admin])
    if (profile.is_admin && resource === 'rpc/start_announcement_admin_session') {
      if (args.p_admin_id !== profile.id || args.p_password !== loginPassword) return fail('Invalid admin session request')
      return send(token)
    }
    if (args.p_session_token !== token) return fail('Wrong account session for ' + resource)
    if (profile.is_admin) {
      if (resource === 'rpc/refresh_announcement_admin_session') {
        if (args.p_logout) adminSignedOut = true
        return send(true)
      }
      if (resource === 'rpc/get_announcement_history') return send(history)
      if (resource === 'rpc/publish_announcement') {
        const item = { ...args.p_announcement, id: randomUUID(), created_at: new Date().toISOString() }
        history.unshift(item)
        return send(item)
      }
      if (resource === 'rpc/set_announcement_enabled') {
        const item = history.find(row => row.id === args.p_announcement_id)
        if (!item) return fail('Unknown announcement')
        item.enabled = args.p_enabled
        return send(item)
      }
      return fail('Unexpected admin call ' + resource)
    }
    if (resource === 'rpc/get_active_festivals') {
      const now = new Date().toISOString()
      const scheduled = history.filter(item => item.festival_key && item.enabled && (!item.end_at || item.end_at > now))
      const items = scheduled.filter(item => !item.start_at || item.start_at <= now)
        .map(item => ({ ...item, is_read: reads.has(key(profile, item)), is_reminded: reminded.has(key(profile, item)) }))
      return send({
        server_now: now, next_change_at: scheduled.flatMap(item => [item.start_at, item.end_at]).filter(t => t > now).sort()[0] ?? null, items,
      })
    }
    const item = history.find(row => row.id === args.p_announcement_id)
    if (!item) return fail('Unknown announcement for ' + resource)
    if (resource === 'rpc/mark_festival_reminded' && item.festival_key && item.display_mode === 'invite') {
      reminded.add(key(profile, item))
      return send(true)
    }
    if (resource === 'rpc/confirm_announcement_read') {
      reads.add(key(profile, item))
      return send(true)
    }
    return fail('Unexpected call ' + resource)
  })
  return page
}

async function expectReceipt(records, profile, item) {
  for (let attempt = 0; attempt < 100 && !records.has(key(profile, item)); attempt++) await delay(50)
  assert.ok(records.has(key(profile, item)), 'Missing receipt for ' + profile.username + ' / ' + item.title)
}

async function snapshot(page, name) {
  if (process.env.FESTIVAL_SCREENSHOTS) await page.screenshot({ path: process.env.FESTIVAL_SCREENSHOTS + '/' + name + '.png' })
}

async function checkViewer(page, recipient, capture) {
  const viewer = page.locator('.festival-viewer')
  await viewer.waitFor()
  await viewer.locator('.placeholder').waitFor({ state: 'hidden' })
  const frame = viewer.frameLocator('iframe')
  assert.equal(await frame.locator('#recipient').textContent(), recipient)
  assert.equal(await frame.locator('#greeting').textContent(), wish)
  if (capture) {
    await frame.locator('body[data-phase="formed"]').waitFor()
    assert.equal(await frame.locator('#sound').getAttribute('aria-pressed'), 'false')
    assert.equal(await frame.locator('#camBox, input[type=file]').count(), 0)
    assert.equal(await viewer.locator('iframe').getAttribute('sandbox'), 'allow-scripts')
    if (process.env.FESTIVAL_SCREENSHOTS) await delay(3000)
    console.log(capture, await frame.locator('body').getAttribute('data-renderer'))
    await snapshot(page, capture)
    await frame.locator('#burst').click()
    await frame.locator('body[data-bloom="open"]').waitFor()
    await frame.locator('#custom').click()
    await frame.locator('#panel').waitFor()
    await page.keyboard.press('Escape')
    await frame.locator('#panel').waitFor({ state: 'hidden' })
  }
  await viewer.getByRole('button', { name: '返回' }).click()
  await viewer.waitFor({ state: 'detached' })
  assert.equal(await page.locator('iframe').count(), 0)
}

try {
  const consolePage = await createPage(admin)
  await consolePage.goto('/#/login')
  await consolePage.getByPlaceholder('请输入账号名').fill(admin.username)
  await consolePage.getByPlaceholder('请输入密码').fill(loginPassword)
  await consolePage.getByRole('button', { name: '登录', exact: true }).click()
  await consolePage.waitForURL('**/#/admin')
  await consolePage.goto('/#/admin/announcements')
  await consolePage.getByText('还没有发布记录').waitFor()
  const form = consolePage.locator('.announcement-form')
  const content = form.locator('textarea')
  const historyRow = title => consolePage.locator('.history-list article').filter({ hasText: title })
  async function publish(title, mode) {
    await consolePage.locator('.announcement-types button').filter({ hasText: '庆祝' }).click()
    const fields = form.locator('.festival-fields')
    await fields.getByLabel(/节日页面/).selectOption('christmas')
    assert.equal(await content.getAttribute('maxlength'), '220')
    assert.equal(await form.getByLabel(/公告标题/).inputValue(), '平安夜的礼物')
    assert.equal(await content.inputValue(), '愿今夜的星光，为你而亮。')
    await fields.getByLabel('展示方式').selectOption(mode || 'entry')
    if (!mode) {
      // Switching away from a configured celebration must discard its festival settings on save.
      await consolePage.locator('.announcement-types button').filter({ hasText: '通知' }).click()
      assert.equal(await content.getAttribute('maxlength'), '1000')
    }
    await form.getByLabel(/公告标题/).fill(title)
    await content.fill(mode ? wish : '请记得带上水杯。')
    if (mode === 'invite' && !history.length) {
      await fields.getByRole('button', { name: '预览祝福页' }).click()
      await checkViewer(consolePage, '致小明和团团', 'desktop-tree')
      await snapshot(consolePage, 'admin')
      assert.equal(history.length, 0)
      assert.equal(reads.size + reminded.size, 0)
    }
    await consolePage.getByRole('button', { name: '新增公告', exact: true }).click()
    await historyRow(title).getByText('展示中').waitFor()
    const item = history.find(row => row.title === title)
    assert.equal(item.type, mode ? 'celebration' : 'notice')
    assert.equal(item.festival_key, mode ? 'christmas' : null)
    assert.equal(item.display_mode, mode || 'invite')
    return item
  }
  async function toggle(item, enabled) {
    const row = historyRow(item.title)
    await row.locator('.switch-track').click()
    await row.getByText(enabled ? '展示中' : '已停用').waitFor()
    assert.equal(item.enabled, enabled)
  }
  const invite = await publish('平安夜礼物', 'invite')
  const entry = await publish('安静的礼物', 'entry')
  await toggle(entry, false)
  const notice = await publish('班级通知')
  await historyRow(invite.title).getByRole('button', { name: '预览' }).click()
  await checkViewer(consolePage, '致小明和团团')
  assert.equal(reads.size + reminded.size, 0)
  assert.equal(history.length, 3)
  await consolePage.setViewportSize({ width: 360, height: 750 })
  assert.ok(await consolePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await consolePage.setViewportSize({ width: 1280, height: 860 })

  const home = await createPage(student, 390)
  const gift = home.locator('.festival-gift button.festival-open')
  const invitation = home.locator('.festival-invite')
  await Promise.all([
    home.waitForResponse(response => response.url().includes('/rpc/get_active_festivals')),
    home.goto('/#/'),
  ])
  await home.locator('#announcement-title').filter({ hasText: notice.title }).waitFor()
  assert.equal(await invitation.isVisible(), false, 'Ordinary announcements have priority')
  assert.equal(reminded.has(key(student, invite)), false)
  await home.getByRole('button', { name: '我知道了' }).click()
  await invitation.waitFor()
  await snapshot(home, 'invite')
  await invitation.getByRole('button', { name: '晚点再看' }).click()
  await invitation.waitFor({ state: 'hidden' })
  await expectReceipt(reads, student, notice)
  await expectReceipt(reminded, student, invite)
  assert.equal(reads.has(key(student, invite)), false, 'Later is not a read receipt')
  await toggle(notice, false)
  await home.reload()
  await gift.waitFor()
  assert.equal(await invitation.isVisible(), false)
  await snapshot(home, 'pet')
  await gift.click()
  await checkViewer(home, '致小舟和小云', 'mobile-tree')
  await expectReceipt(reads, student, invite)
  await home.setViewportSize({ width: 320, height: 568 })
  await gift.click()
  await checkViewer(home, '致小舟和小云', 'compact-tree')

  const classroom = await createPage(teacher)
  await classroom.goto('/#/teacher/pets?classroom=1')
  const openForClass = classroom.getByRole('button', { name: /为全班点亮/ })
  await openForClass.waitFor()
  assert.equal(await classroom.locator('.festival-invite, .festival-viewer').count(), 0)
  await classroom.getByLabel('卡片大小').selectOption('180')
  await snapshot(classroom, 'classroom')
  await openForClass.click()
  await checkViewer(classroom, '致向日葵一班的同学们')
  assert.equal(await classroom.getByLabel('卡片大小').inputValue(), '180')
  await classroom.goto('/#/teacher')
  await classroom.locator('.dashboard .festival-open').waitFor()
  assert.equal(await classroom.locator('.festival-invite').count(), 0, 'Already seen on the classroom screen')
  await classroom.close()

  await toggle(invite, false)
  await toggle(entry, true)
  await home.reload()
  await gift.waitFor()
  assert.equal(await invitation.isVisible(), false, 'Entry-only mode must not interrupt')
  await gift.click()
  await checkViewer(home, '致小舟和小云')
  await expectReceipt(reads, student, entry)
  assert.equal(reminded.has(key(student, entry)), false)
  entry.end_at = new Date(Date.now() + 1500).toISOString()
  await home.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await gift.waitFor({ state: 'hidden' })
  assert.equal(await invitation.isVisible(), false)
  const another = await publish('第二份祝福', 'invite')
  another.start_at = new Date(Date.now() + 1700).toISOString()
  await home.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await delay(300)
  assert.equal(await gift.isVisible(), false, 'Not yet active')
  await invitation.getByRole('button', { name: /拆开礼物/ }).click()
  await checkViewer(home, '致小舟和小云')
  await expectReceipt(reads, student, another)
  await toggle(invite, true)
  await home.reload()
  await gift.filter({ hasText: '2 份礼物' }).click()
  await invitation.getByRole('button', { name: /平安夜礼物/ }).click()
  await checkViewer(home, '致小舟和小云')
  await consolePage.getByRole('button', { name: '退出', exact: true }).click()
  await consolePage.waitForURL('**/#/login')
  assert.ok(adminSignedOut)
  assert.deepEqual(errors, [])
  console.log('PASS: festival previews, publishing and toggles, notice priority, later, replay, receipts, classroom, entry-only and expiry')
} finally {
  await browser.close()
}
