// Run with a local Vite server. Only static assets come from Vite, all data is in memory.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'

export const APP_URL = process.env.APP_URL || 'http://127.0.0.1:5196'
const app = new URL(APP_URL)
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(app.hostname), 'APP_URL must be local')

export async function launchBrowser() {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
  return chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true })
}

const otherFeatures = { photo_checkin: true, picture_game: true, geometry_game: true, pinyin: true, shop: false, travel: false }
function createFixture(enabled) {
  const shared = { points: 0, is_admin: false, teacher_id: null, created_at: new Date().toISOString() }
  const admin = { ...shared, id: randomUUID(), role: 'teacher', is_admin: true, username: '管理员' }
  const classes = ['向日葵一班', '向日葵二班'].map((class_name, i) => {
    const teacher = { ...shared, id: randomUUID(), role: 'teacher', username: '老师' + i, class_name }
    const student = { ...shared, id: randomUUID(), role: 'student', username: '学生' + i, teacher_id: teacher.id }
    // One class returns an explicit flag, the other emulates a missing row.
    const features = i === 0 ? { ...otherFeatures, hanzi: enabled } : { ...otherFeatures }
    return { teacher, student, features }
  })
  return { admin, classes, errors: [], updates: [] }
}

// The caller owns the new page/context, and navigates with e.g. page.goto('/#/teacher/hanzi').
export async function createHanziPage(browser, {
  role = 'teacher', enabled = true, fixture = createFixture(enabled), tenant = 0, ...options
} = {}) {
  const { admin, classes, errors, updates } = fixture
  const profile = role === 'admin' ? admin : classes[tenant][role]
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 }, ...options, baseURL: APP_URL, serviceWorkers: 'block',
  })
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(id => {
    localStorage.setItem('pet_user_id', id)
    localStorage.setItem('pet_session_expires_at', String(Date.now() + 30 * 60 * 1000))
  }, profile.id)
  await page.context().route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    const resource = url.pathname.split('/rest/v1/')[1]
    const send = json => route.fulfill({ json })
    if (!resource) {
      if (url.origin === app.origin && req.method() === 'GET') return route.continue()
      if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' })
      return route.abort()
    }
    if (resource === 'profiles') {
      const params = url.searchParams
      if (params.has('id')) return send(params.get('id') === 'eq.' + profile.id ? profile : null)
      if (params.get('role') === 'eq.teacher') return send(classes.map(c => c.teacher))
      return send(classes.map(c => c.student).filter(s => !params.has('teacher_id') || params.get('teacher_id').includes(s.teacher_id)))
    }
    if (resource === 'rpc/get_tenant_features' || resource === 'rpc/set_tenant_feature') {
      const args = req.postDataJSON()
      const target = classes.find(c => c.teacher.id === args.p_tenant_id)
      if (!target || (role !== 'admin' && target !== classes[tenant])) {
        errors.push('Unexpected tenant ' + args.p_tenant_id)
        return route.fulfill({ status: 403, json: { message: '班级错误' } })
      }
      if (resource === 'rpc/get_tenant_features') {
        return send(Object.entries(target.features).map(([feature_key, enabled]) => ({ feature_key, enabled })))
      }
      if (role !== 'admin' || args.p_admin_id !== admin.id) {
        errors.push('Unexpected writer')
        return route.fulfill({ status: 403, json: { message: '仅管理员可修改班级功能' } })
      }
      updates.push(args)
      target.features[args.p_feature_key] = args.p_enabled
      return send(args.p_enabled)
    }
    if (resource === 'pets') return send([{
      id: 'test-pet', owner_id: profile.id, name: '小云', species: '云朵猫', appearance: { color: '#c9dcec' },
      level: 1, xp: 0, hunger: 100, happiness: 100, cleanliness: 100, badges: [], last_fed_at: null,
    }])
    if (resource === 'settings') return send({ value: { enabled: false } })
    if (resource === 'rpc/teacher_award_total') return send(0)
    if (['tasks', 'task_completions', 'announcements'].includes(resource)) return send([])
    errors.push('Unknown fixture request ' + resource)
    return route.fulfill({ status: 404, json: { message: 'Missing fixture' } })
  })
  return page
}

