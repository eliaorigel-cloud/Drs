import crypto from 'crypto';
import { getPersistedM2mHmacSecret } from './m2m-hmac.js';

/**
 * LEAN M2M ACCESS GATE (HMAC MACAROON VERIFIER)
 * Self-contained M2M protocol challenge/clearance utility with zero wallet balances,
 * zero crypto recovery logic, and zero external payout dependencies.
 */

const HMAC_SECRET = getPersistedM2mHmacSecret();

export interface MacaroonPayload {
  challengeId: string;
  paymentHash: string;
  amountSats: number;
  resourcePath: string;
  issuedAt: string;
}

export function createSignedMacaroon(payload: MacaroonPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', HMAC_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedMacaroon(macaroon: string): {
  valid: boolean;
  payload?: MacaroonPayload;
} {
  const parts = String(macaroon || '').trim().split('.');
  if (parts.length !== 2) return { valid: false };
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', HMAC_SECRET).update(encoded).digest('base64url');
  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { valid: false };
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as MacaroonPayload;
    return { valid: true, payload };
  } catch {
    return { valid: false };
  }
}

export function verifyM2mGateToken(rawToken: string): {
  valid: boolean;
  rail?: string;
  record?: { referenceId: string };
} {
  const trimmed = String(rawToken || '').trim();
  if (!trimmed) return { valid: false };

  // Support standard L402 <macaroon>:<preimage> format
  const l402Match = trimmed.match(/^L402\s+([^:\s]+):([0-9a-fA-F]{64})$/i);
  if (l402Match) {
    const [, macaroon, preimageHex] = l402Match;
    const macCheck = verifySignedMacaroon(macaroon);
    if (!macCheck.valid || !macCheck.payload) return { valid: false };
    const hashHex = crypto.createHash('sha256').update(Buffer.from(preimageHex, 'hex')).digest('hex');
    if (hashHex.toLowerCase() === macCheck.payload.paymentHash.toLowerCase()) {
      return {
        valid: true,
        rail: 'M2M_HMAC_GATE',
        record: { referenceId: macCheck.payload.challengeId }
      };
    }
  }

  return { valid: false };
}

export function getM2mGateChallenge(svuCost: number = 45, resourcePath: string = '/api/m2m/gate') {
  const challengeId = `m2m_gate_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const paymentHash = crypto.createHash('sha256').update(`${challengeId}|${resourcePath}`).digest('hex');
  const issuedAt = new Date().toISOString();
  const macaroon = createSignedMacaroon({
    challengeId,
    paymentHash,
    amountSats: Math.max(100, Math.round(svuCost * 100)),
    resourcePath,
    issuedAt
  });
  return {
    challengeId,
    paymentHash,
    requiredSvu: svuCost,
    macaroon,
    wwwAuthenticate: `L402 macaroon="${macaroon}", verify="/api/m2m/toll-gate"`
  };
}
