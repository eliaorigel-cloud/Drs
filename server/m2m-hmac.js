const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SECRET_FILE = path.join(DATA_DIR, '.m2m_hmac_secret');

let cachedSecret = null;

/**
 * Returns the persistent M2M / x402 HMAC signing secret.
 * Precedence:
 * 1. Environment variable (M2M_HMAC_SECRET / DRS_INTERNAL_HMAC_SECRET)
 * 2. Persisted key at data/.m2m_hmac_secret
 * 3. Newly generated 256-bit random hex key persisted atomically to data/.m2m_hmac_secret
 */
function getPersistedM2mHmacSecret() {
  const envSecret = String(
    process.env.M2M_HMAC_SECRET ||
      process.env.DRS_INTERNAL_HMAC_SECRET ||
      ''
  ).trim();

  if (envSecret.length >= 16) {
    cachedSecret = envSecret;
    return envSecret;
  }

  if (cachedSecret) {
    return cachedSecret;
  }

  try {
    if (fs.existsSync(SECRET_FILE)) {
      const diskSecret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{32,128}$/.test(diskSecret) || diskSecret.length >= 24) {
        cachedSecret = diskSecret;
        return diskSecret;
      }
    }
  } catch (err) {
    console.error('[M2M-HMAC] Failed reading persisted secret:', err && err.message ? err.message : err);
  }

  const generated = crypto.randomBytes(32).toString('hex');
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${SECRET_FILE}.tmp`;
    fs.writeFileSync(tmp, `${generated}\n`, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, SECRET_FILE);
  } catch (err) {
    console.error('[M2M-HMAC] Failed persisting secret to disk:', err && err.message ? err.message : err);
  }

  cachedSecret = generated;
  return generated;
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!normA || normA.length !== normB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(normA, 'utf8'), Buffer.from(normB, 'utf8'));
  } catch {
    return false;
  }
}

function signInternalRequest(method, requestPath, timestampMs) {
  const secret = getPersistedM2mHmacSecret();
  const ts = String(timestampMs || Date.now());
  const payload = `${String(method || 'GET').toUpperCase()}:${String(requestPath || '/')}:${ts}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${ts}.${sig}`;
}

/**
 * Verifies Tier 0 X-DRS-Internal-Auth HMAC header.
 * Supports formats:
 *   "<timestampMs>.<hmacHex>" (verified against METHOD:PATH:timestampMs within 5 min drift)
 *   or raw "<hmacHex>" (verified against constant "DRS-INTERNAL-HEALTH-CHECK" or METHOD:PATH)
 */
function verifyInternalAuthHeader(req) {
  const rawHeader = String(req?.headers?.['x-drs-internal-auth'] || '').trim();
  if (!rawHeader) {
    return { valid: false, reason: 'NO_INTERNAL_AUTH_HEADER' };
  }

  const secret = getPersistedM2mHmacSecret();
  const method = String(req.method || 'GET').toUpperCase();
  const reqPath = String(req.originalUrl || req.url || req.path || '/').split('?')[0];

  if (rawHeader.includes('.')) {
    const parts = rawHeader.split('.');
    if (parts.length !== 2) return { valid: false, reason: 'MALFORMED_INTERNAL_HMAC' };
    const [tsRaw, sigHex] = parts;
    const tsNum = Number(tsRaw);
    if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 300_000) {
      return { valid: false, reason: 'INTERNAL_HMAC_EXPIRED' };
    }
    const expected = crypto.createHmac('sha256', secret).update(`${method}:${reqPath}:${tsRaw}`).digest('hex');
    if (timingSafeHexEqual(sigHex, expected)) {
      return { valid: true, method: 'X_DRS_INTERNAL_HMAC_TS' };
    }
    return { valid: false, reason: 'INVALID_INTERNAL_HMAC' };
  }

  // Fallback check: raw HMAC over static self-health message or METHOD:PATH
  const expectedPathSig = crypto.createHmac('sha256', secret).update(`${method}:${reqPath}`).digest('hex');
  const expectedStaticSig = crypto.createHmac('sha256', secret).update('DRS-INTERNAL-AUTH').digest('hex');
  if (timingSafeHexEqual(rawHeader, expectedPathSig) || timingSafeHexEqual(rawHeader, expectedStaticSig)) {
    return { valid: true, method: 'X_DRS_INTERNAL_HMAC' };
  }

  return { valid: false, reason: 'INVALID_INTERNAL_HMAC' };
}

function signVectorTokenId(tokenId, svuAmount, domain) {
  const secret = getPersistedM2mHmacSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`VECTOR_TOKEN:${tokenId}:${Number(svuAmount || 0).toFixed(1)}:${domain || 'ybl250.online'}`)
    .digest('hex')
    .slice(0, 24);
}

function verifyVectorTokenSignature(tokenId, sigHex, svuAmount, domain) {
  if (!tokenId || !sigHex) return false;
  const expected = signVectorTokenId(tokenId, svuAmount, domain);
  return timingSafeHexEqual(sigHex, expected);
}

module.exports = {
  SECRET_FILE,
  getPersistedM2mHmacSecret,
  timingSafeHexEqual,
  signInternalRequest,
  verifyInternalAuthHeader,
  signVectorTokenId,
  verifyVectorTokenSignature
};
