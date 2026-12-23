import express, { Request, Response, Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * PARTNERFLOW HASH-CHAINED APPEND-ONLY LEDGER (./data/partnerflow-ledger.jsonl)
 *
 * Exact SHA-256 verification invariant:
 *   const { eventHash, anchoredTx, ...body } = rec;
 *   sha256(JSON.stringify(body)) === rec.eventHash
 *   rec.prevHash === previousRec.eventHash (or '0'.repeat(64) for genesis)
 */

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const PARTNERFLOW_LEDGER_PATH = path.resolve(DATA_DIR, 'partnerflow-ledger.jsonl');
if (!PARTNERFLOW_LEDGER_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid PartnerFlow ledger path boundary');
}

const GENESIS_PREV_HASH = '0'.repeat(64);
const ETH_TX_RE = /^0x[a-fA-F0-9]{64}$/;
const SOL_TX_RE = /^[1-9A-HJ-NP-Za-km-z]{80,92}$/;

export type PartnerflowEventType =
  | 'LEDGER_GENESIS'
  | 'CHAIN_ANCHOR_IMPORTED'
  | 'SVU_NOVELTY_MINTED'
  | 'SPOOF_CANARY_ENGAGED'
  | 'X402_TOLL_CHALLENGE'
  | 'POW_PROOF_VERIFIED'
  | 'M2M_PAYMENT_SETTLED'
  | 'LICENSING_TERMS_ACCEPTED'
  | 'CLOUDFLARE_EDGE_BEACON'
  | 'PHASE1_WAF_LOCK'
  | 'LEDGER_CHECKPOINT';

export interface PartnerflowLedgerRecord {
  seq: number;
  eventId: string;
  type: PartnerflowEventType;
  timestamp: string;
  domain: string;
  prevHash: string;
  payload: Record<string, unknown>;
  eventHash: string;
  anchoredTx?: string;
}

export interface PartnerflowVerificationReport {
  ok: boolean;
  exists: boolean;
  ledgerFile: string;
  totalEvents: number;
  byType: Record<string, number>;
  chainIntegrityErrors: number;
  verified: boolean;
  headHash: string;
  latestEvent: PartnerflowLedgerRecord | null;
  recentEvents: PartnerflowLedgerRecord[];
}

function sanitizeStr(input: unknown, maxLen = 160): string {
  return String(input ?? '')
    .replace(/[\r\n\t\0]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizePayload(obj: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  const entries = Object.entries(obj || {}).slice(0, 24);
  for (const [k, v] of entries) {
    const key = sanitizeStr(k, 48);
    if (!key) continue;
    if (v === null || typeof v === 'boolean' || typeof v === 'number') {
      clean[key] = v;
    } else if (typeof v === 'string') {
      clean[key] = sanitizeStr(v, 240);
    } else if (Array.isArray(v)) {
      clean[key] = v.slice(0, 12).map((item) =>
        typeof item === 'string'
          ? sanitizeStr(item, 140)
          : typeof item === 'number' || typeof item === 'boolean' || item === null
          ? item
          : sanitizeStr(JSON.stringify(item), 140)
      );
    } else if (typeof v === 'object') {
      clean[key] = sanitizeStr(JSON.stringify(v), 240);
    }
  }
  return clean;
}

let cachedSeq = 0;
let cachedHeadHash = GENESIS_PREV_HASH;
let initialized = false;

function readChainTailFromDisk(): { seq: number; headHash: string } {
  if (!fs.existsSync(PARTNERFLOW_LEDGER_PATH)) {
    return { seq: 0, headHash: GENESIS_PREV_HASH };
  }
  try {
    const raw = fs.readFileSync(PARTNERFLOW_LEDGER_PATH, 'utf8').trim();
    if (!raw) return { seq: 0, headHash: GENESIS_PREV_HASH };
    const lines = raw.split('\n').filter(Boolean);
    const lastLine = lines[lines.length - 1];
    const parsed = JSON.parse(lastLine) as Partial<PartnerflowLedgerRecord>;
    return {
      seq: typeof parsed.seq === 'number' ? parsed.seq : lines.length,
      headHash: typeof parsed.eventHash === 'string' && parsed.eventHash.length === 64 ? parsed.eventHash : GENESIS_PREV_HASH
    };
  } catch {
    return { seq: 0, headHash: GENESIS_PREV_HASH };
  }
}

export function appendPartnerflowEvent(params: {
  type: PartnerflowEventType;
  domain?: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
  anchoredTx?: string;
}): PartnerflowLedgerRecord {
  if (!initialized) {
    ensurePartnerflowLedgerInitialized();
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const nextSeq = cachedSeq + 1;
  const body = {
    seq: nextSeq,
    eventId: `pf_${crypto.randomBytes(6).toString('hex')}`,
    type: params.type,
    timestamp: params.timestamp || new Date().toISOString(),
    domain: sanitizeStr(params.domain || 'drsdairfna.online', 96).toLowerCase(),
    prevHash: cachedHeadHash,
    payload: sanitizePayload(params.payload || {})
  };

  const eventHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const trimmedTx = params.anchoredTx ? sanitizeStr(params.anchoredTx, 128) : '';
  const record: PartnerflowLedgerRecord = trimmedTx
    ? { ...body, eventHash, anchoredTx: trimmedTx }
    : { ...body, eventHash };

  fs.appendFileSync(PARTNERFLOW_LEDGER_PATH, `${JSON.stringify(record)}\n`, 'utf8');
  cachedSeq = nextSeq;
  cachedHeadHash = eventHash;
  return record;
}

/**
 * Bootstraps ./data/partnerflow-ledger.jsonl once from verified existing ledger state
 * if the file does not exist yet, preserving strict SHA-256 hash-chain continuity.
 */
export function ensurePartnerflowLedgerInitialized(): void {
  if (initialized) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const existing = readChainTailFromDisk();
  cachedSeq = existing.seq;
  cachedHeadHash = existing.headHash;
  initialized = true;

  if (cachedSeq > 0) {
    return;
  }

  // 1. Genesis record
  appendPartnerflowEvent({
    type: 'LEDGER_GENESIS',
    domain: 'drsdairfna.online',
    payload: {
      system: 'Axiom Counter-Spoofing & x402 Perimeter',
      isni: '0000 0005 2901 4366',
      ethReceiver: '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05',
      solReceiver: '5hJCwTRzcY7wChfpdHppK36sz39tvdq6S19UYNZpmKCP',
      primaryDomain: 'drsdairfna.online'
    }
  });

  // 2. Import verified blockchain anchor snapshot if present
  const anchorsPath = path.resolve(DATA_DIR, 'intel_blockchain_anchors.jsonl');
  if (anchorsPath.startsWith(DATA_DIR + path.sep) && fs.existsSync(anchorsPath)) {
    try {
      const lines = fs.readFileSync(anchorsPath, 'utf8').trim().split('\n').filter(Boolean);
      for (const line of lines.slice(0, 10)) {
        const anchor = JSON.parse(line);
        appendPartnerflowEvent({
          type: 'CHAIN_ANCHOR_IMPORTED',
          domain: 'drsdairfna.online',
          timestamp: typeof anchor.sealedAt === 'string' ? anchor.sealedAt : undefined,
          payload: {
            packageId: anchor.packageId,
            merkleRoot: anchor.merkleRoot,
            bundleSha256: anchor.bundleSha256,
            ethereumBlockNumber: anchor.ethereumBlockNumber,
            solanaFinalizedSlot: anchor.solanaFinalizedSlot
          }
        });
      }
    } catch {
      // non-fatal bootstrap read
    }
  }

  // 3. Import existing verified Novelty SVU tokens & Spoof Canary incidents from bot_intelligence_engine.json
  const enginePath = path.resolve(DATA_DIR, 'bot_intelligence_engine.json');
  if (enginePath.startsWith(DATA_DIR + path.sep) && fs.existsSync(enginePath)) {
    try {
      const eng = JSON.parse(fs.readFileSync(enginePath, 'utf8'));
      const svuTokens = Array.isArray(eng.svuTokens) ? eng.svuTokens.slice(0, 50) : [];
      for (const tok of svuTokens) {
        appendPartnerflowEvent({
          type: 'SVU_NOVELTY_MINTED',
          domain: 'drsdairfna.online',
          timestamp: typeof tok.mintedAt === 'string' ? tok.mintedAt : undefined,
          payload: {
            tokenId: tok.tokenId,
            tokenClass: tok.tokenClass,
            rarity: tok.rarity,
            actorKey: tok.actorKey,
            family: tok.family,
            epoch: tok.epoch,
            svuChainHash: tok.chainHash
          }
        });
      }
      const incidents = Array.isArray(eng.spoofIncidents) ? eng.spoofIncidents.slice(-25) : [];
      for (const inc of incidents) {
        appendPartnerflowEvent({
          type: 'SPOOF_CANARY_ENGAGED',
          domain: typeof inc.vantagePoint === 'string' ? inc.vantagePoint : 'drsdairfna.online',
          timestamp: typeof inc.timestamp === 'string' ? inc.timestamp : undefined,
          payload: {
            incidentId: inc.incidentId,
            canaryId: inc.canaryId,
            tlsNetworkKey: inc.tlsNetworkKey,
            asn: inc.asn,
            path: inc.path,
            contradictions: inc.contradictions,
            spoofStrikes: inc.spoofStrikes,
            punitivePriceUsd: inc.punitivePriceUsd
          }
        });
      }
    } catch {
      // non-fatal bootstrap read
    }
  }
}

export function verifyPartnerflowLedger(): PartnerflowVerificationReport {
  ensurePartnerflowLedgerInitialized();

  if (!fs.existsSync(PARTNERFLOW_LEDGER_PATH)) {
    return {
      ok: true,
      exists: false,
      ledgerFile: './data/partnerflow-ledger.jsonl',
      totalEvents: 0,
      byType: {},
      chainIntegrityErrors: 0,
      verified: true,
      headHash: GENESIS_PREV_HASH,
      latestEvent: null,
      recentEvents: []
    };
  }

  const raw = fs.readFileSync(PARTNERFLOW_LEDGER_PATH, 'utf8').trim();
  const lines = raw ? raw.split('\n').filter(Boolean) : [];
  const byType: Record<string, number> = {};
  let prev = GENESIS_PREV_HASH;
  let broken = 0;
  let last: PartnerflowLedgerRecord | null = null;
  const recent: PartnerflowLedgerRecord[] = [];

  for (const line of lines) {
    try {
      const rec = JSON.parse(line) as PartnerflowLedgerRecord;
      byType[rec.type] = (byType[rec.type] || 0) + 1;
      const { eventHash, anchoredTx: _anchoredTx, ...body } = rec;
      const check = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
      if (rec.prevHash !== prev || check !== eventHash) {
        broken += 1;
      }
      prev = eventHash;
      last = rec;
      recent.push(rec);
      if (recent.length > 15) recent.shift();
    } catch {
      broken += 1;
    }
  }

  return {
    ok: true,
    exists: true,
    ledgerFile: './data/partnerflow-ledger.jsonl',
    totalEvents: lines.length,
    byType,
    chainIntegrityErrors: broken,
    verified: broken === 0,
    headHash: prev,
    latestEvent: last,
    recentEvents: recent.reverse()
  };
}

// ============================================================================
// EXPRESS ROUTER: LIVE STATUS, INTEGRITY VERIFIER, CHECKPOINT & DOWNLOAD
// ============================================================================
export const partnerflowLedgerRouter: Router = express.Router();

partnerflowLedgerRouter.get('/api/ledger/partnerflow/status', (_req: Request, res: Response) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.json(verifyPartnerflowLedger());
});

partnerflowLedgerRouter.get('/api/ledger/partnerflow/download', (_req: Request, res: Response) => {
  ensurePartnerflowLedgerInitialized();
  if (!fs.existsSync(PARTNERFLOW_LEDGER_PATH)) {
    res.status(404).json({ ok: false, error: 'LEDGER_NOT_FOUND' });
    return;
  }
  const content = fs.readFileSync(PARTNERFLOW_LEDGER_PATH, 'utf8');
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="partnerflow-ledger.jsonl"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(content);
});

partnerflowLedgerRouter.post('/api/ledger/partnerflow/checkpoint', (req: Request, res: Response) => {
  const note = sanitizeStr(req.body?.note || 'Manual operator integrity checkpoint', 180);
  const domain = sanitizeStr(req.body?.domain || 'drsdairfna.online', 96).toLowerCase();
  const rawTx = sanitizeStr(req.body?.anchoredTx || '', 128);

  if (rawTx && !ETH_TX_RE.test(rawTx) && !SOL_TX_RE.test(rawTx)) {
    res.status(400).json({
      ok: false,
      error: 'INVALID_ANCHORED_TX_FORMAT',
      message: 'anchoredTx must be a valid Ethereum 0x transaction hash or Solana Base58 signature.'
    });
    return;
  }

  const before = verifyPartnerflowLedger();
  const sealed = appendPartnerflowEvent({
    type: 'LEDGER_CHECKPOINT',
    domain,
    anchoredTx: rawTx || undefined,
    payload: {
      note,
      eventsBeforeCheckpoint: before.totalEvents,
      priorHeadHash: before.headHash,
      priorIntegrityErrors: before.chainIntegrityErrors
    }
  });

  res.json({
    ok: true,
    checkpoint: sealed,
    report: verifyPartnerflowLedger()
  });
});
