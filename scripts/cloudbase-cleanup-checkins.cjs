const { execFileSync } = require('node:child_process')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const cli = process.env.PET_CLOUDBASE_CLI || path.join(root,
  'node_modules/.pet-migration-20261207/tooling/node_modules/@cloudbase/cli/bin/tcb')
const environment = 'foolish-hummingbird-d2bl08f4f601'
const bucket = 'pet-checkins'
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const objectPath = new RegExp(`^${uuid}/${uuid}\\.jpg$`)

function run(args) {
  return JSON.parse(execFileSync(process.execPath, [cli, ...args, '--json'], {
    cwd: path.join(root, 'cloudbase'), encoding: 'utf8', timeout: 60_000, maxBuffer: 256_000,
  }))
}

function query(sql) {
  return run(['db', 'execute', '-e', environment, '--sql', sql]).data
}

const expired = query(`
  SELECT c.object_path, EXISTS (SELECT 1 FROM storage.objects o
    WHERE o.bucket_id='pet-checkins' AND o.name=c.object_path) AS object_exists
  FROM public.photo_checkins c
  WHERE c.cloudbase_photo AND c.photo_deleted_at IS NULL AND c.expires_at<=now()
  ORDER BY c.expires_at,c.id LIMIT 100
`)
const rows = (expired.Rows || []).map(row => JSON.parse(row))
for (const [key] of rows) {
  if (!objectPath.test(key)) throw new Error('Unexpected expired photo path')
}

for (let offset = 0; offset < rows.length; offset += 20) {
  const batch = rows.slice(offset, offset + 20)
  const objects = batch.filter(([, exists]) => exists === 'true').map(([key]) => key)
  if (objects.length) {
    run(['storage', 'objects', 'rm', ...objects, '-b', bucket, '-y'])
  }
  const paths = batch.map(([key]) => `'${key}'`).join(',')
  query(`
    UPDATE public.photo_checkins c
    SET photo_deleted_at=now(), status=CASE c.status
      WHEN 'pending' THEN 'expired' WHEN 'uploading' THEN 'failed' ELSE c.status END
    WHERE c.cloudbase_photo AND c.object_path IN (${paths}) AND c.expires_at<=now() AND c.photo_deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='pet-checkins' AND o.name=c.object_path)
  `)
}
console.log(`Expired photo records checked: ${rows.length}`)
