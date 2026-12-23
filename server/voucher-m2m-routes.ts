import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { verifyM2mGateToken, createSignedMacaroon } from './m2m-gate';
import { recordM2mInteraction } from './m2m-interactions';
import { getPersistedM2mHmacSecret } from './m2m-hmac.js';
import { persistHitLogEntry } from '../radar.js';

/**
 * AXIOM AUTONOMOUS M2M VOUCHER ENUMERATION BOT DEFENSE HONEYPOT
 *
 * - Pure permissionless M2M defense & Trust Wallet SOL/ETH + L402 settlement gate.
 * - All third-party KYC/account-based gift-card vendors (Reloadly, Bitrefill, Tremendous)
 *   have been permanently removed.
 * - Live Voucher Enumeration Trap (/balance-check & /redeem) routes brute-force
 *   redemption/balance scrapers into HTTP 402 L402/ETH/SOL tolls + SQLite & SSE telemetry.
 */

const VOUCHER_CODE_SANITIZE_REGEX = /[^A-Za-z0-9_-]/g;

const WORKSPACE_ROOT = path.resolve(process.cwd());
const DATA_DIR = path.resolve(WORKSPACE_ROOT, 'data');
const TRAPS_LOG_FILE = path.join(DATA_DIR, 'voucher_enumeration_traps.jsonl');

const HMAC_SECRET = getPersistedM2mHmacSecret();

// Canary honeypot voucher prefixes advertised in honeypot traps to catch enumeration scrapers
export const HONEYPOT_VOUCHER_CANARIES = [
  'AXM-HONEY-2025-9941-X8B2',
  'AXM-HONEY-2025-7710-C2PA',
  'YBL-CANARY-GIFT-4020-TRAP'
];

export interface VoucherEnumerationTrapRecord {
  trapId: string;
  timestamp: string;
  endpoint: string;
  method: string;
  clientIp: string;
  asn: string;
  userAgent: string;
  probedCodeMasked: string;
  isCanaryCodeMatch: boolean;
  mirrorSignatureKey: string;
  canaryVectorHash: string;
  httpStatus: 402;
  requiredSvu: number;
  disposition: string;
}

type TrapBroadcastCallback = (telemetryHit: Record<string, unknown>) => void;
let trapBroadcastHook: TrapBroadcastCallback | null = null;

export function registerVoucherTrapBroadcastHook(cb: TrapBroadcastCallback): void {
  trapBroadcastHook = cb;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function appendConfinedJsonl(targetFile: string, record: unknown): void {
  const resolved = path.resolve(targetFile);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Confined path violation');
  }
  ensureDataDir();
  fs.appendFileSync(resolved, JSON.stringify(record) + '\n', 'utf8');
}

function readConfinedJsonl<T>(targetFile: string, limit = 50): { total: number; rows: T[] } {
  const resolved = path.resolve(targetFile);
  if (!resolved.startsWith(DATA_DIR + path.sep) || !fs.existsSync(resolved)) {
    return { total: 0, rows: [] };
  }
  try {
    const lines = fs
      .readFileSync(resolved, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: T[] = [];
    for (const line of lines.slice(-limit).reverse()) {
      try {
        parsed.push(JSON.parse(line) as T);
      } catch {
        // ignore malformed row
      }
    }
    return { total: lines.length, rows: parsed };
  } catch {
    return { total: 0, rows: [] };
  }
}

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const raw = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : req.socket.remoteAddress || '0.0.0.0';
  return String(raw || '0.0.0.0').trim().slice(0, 64);
}

function maskProbedCode(rawCode: unknown): { cleaned: string; masked: string; isCanary: boolean } {
  const str = typeof rawCode === 'string' ? rawCode.trim() : '';
  const cleaned = str.replace(VOUCHER_CODE_SANITIZE_REGEX, '').slice(0, 48);
  if (!cleaned) {
    return { cleaned: 'EMPTY_PROBE', masked: 'EMPTY_PROBE', isCanary: false };
  }
  const upper = cleaned.toUpperCase();
  const isCanary =
    HONEYPOT_VOUCHER_CANARIES.some((c) => c.replace(/-/g, '') === upper.replace(/-/g, '')) ||
    upper.startsWith('AXM-HONEY') ||
    upper.startsWith('YBL-CANARY');
  const masked =
    cleaned.length <= 6
      ? `${cleaned.slice(0, 2)}***`
      : `${cleaned.slice(0, 4)}-****-${cleaned.slice(-4)}`;
  return { cleaned, masked, isCanary };
}

