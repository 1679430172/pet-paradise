const { createHash } = require('node:crypto');

const PROFILE_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function createPetLogin({ sdk, credentials, authenticate, environmentId }) {
  if (!environmentId || credentials?.env_id !== environmentId ||
      !credentials.private_key_id || !credentials.private_key) {
    throw new Error('Invalid CloudBase signing configuration');
  }
  const auth = sdk.init({ env: environmentId, credentials }).auth();

  return async function login(input) {
    const username = typeof input?.username === 'string' ? input.username.trim() : '';
    const password = input?.password;
    const teacherId = input?.teacherId ?? null;
    if (!username || username.length > 256 || typeof password !== 'string' ||
        !password || password.length > 1024 ||
        (teacherId !== null && (typeof teacherId !== 'string' || !PROFILE_ID.test(teacherId)))) {
      return { status: 'invalid_credentials' };
    }

    const passwordHash = createHash('sha256').update(password + 'pet-paradise-salt').digest('hex');
    const profiles = await authenticate({ username, passwordHash, teacherId, audit: input.audit });
    if (!Array.isArray(profiles)) throw new Error('Unexpected account lookup result');
    if (profiles.length > 1) return { status: 'class_required' };
    if (!profiles.length) return { status: 'invalid_credentials' };

    const profile = profiles[0];
    if (!PROFILE_ID.test(profile?.id ?? '') || !['teacher', 'student'].includes(profile.role)) {
      throw new Error('Unexpected account identity');
    }
    if (profile.is_admin && profile.role !== 'teacher') throw new Error('Unexpected administrator identity');
    // CloudBase custom IDs allow 32 characters. The hex encoding preserves the UUID bijectively.
    const customId = profile.id.replaceAll('-', '').toLowerCase();
    const ticket = await auth.createTicket(customId);
    return { status: 'ok', ticket, role: profile.is_admin ? 'admin' : profile.role };
  };
}

module.exports = { createPetLogin };
