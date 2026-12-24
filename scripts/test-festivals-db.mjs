// Offline regression test. Set PGLITE_MODULE to the path of @electric-sql/pglite/dist/index.js if installed elsewhere.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const { PGlite } = await import(process.env.PGLITE_MODULE
  ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite')
const db = new PGlite()
const runFile = async name => db.exec(await readFile(new URL('../' + name, import.meta.url), 'utf8'))
const hash = value => createHash('sha256').update(value).digest('hex')
const scalar = async (expression, ...args) => (await db.query('SELECT ' + expression + ' AS result', args)).rows[0].result
const forbidden = promise => assert.rejects(promise, { code: '42501' })
const festivals = token => scalar('get_active_festivals($1)', token)
const remind = (token, id) => scalar('mark_festival_reminded($1, $2)', token, id)
const read = (token, id) => scalar('confirm_announcement_read($1, $2)', id, token)
const migrate = () => runFile('supabase-migration-festivals.sql')

// Emulate Supabase's roles and platform tables only. The application SQL runs unmodified.
async function setup() {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects(bucket_id text);
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.uid', true)::uuid $$;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
  `)
  await runFile('supabase-schema.sql')
  await runFile('supabase-migration-login-logs.sql')
  await runFile('supabase-migration-announcement-reads.sql')

  // Simulate an existing installation too. Preserve one ordinary announcement across the upgrade.
  await db.exec(`
    INSERT INTO announcements(title,content) VALUES('旧公告', '旧内容');
    DROP POLICY "允许读取公告" ON announcements;
    ALTER TABLE announcements DROP COLUMN festival_key, DROP COLUMN display_mode;
    CREATE POLICY "允许读取公告" ON announcements FOR SELECT USING (true);
    CREATE POLICY "允许创建公告" ON announcements FOR INSERT WITH CHECK (true);
    CREATE POLICY "允许修改公告" ON announcements FOR UPDATE USING (true);
    GRANT ALL ON announcements TO anon, authenticated;
  `)
  await migrate()
  await migrate()
}

async function account(role, teacherId = null) {
  const id = randomUUID(), token = randomUUID(), passwordHash = hash(randomUUID())
  await db.query('INSERT INTO profiles(id,username,password,role,teacher_id) VALUES ($1,$2,$3,$4,$5)',
    [id, randomUUID(), passwordHash, role, teacherId])
  await db.query(`INSERT INTO photo_checkin_sessions(token_hash,profile_id,password_hash,expires_at)
    VALUES ($1,$2,$3,now()+interval '30 minutes')`, [hash(token), id, passwordHash])
  return { id, token }
}

async function test() {
  await setup()
  const teacher = await account('teacher'), other = await account('teacher')
  const student = await account('student', teacher.id), outsider = await account('student', other.id)
  const password = randomUUID(), digest = hash(password + 'pet-paradise-salt')
  const adminId = (await db.query('UPDATE profiles SET password = $1 WHERE is_admin RETURNING id', [digest])).rows[0].id
  const login = (pass, id = adminId) => scalar('start_announcement_admin_session($1, $2)', id, pass)
  const history = token => scalar('get_announcement_history($1)', token)
  const draft = { type: 'celebration', title: '节日快乐', content: '礼物到了', festival_key: 'winter-1', target_class_ids: [teacher.id] }

  // Public database credentials alone cannot write announcements or promote an account.
  for (const role of ['anon', 'authenticated']) {
    await db.exec('SET ROLE ' + role)
    await forbidden(db.exec("INSERT INTO announcements(title,content) VALUES ('x','y')"))
    await forbidden(db.exec('UPDATE announcements SET enabled=false'))
    await forbidden(db.exec('SELECT * FROM announcement_admin_sessions'))
    await forbidden(db.exec('SELECT * FROM festival_reminders'))
    await forbidden(db.exec("SELECT * FROM scheduled_festivals_for_session('x')"))
    await forbidden(db.exec("INSERT INTO profiles(username,password,role,is_admin) VALUES('x','x','teacher',true)"))
    await forbidden(db.query('UPDATE profiles SET is_admin=true WHERE id=$1', [teacher.id]))
    assert.equal((await db.query("UPDATE profiles SET password='x' WHERE is_admin RETURNING id")).rows.length, 0)
    await forbidden(history(student.token))
    await forbidden(scalar("publish_announcement('invalid', $1)", draft))
    await forbidden(scalar('set_announcement_enabled($1,$2,true)', teacher.token, randomUUID()))
    await db.exec('RESET ROLE')
  }

  await db.exec('SET ROLE anon')
  assert.equal(await scalar("(SELECT display_mode FROM announcements WHERE title='旧公告')"), 'invite')
  assert.equal(await login(password, teacher.id), null)
  assert.equal(await login(digest), null)
  for (let i = 0; i < 9; i++) assert.equal(await login('wrong'), null)
  assert.equal(await login(password), null, 'admin login attempts must be rate limited')
  await db.exec("RESET ROLE; UPDATE photo_checkin_login_limits SET window_start=now()-interval '16 minutes'; SET ROLE anon")
  const admin = await login(password)
  assert.ok(admin)
  const publish = body => scalar('publish_announcement($1,$2)', admin, body)
  const toggle = (id, enabled) => scalar('set_announcement_enabled($1,$2,$3)', admin, id, enabled)
  for (const invalid of [
    { festival_key: '../unknown' }, { type: 'notice' }, { display_mode: 'popup' },
    { target_class_ids: [] }, { content: '福'.repeat(221) },
  ]) {
    await assert.rejects(publish({ ...draft, ...invalid }), { code: '23514' })
  }
  const ordinary = await publish({ type: 'celebration', title: '表扬', content: '加油' })
  assert.equal(ordinary.festival_key, null)
  assert.equal(await read(student.token, ordinary.id), true)
  const time = Date.parse((await festivals(student.token)).server_now)
  const future = new Date(time + 3600000).toISOString(), later = new Date(time + 7200000).toISOString()
  const active = await publish({ ...draft, end_at: later })
  const scheduled = await publish({ ...draft, start_at: future })
  const teachersOnly = await publish({ ...draft, display_mode: 'entry', teachers_only: true, target_class_ids: null })
  assert.equal((await history(admin)).length, 5)
  assert.equal(await scalar('(SELECT count(*)::int FROM announcements)'), 2, 'legacy client sees ordinary announcements only')
  const data = await festivals(student.token)
  assert.deepEqual(data.items.map(a => a.id), [active.id])
  assert.equal(Date.parse(data.next_change_at), Date.parse(future))
  assert.equal(data.items[0].is_read, false)
  assert.equal(data.items[0].is_reminded, false)
  assert.equal((await festivals(teacher.token)).items.length, 2)
  assert.deepEqual((await festivals(other.token)).items.map(a => a.id), [teachersOnly.id])
  for (const token of [admin, 'invalid', outsider.token]) {
    const result = await festivals(token)
    assert.deepEqual(result.items, [])
    assert.equal(result.next_change_at, null)
    assert.equal(await remind(token, active.id), false)
  }

  assert.equal(await remind(teacher.token, teachersOnly.id), false)
  assert.equal(await remind(student.token, scheduled.id), false)
  assert.equal(await remind(student.token, active.id), true)
  assert.equal(await remind(student.token, active.id), true)
  const dismissed = (await festivals(student.token)).items[0]
  assert.equal(dismissed.is_reminded, true)
  assert.equal(dismissed.is_read, false)
  assert.equal(await read(outsider.token, active.id), false)
  assert.equal(await read(student.token, active.id), true)
  assert.equal((await festivals(student.token)).items[0].is_read, true)
  assert.equal((await festivals(teacher.token)).items.find(a => a.id === active.id).is_reminded, false)
  await db.exec('SET ROLE authenticated')
  await forbidden(scalar('read_announcement_receipts($1)', active.id))
  const viewer = randomUUID()
  await db.exec('RESET ROLE')
  await db.query('INSERT INTO auth.users(id) VALUES ($1)', [viewer])
  await db.query('INSERT INTO pet_login_audit.administrators(auth_user_id) VALUES ($1)', [viewer])
  await scalar("set_config('test.uid', $1, false)", viewer)
  await db.exec('SET ROLE authenticated')
  const receipts = await scalar('read_announcement_receipts($1)', active.id)
  assert.deepEqual(receipts.map(row => row.account_id), [student.id])
  await db.exec('SET ROLE anon')
  await toggle(scheduled.id, false)
  assert.equal(Date.parse((await festivals(student.token)).next_change_at), Date.parse(later))
  await toggle(active.id, false)
  assert.deepEqual((await festivals(student.token)).items, [])
  await toggle(active.id, true)
  assert.equal((await festivals(student.token)).items[0].is_read, true)

  await db.exec('RESET ROLE')
  await db.query("UPDATE announcements SET end_at=now() WHERE id=$1", [active.id])
  await db.query("UPDATE announcements SET enabled=true,start_at=now() WHERE id=$1", [scheduled.id])
  await db.exec('SET ROLE anon')
  const changed = await festivals(student.token)
  assert.deepEqual(changed.items.map(a => a.id), [scheduled.id])
  assert.equal(changed.next_change_at, null)
  assert.equal(await remind(student.token, active.id), false)
  await assert.rejects(toggle(active.id, true), /已到期/)
  assert.equal(await scalar('refresh_announcement_admin_session($1, true)', admin), true)
  await forbidden(history(admin))
  const expiring = await login(password)
  await db.exec('RESET ROLE; UPDATE announcement_admin_sessions SET expires_at=now(); UPDATE photo_checkin_sessions SET expires_at=now(); SET ROLE anon')
  await forbidden(history(expiring))
  assert.deepEqual((await festivals(student.token)).items, [])
}

try {
  await test()
  console.log('Festival SQL regression checks passed')
} finally {
  await db.close()
}
