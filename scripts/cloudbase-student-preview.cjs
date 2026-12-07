const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { spawn } = require('node:child_process');
const { createHmac } = require('node:crypto');
const path = require('node:path');

const env = 'foolish-hummingbird-d2bl08f4f601';
const gateway = `https://${env}.api.tcloudbasegateway.com`;
const port = 4317;
const origin = `http://127.0.0.1:${port}`;
const cli = process.env.PET_CLOUDBASE_CLI || path.resolve(__dirname,
  '../node_modules/.pet-migration-20261207/tooling/node_modules/@cloudbase/cli/bin/tcb');

if (process.argv[2] === '--registration') {
  const query = `SELECT jsonb_build_object(
    'enabled', (SELECT value->'enabled' FROM public.settings WHERE key = 'registration_enabled') IS DISTINCT FROM 'false'::jsonb,
    'classes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'username', username, 'class_name', class_name)
      ORDER BY class_name, username, id) FROM public.profiles WHERE role = 'teacher' AND NOT is_admin), '[]'::jsonb)
  )`;
  process.argv = [process.execPath, cli, 'db', 'execute', '-e', env, '--sql', query, '--json'];
  require(cli);
} else if (process.argv[2] === '--invoke') {
  const input = readFileSync(0, 'utf8');
  process.argv = [process.execPath, cli, 'fn', 'invoke', 'pet-login', '-e', env, '-d', input, '--json'];
  require(cli);
} else {
  const page = readFileSync(path.join(__dirname, 'cloudbase-student-preview.html'));
  createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (request.headers.host !== `127.0.0.1:${port}`) return send(response, 403, { status: 'forbidden' });
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return response.end(page);
    }
    if (request.method !== 'POST' || !['/preview/login', '/preview/award', '/preview/app-login'].includes(request.url)) return send(response, 404, { status: 'not_found' });
    const expectedOrigin = request.url === '/preview/app-login' ? 'http://127.0.0.1:5177' : origin;
    if (request.headers.origin !== expectedOrigin) return send(response, 403, { status: 'forbidden' });
    try {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 8192) return send(response, 413, { status: 'invalid_request' });
      }
      const input = JSON.parse(body);
      if (request.url === '/preview/award') {
        const token = /^Bearer ([\w.-]+)$/.exec(request.headers.authorization ?? '')?.[1];
        if (!token) return send(response, 401, { status: 'login_required' });
        const award = await post('/v1/rdb/rest/rpc/award_my_classroom_task', {
          p_student_id: input.studentId, p_task_id: input.taskId, p_request_id: input.requestId
        }, token);
        return send(response, 200, { status: 'ok', award });
      }
      const { username, password, teacherId, studentId } = input;
      const audit = makeAudit(request.socket.remoteAddress, expectedOrigin);
      const login = await invoke({ username, password, teacherId, audit });
      if (login.status !== 'ok') return send(response, 200, { status: login.status });

      const session = await post('/auth/v1/signin/custom', { provider_id: 'custom', ticket: login.ticket });
      if (typeof session.access_token !== 'string') throw new Error('Missing user access token');
      if (request.url === '/preview/app-login') {
        const profile = await post('/v1/rdb/rest/rpc/read_my_pet_profile', {}, session.access_token);
        return send(response, 200, { status: 'ok', profile, token: session.access_token });
      }
      if (login.role === 'admin') {
        const logs = await post('/v1/rdb/rest/rpc/read_admin_login_preview', {}, session.access_token);
        return send(response, 200, { status: 'ok', role: 'admin', logs });
      }
      const snapshot = await post('/v1/rdb/rest/rpc/read_my_classroom', {}, session.access_token);
      if (snapshot) return send(response, 200, { status: 'ok', role: 'student', snapshot });
      const classroom = await post('/v1/rdb/rest/rpc/read_teacher_classroom',
        { p_student_id: studentId ?? null }, session.access_token);
      const tasks = await post('/v1/rdb/rest/rpc/list_my_reward_tasks', {}, session.access_token);
      return send(response, 200, { status: 'ok', role: 'teacher', classroom, tasks, token: session.access_token });
    } catch (error) {
      if (error instanceof PreviewError && error.status === 403) {
        return send(response, 403, { status: 'classroom_access_denied' });
      }
      if (error instanceof PreviewError && error.status === 401) return send(response, 401, { status: 'login_required' });
      if (error instanceof PreviewError && error.status === 400) return send(response, 400, { status: 'award_unavailable' });
      console.error(error instanceof PreviewError ? error.message : 'Preview request failed');
      return send(response, 502, { status: 'temporarily_unavailable' });
    }
  }).listen(port, '127.0.0.1', () => console.log(`CloudBase student preview: ${origin}`));
}

class PreviewError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function makeAudit(ip, origin) {
  const secret = process.env.PET_LOGIN_AUDIT_SECRET;
  if (!secret || !ip) return undefined;
  const issuedAt = Date.now();
  const signature = createHmac('sha256', secret).update(JSON.stringify([issuedAt, ip, origin])).digest('hex');
  return { issuedAt, ip, origin, signature };
}

function invoke(login) {
  return runCli('--invoke', login, reply => JSON.parse(reply.data.RetMsg));
}

function runCli(command, input, parse) {
  return new Promise((resolve, reject) => {
    const childEnv = { ...process.env };
    delete childEnv.PET_LOGIN_AUDIT_SECRET;
    const child = spawn(process.execPath, [__filename, command], {
      windowsHide: true, timeout: 20000, stdio: ['pipe', 'pipe', 'pipe'], env: childEnv
    });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', data => { output += data; });
    child.stderr.resume();
    child.stdin.on('error', reject);
    child.on('error', reject);
    child.on('close', code => {
      try {
        if (code) throw new Error('Cloud function invocation failed');
        resolve(parse(JSON.parse(output)));
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(JSON.stringify(input));
  });
}

async function post(route, body, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const result = await fetch(gateway + route, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(8000)
  });
  if (!result.ok) {
    const issue = await result.json().catch(() => ({}));
    const code = typeof issue.code === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(issue.code) ? ` (${issue.code})` : '';
    throw new PreviewError(`${route} returned HTTP ${result.status}${code}`, result.status);
  }
  return result.json();
}
