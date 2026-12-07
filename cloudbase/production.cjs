const { createServer } = require('node:http');
const { createReadStream, existsSync } = require('node:fs');
const { stat } = require('node:fs/promises');
const { resolve, extname, sep } = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { main: login, registration, registerStudent, cleanExpiredCheckinPhotos } = require('./index.js');

const environment = process.env.PET_CLOUDBASE_ENV;
if (!environment || !/^[a-z0-9-]+$/.test(environment)) throw new Error('PET_CLOUDBASE_ENV is required');
const gateway = `https://${environment}.api.tcloudbasegateway.com`;
const site = new URL(process.env.PET_SITE_ORIGIN);
if (site.protocol !== 'https:' || site.href !== site.origin + '/') throw new Error('PET_SITE_ORIGIN must be an HTTPS origin');
if (!process.env.PET_LOGIN_SIGNING_KEY_BASE64) throw new Error('CloudBase login signing key is required');

const root = resolve(__dirname, '../dist');
const index = resolve(root, 'index.html');
if (!existsSync(index)) throw new Error('CloudBase production build is missing');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.webm': 'video/webm',
};
const attempts = new Map();
setInterval(() => {
  for (const [key, bucket] of attempts) if (bucket.until <= Date.now()) attempts.delete(key);
}, 60_000).unref();
let cleaning = false;
async function cleanup() {
  if (cleaning) return;
  cleaning = true;
  try { await cleanExpiredCheckinPhotos(); }
  catch { console.error('Check-in photo cleanup failed; will retry'); }
  finally { cleaning = false; }
}
const cleanupTimer = setInterval(() => { void cleanup(); }, 15 * 60_000);
cleanupTimer.unref();
void cleanup();

function reply(response, status, data) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(data));
}

function allowLogin(username) {
  const key = username.toLowerCase();
  const now = Date.now();
  const saved = attempts.get(key);
  if (!saved || saved.until <= now) {
    if (!saved && attempts.size >= 10_000) return false;
    attempts.set(key, { count: 1, until: now + 60_000 });
    return true;
  }
  return ++saved.count <= 10;
}

async function readBody(request, limit) {
  const buffers = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) throw Object.assign(new Error('Request too large'), { status: 413 });
    buffers.push(chunk);
  }
  return Buffer.concat(buffers);
}

async function forward(request, response, pathname, search) {
  if (!/^Bearer [A-Za-z0-9._-]+$/.test(request.headers.authorization || '')) return reply(response, 401, { message: '请先登录' });
  const rest = /^\/__pet_cloudbase\/rest\/v1\/((?:rpc\/)?[a-z][a-z0-9_]*)$/.exec(pathname);
  const photo = /^\/__pet_cloudbase(\/v1\/storages\/object\/(?:sign\/)?(?:pet-checkins|pet-diary)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg)$/.exec(pathname);
  if (!rest && !photo) return reply(response, 404, { message: '接口不存在' });
  const method = request.method;
  if (!(photo ? ['POST'] : ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']).includes(method)) {
    return reply(response, 405, { message: '请求方式不支持' });
  }
  const headers = {};
  for (const name of ['authorization', 'content-type', 'accept', 'prefer', 'range', 'range-unit']) {
    if (typeof request.headers[name] === 'string') headers[name] = request.headers[name];
  }
  const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(request, photo ? 205_000 : 256_000);
  const upstream = await fetch(gateway + (rest ? `/v1/rdb/rest/${rest[1]}` : photo[1]) + search, {
    method, body: body?.length ? body : undefined, headers, redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  if (upstream.ok && photo?.[1].includes('/object/sign/')) {
    const data = await upstream.json();
    const signed = data.signedURL ?? data.signedUrl;
    if (typeof signed !== 'string') throw new Error('CloudBase signed URL missing');
    return reply(response, upstream.status, { signedURL: new URL(signed, gateway).href });
  }
  response.statusCode = upstream.status;
  for (const name of ['content-type', 'content-range', 'range-unit', 'preference-applied']) {
    const value = upstream.headers.get(name);
    if (value) response.setHeader(name, value);
  }
  response.setHeader('cache-control', 'no-store');
  if (upstream.body && method !== 'HEAD') await pipeline(Readable.fromWeb(upstream.body), response);
  else response.end();
}

createServer(async (request, response) => {
  response.setHeader('x-content-type-options', 'nosniff');
  try {
    const { pathname: encoded, search } = new URL(request.url, site);
    const pathname = decodeURIComponent(encoded);
    if (pathname === '/healthz') return reply(response, 200, { status: 'ok' });
    if (pathname.startsWith('/__pet_cloudbase')) {
      if (request.headers.origin && request.headers.origin !== site.origin) return reply(response, 403, { message: '来源不匹配' });
      if (['/__pet_cloudbase_registration', '/__pet_cloudbase_login', '/__pet_cloudbase_signup'].includes(pathname)) {
        if (request.method !== 'POST' || request.headers.origin !== site.origin) return reply(response, 403, { message: '来源不匹配' });
        const input = JSON.parse((await readBody(request, 8192)).toString('utf8'));
        if (pathname.endsWith('_registration')) return reply(response, 200, await registration());
        const username = typeof input?.username === 'string' ? input.username.trim() : '';
        if (!username || username.length > 256) return reply(response, 200, { status: 'invalid_credentials' });
        if (!allowLogin(username)) return reply(response, 429, { status: 'rate_limited' });
        if (pathname.endsWith('_signup')) {
          const status = await registerStudent(username, input.password, input.teacherId);
          if (status !== 'ok') return reply(response, 200, { status });
        }
        const result = await login({ username, password: input.password, teacherId: input.teacherId });
        if (result.status !== 'ok') return reply(response, 200, { status: result.status });
        const sessionResponse = await fetch(gateway + '/auth/v1/signin/custom', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ provider_id: 'custom', ticket: result.ticket }), signal: AbortSignal.timeout(8000),
        });
        if (!sessionResponse.ok) throw new Error('CloudBase sign-in failed');
        const { access_token: token } = await sessionResponse.json();
        if (typeof token !== 'string') throw new Error('CloudBase access token missing');
        const profileResponse = await fetch(gateway + '/v1/rdb/rest/rpc/read_my_pet_profile', {
          method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: '{}', signal: AbortSignal.timeout(8000),
        });
        if (!profileResponse.ok) throw new Error('CloudBase profile unavailable');
        const profile = await profileResponse.json();
        if (!profile?.id) throw new Error('CloudBase profile missing');
        attempts.delete(username.toLowerCase());
        return reply(response, 200, { status: 'ok', profile, token });
      }
      return await forward(request, response, pathname, search);
    }

    if (!['GET', 'HEAD'].includes(request.method)) return reply(response, 405, {});
    let file = resolve(root, '.' + pathname);
    if (!file.startsWith(root + sep) && file !== root) return reply(response, 404, {});
    if (!(await stat(file).catch(() => null))?.isFile()) {
      if (extname(pathname)) return reply(response, 404, {});
      file = index;
    }
    response.setHeader('content-type', mime[extname(file)] || 'application/octet-stream');
    response.setHeader('cache-control', file === index ? 'no-cache' : 'public, max-age=3600');
    if (request.method === 'HEAD') return response.end();
    await pipeline(createReadStream(file), response);
  } catch (error) {
    if (response.headersSent) response.destroy();
    else reply(response, error.status || (error instanceof SyntaxError ? 400 : 502), { status: 'temporarily_unavailable' });
  }
}).listen(Number(process.env.PORT || 8080), process.env.PET_BIND_HOST || '0.0.0.0');