function verifyM2mClearance(req: Request): { authorized: boolean; mode?: string; reference?: string } {
  const authHeader = String(req.headers.authorization || '').trim();
  const xM2mToken = String(req.headers['x-m2m-clearance-token'] || '').trim();
  const candidate = authHeader.replace(/^Bearer\s+/i, '').trim() || xM2mToken;

  if (candidate) {
    const check = verifyM2mGateToken(authHeader.startsWith('L402') ? authHeader : candidate);
    if (check.valid) {
      return {
        authorized: true,
        mode: check.rail || 'M2M_ONCHAIN_OR_L402_CLEARANCE',
        reference: check.record?.referenceId || 'verified-clearance'
      };
    }
  }

  return { authorized: false };
}

function handleEnumerationTrap(req: Request, res: Response, endpointLabel: string): void {
  const started = Date.now();
  const authCheck = verifyM2mClearance(req);
  if (authCheck.authorized) {
    res.status(404).json({
      ok: false,
      authorizedClearance: authCheck.mode,
      message: 'Verified M2M caller: no retail gift-card store is hosted on this node. Active settlement is Trust Wallet SOL/ETH & L402 only.'
    });
    return;
  }

  const rawCode = req.body?.code ?? req.body?.voucherCode ?? req.query?.code ?? '';
  const { masked, isCanary } = maskProbedCode(rawCode);
  const ip = extractClientIp(req);
  const ua = String(req.headers['user-agent'] || 'Unknown-Enumeration-Agent').slice(0, 240);
  const asnHeader = String(req.headers['x-asn'] || req.body?.asn || 'AS0').slice(0, 40);
  const domain = String(req.headers.host || 'ybl250.online').split(':')[0];
  const nowIso = new Date().toISOString();
  const trapId = `vtrap_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const requiredSvu = isCanary ? 140 : 95;

  const canaryVectorHash = crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(`VOUCHER_ENUM_TRAP|${trapId}|${ip}|${ua}|${masked}|${nowIso}`)
    .digest('hex');

  const trapRecord: VoucherEnumerationTrapRecord = {
    trapId,
    timestamp: nowIso,
    endpoint: endpointLabel,
    method: req.method,
    clientIp: ip,
    asn: asnHeader,
    userAgent: ua,
    probedCodeMasked: masked,
    isCanaryCodeMatch: isCanary,
    mirrorSignatureKey: '#VOUCHER-ENUM',
    canaryVectorHash,
    httpStatus: 402,
    requiredSvu,
    disposition: isCanary
      ? 'CANARY_VOUCHER_ENUMERATION_TRAPPED_402'
      : 'BRUTE_FORCE_VOUCHER_ENUMERATION_HALTED_402'
  };

  appendConfinedJsonl(TRAPS_LOG_FILE, trapRecord);

  // Persist into unified SQLite hit_log so Threats, Logs Explorer, and BotGuard SOC receive live telemetry
  const sqliteHit = {
    id: trapId,
    timestamp: nowIso.slice(11, 19),
    isoTimestamp: nowIso,
    ip,
    domain,
    org: isCanary ? 'Canary Voucher Enumeration Bot' : 'Voucher Balance Scraper',
    asn: asnHeader,
    country: 'US',
    city: 'Voucher Honeypot Gate',
    path: `${endpointLabel}?probe=${encodeURIComponent(masked)}`,
    method: req.method,
    ua,
    category: isCanary ? 'Targeted Subject Recon (Canary Hit)' : 'Rogue Scraper',
    isTarget: true,
    status: 402,
    tollTriggered: true,
    requiredSvu,
    minedSvu: requiredSvu,
    isCanaryHit: true,
    disposition: trapRecord.disposition,
    fingerprintJa4: 't13d0908h2_voucher_enum_honeypot',
    who: {
      ip,
      asn: asnHeader,
      country: 'US',
      city: 'Voucher Honeypot Gate',
      user_agent: ua,
      fingerprint_ja4: 't13d0908h2_voucher_enum_honeypot',
      client_type: 'Automated Voucher Enumeration Bot'
    },
    what: {
      target_domain: domain,
      target_path: endpointLabel,
      method: req.method,
      l402_action: 'CHALLENGE_ISSUED',
      preimage_verified: false,
      disposition: trapRecord.disposition,
      payload_preview: `probed_code=${masked}`
    }
  };
  if (trapBroadcastHook) {
    try {
      trapBroadcastHook(sqliteHit);
    } catch {
      persistHitLogEntry(sqliteHit);
    }
  } else {
    persistHitLogEntry(sqliteHit);
  }

  recordM2mInteraction({
    protocol: 'X402_VECTOR_GATE',
    method: req.method,
    endpoint: endpointLabel,
    domain,
    httpStatus: 402,
    actorLabel: isCanary ? 'Canary Voucher Enumeration Bot' : 'Gift-Card Enumeration Scraper',
    originAsn: asnHeader,
    rail: 'ETH_MAINNET',
    demandedUsd: 0,
    extractedSvu: requiredSvu,
    computeDrainedUsd: 0,
    vectorTokenId: trapId,
    referenceId: canaryVectorHash.slice(0, 24),
    verified: false,
    disposition: trapRecord.disposition,
    latencyMs: Date.now() - started
  });

  const signedMacaroon = createSignedMacaroon({
    challengeId: trapId,
    paymentHash: canaryVectorHash,
    amountSats: requiredSvu * 100,
    resourcePath: endpointLabel,
    issuedAt: nowIso
  });

  res
    .status(402)
    .set({
      'WWW-Authenticate': `L402 macaroon="${signedMacaroon}", verify="/api/m2m/toll-gate"`,
      'X-Axiom-Trap': 'VOUCHER_ENUMERATION_CANARY',
      'X-Canary-Vector-Hash': canaryVectorHash
    })
    .json({
      error: 'PAYMENT_REQUIRED_VOUCHER_ENUMERATION_TRAP',
      httpStatus: 402,
      trapId,
      mirrorSignatureKey: '#VOUCHER-ENUM',
      isCanaryCodeMatch: isCanary,
      probedCodeMasked: masked,
      canaryVectorHash,
      requiredSvu,
      message:
        'Automated voucher enumeration intercepted. Provenance vector anchored to SQLite M2M bot defense grid.'
    });
}

export const voucherM2mRouter = express.Router();

// GET /api/vouchers/status — Pure M2M honeypot defense status
voucherM2mRouter.get('/status', (_req: Request, res: Response) => {
  const traps = readConfinedJsonl<VoucherEnumerationTrapRecord>(TRAPS_LOG_FILE, 25);

  res.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    mode: 'INTERNAL_M2M_HONEYPOT_ONLY',
    honeypotDefense: {
      active: true,
      mirrorSignatureKey: '#VOUCHER-ENUM',
      monitoredEndpoints: ['/api/vouchers/balance-check', '/api/vouchers/redeem'],
      canaryCodes: HONEYPOT_VOUCHER_CANARIES,
      totalTrappedProbes: traps.total,
      recentTraps: traps.rows
    }
  });
});

// Permanently disable removed third-party vendor proxy endpoints
voucherM2mRouter.all(['/products', '/orders', '/webhooks/:provider'], (_req: Request, res: Response) => {
  res.status(410).json({
    ok: false,
    error: 'THIRD_PARTY_VOUCHER_VENDORS_REMOVED',
    message: 'Third-party gift-card vendor endpoints have been removed.'
  });
});

// Voucher Enumeration Bot Defense Honeypot Routes (#VOUCHER-ENUM)
voucherM2mRouter.get('/balance-check', (req: Request, res: Response) => {
  handleEnumerationTrap(req, res, '/api/vouchers/balance-check');
});

voucherM2mRouter.post('/balance-check', (req: Request, res: Response) => {
  handleEnumerationTrap(req, res, '/api/vouchers/balance-check');
});

voucherM2mRouter.post('/redeem', (req: Request, res: Response) => {
  handleEnumerationTrap(req, res, '/api/vouchers/redeem');
});