export async function testHanziAccess() {
  const browser = await launchBrowser()
  try {
    const fixture = createFixture(false)
    const [first, second] = fixture.classes
    const admin = await createHanziPage(browser, { role: 'admin', fixture })
    await admin.goto('/#/admin')
    const dialog = admin.getByRole('dialog')
    const hanziRow = dialog.locator('label').filter({ hasText: '识字探险' })
    const hanziInput = hanziRow.locator('input:enabled')
    async function manage(target, enabled) {
      await admin.getByRole('article').filter({ hasText: target.teacher.class_name }).getByRole('button', { name: '管理' }).click()
      await dialog.getByText('增值功能', { exact: true }).waitFor()
      await hanziInput.waitFor({ state: 'attached' })
      assert.equal(await hanziInput.isChecked(), enabled)
      for (const label of ['图片切切乐', '几何切切乐', '拼音探险']) {
        assert.ok(await dialog.getByLabel(new RegExp(label)).isChecked(), label)
      }
    }
    async function toggle(enabled) {
      await hanziRow.locator('.switch-track').click()
      await hanziInput.waitFor({ state: 'attached' })
      assert.equal(await hanziInput.isChecked(), enabled)
      assert.deepEqual(fixture.updates.at(-1), {
        p_admin_id: fixture.admin.id, p_tenant_id: first.teacher.id, p_feature_key: 'hanzi', p_enabled: enabled,
      })
      assert.deepEqual(first.features, { ...otherFeatures, hanzi: enabled })
      assert.deepEqual(second.features, otherFeatures)
    }

    const members = []
    for (const tenant of [0, 1]) {
      for (const role of ['teacher', 'student']) {
        const page = await createHanziPage(browser, { role, tenant, fixture })
        const home = role === 'teacher' ? '/teacher' : '/'
        const path = role === 'teacher' ? '/teacher/hanzi' : '/hanzi'
        const link = page.getByRole('link', { name: /识字探险/ })
        const heading = page.getByRole('heading', { name: '识字探险', level: 1 })
        const checkHome = async enabled => {
          await page.goto('/#' + home)
          await page.getByRole('heading', { name: role === 'teacher' ? '班级总览' : '小云', exact: true }).waitFor()
          await page.getByRole('link', { name: /拼音探险/ }).waitFor()
          assert.equal(await link.count(), enabled ? 1 : 0)
        }
        const checkBlocked = async () => {
          await page.getByRole('status').filter({ hasText: '尚未开通' }).waitFor()
          assert.equal(new URL(page.url()).hash, '#' + home + '?featureUnavailable=1')
          assert.equal(await link.count(), 0)
          assert.equal(await heading.count(), 0)
        }
        members.push({ tenant, page, path, link, heading, checkHome, checkBlocked })
      }
    }

    await manage(first, false)
    for (const member of members.filter(m => !m.tenant)) {
      await member.checkHome(false)
      await member.page.goto('/#' + member.path)
      await member.checkBlocked()
    }
    await toggle(true)
    await dialog.getByRole('button', { name: '关闭' }).click()
    await manage(second, false)
    await dialog.getByRole('button', { name: '关闭' }).click()
    await manage(first, true)
    for (const { tenant, page, path, link, heading, checkHome, checkBlocked } of members) {
      if (tenant === 0) await page.reload()
      await checkHome(tenant === 0)
      if (tenant === 1) {
        await page.goto('/#' + path)
        await checkBlocked()
      } else {
        await link.click()
        await heading.waitFor()
        assert.equal(new URL(page.url()).hash, '#' + path)
        await checkHome(true)
      }
    }
    await toggle(false)
    for (const member of members.filter(m => !m.tenant)) {
      // The open tab still has the old link. Navigation must recheck the class permission.
      await member.link.click()
      await member.checkBlocked()
      await member.page.reload()
      await member.checkBlocked()
    }
    assert.equal(fixture.updates.length, 2)
    assert.deepEqual(fixture.errors, [])
    console.log('PASS: admin toggle, independent features, teacher and student menus, direct URLs, class isolation, permission refresh')
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await testHanziAccess()
