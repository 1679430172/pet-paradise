const sdk = require('@cloudbase/node-sdk');
const { createHash, createHmac, timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');
const { createPetLogin } = require('./pet-login.cjs');

const environmentId = process.env.PET_CLOUDBASE_ENV || 'foolish-hummingbird-d2bl08f4f601';
if (!/^[a-z0-9-]+$/.test(environmentId)) throw new Error('Invalid CloudBase environment');
const gateway = `https://${environmentId}.api.tcloudbasegateway.com`;
const serviceIdentity = 'pet_login_internal_service_v1';

let login;
let callDatabase;

function verifyAudit(audit) {
  const secret = process.env.PET_LOGIN_AUDIT_SECRET;
  if (!secret || !audit || !Number.isSafeInteger(audit.issuedAt) || Math.abs(Date.now() - audit.issuedAt) > 60_000 ||
      typeof audit.ip !== 'string' || !isIP(audit.ip) ||
      !['http://127.0.0.1:4317', 'http://127.0.0.1:5177'].includes(audit.origin) ||
      typeof audit.signature !== 'string' || !/^[a-f0-9]{64}$/.test(audit.signature)) return undefined;
  const expected = createHmac('sha256', secret).update(JSON.stringify([audit.issuedAt, audit.ip, audit.origin])).digest();
  if (timingSafeEqual(expected, Buffer.from(audit.signature, 'hex'))) return audit;
}

function createAuthenticationClient(credentials) {
  const auth = sdk.init({ env: environmentId, credentials }).auth();
  let session;

  async function request(path, options, audit) {
    const signal = AbortSignal.timeout(2300);
    if (!session || session.expiresAt <= Date.now()) {
      const ticket = await auth.createTicket(serviceIdentity);
      const response = await fetch(`${gateway}/auth/v1/signin/custom`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider_id: 'custom', ticket }),
        signal
      });
      if (!response.ok) throw new Error('CloudBase service sign-in failed');
      const result = await response.json();
      if (typeof result.access_token !== 'string' || result.access_token.length === 0) {
        throw new Error('CloudBase service access token missing');
      }
      session = { token: result.access_token, expiresAt: Date.now() + 10 * 60_000 };
    }

    const headers = { 'content-type': 'application/json', authorization: `Bearer ${session.token}` };
    if (audit) {
      headers['x-pet-login-proxy-secret'] = process.env.PET_LOGIN_AUDIT_SECRET;
      headers['x-pet-login-client-ip'] = audit.ip;
      headers['x-pet-login-origin'] = audit.origin;
    }
    const response = await fetch(gateway + path, { ...options, headers, signal: AbortSignal.timeout(8000) });
    if (response.status === 401) session = undefined;
    return response;
  }
  const call = async (operation, body, audit) => {
    const response = await request('/v1/rdb/rest/rpc/' + operation, { method: 'POST', body: JSON.stringify(body) }, audit);
    if (!response.ok) throw new Error('CloudBase login verification failed');
    return response.json();
  };
  call.removePhoto = async path => request('/v1/storages/object/pet-checkins/' + path, { method: 'DELETE' });
  return call;
}

function configure() {
  if (login) return;
  if (!process.env.PET_LOGIN_SIGNING_KEY_BASE64) throw new Error('Login signing key is missing');
  const credentials = JSON.parse(Buffer.from(process.env.PET_LOGIN_SIGNING_KEY_BASE64, 'base64').toString('utf8').replace(/^\uFEFF/, ''));
  callDatabase = createAuthenticationClient(credentials);
  login = createPetLogin({
    sdk, credentials, environmentId,
    authenticate: ({ username, passwordHash, teacherId, audit }) => callDatabase('authenticate_pet_user', {
      p_username: username, p_password_hash: passwordHash, p_teacher_id: teacherId,
    }, audit)
  });
}

exports.registration = async function registration() {
  configure();
  return callDatabase('read_pet_registration_bootstrap', {});
};

exports.registerStudent = async function registerStudent(username, password, teacherId) {
  if (typeof password !== 'string' || password.length < 4 || password.length > 200 ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(teacherId || '')) return 'invalid_registration';
  configure();
  const passwordHash = createHash('sha256').update(password + 'pet-paradise-salt').digest('hex');
  return callDatabase('register_pet_student', { p_username: username, p_password_hash: passwordHash, p_teacher_id: teacherId });
};

exports.cleanExpiredCheckinPhotos = async function cleanExpiredCheckinPhotos() {
  configure();
  const rows = await callDatabase('list_expired_pet_checkin_photos', {});
  const complete = [];
  for (const row of rows) {
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(row.object_path)) continue;
    try {
      if (row.object_exists) {
        const response = await callDatabase.removePhoto(row.object_path);
        if (!response.ok && response.status !== 404) continue;
      }
      complete.push(row.id);
    } catch {
      // Leave failed objects for the next run.
    }
  }
  if (complete.length) await callDatabase('finish_pet_checkin_photo_cleanup', { p_ids: complete });
};

exports.main = async function main(event) {
  try {
    configure();
    return await login({ ...event, audit: verifyAudit(event?.audit) });
  } catch {
    return { status: 'temporarily_unavailable' };
  }
};
