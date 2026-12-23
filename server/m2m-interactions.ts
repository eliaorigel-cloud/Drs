import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { isSyntheticOrInternalTelemetry } from './telemetry-isolation';

export type M2mInteractionProtocol =
  | 'X402_VECTOR_GATE'
  | 'L402_MACAROON_CHALLENGE'
  | 'SOLANA_MAINNET_PREFLIGHT'
  | 'ETH_SOL_SETTLEMENT_VERIFY'
  | 'VECTOR_TOKEN_CLEARANCE'
  | 'TARPIT_COMPUTE_DRAIN'
  | 'ORIGIN_BEACON_CARRIER';

export interface M2mInteractionRecord {
  interactionId: string;
  timestamp: string;
  protocol: M2mInteractionProtocol;
  method: string;
  endpoint: string;
  domain: string;
  httpStatus: number;
  actorLabel: string;
  originAsn: string;
  rail: 'ETH_MAINNET' | 'SOL_MAINNET' | 'L402_LIGHTNING' | 'VECTOR_TOKEN_SVU' | 'ORIGIN_BEACON';
  demandedUsd: number;
  extractedSvu: number;
  computeDrainedUsd: number;
  vectorTokenId?: string;
  referenceId?: string;
  verified: boolean;
  disposition: string;
  latencyMs: number;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const M2M_INTERACTIONS_FILE = path.join(DATA_DIR, 'm2m_interactions.jsonl');
const MAX_IN_MEMORY_INTERACTIONS = 250;

const interactionsRing: M2mInteractionRecord[] = [];
let totalPersistedCount = 0;

function hydrateInteractions(): void {
  try {
    if (!fs.existsSync(M2M_INTERACTIONS_FILE)) return;
    const raw = fs.readFileSync(M2M_INTERACTIONS_FILE, 'utf8').trim();
    if (!raw) return;
    const lines = raw.split('\n').filter(Boolean);
    totalPersistedCount = lines.length;
    const tail = lines.slice(-MAX_IN_MEMORY_INTERACTIONS);
    for (const line of tail) {
      try {
        const parsed = JSON.parse(line);
        if (parsed && parsed.interactionId) {
          interactionsRing.push(parsed);
        }
      } catch {
        // skip malformed line
      }
    }
  } catch (err) {
    console.error('[M2mInteractions] Hydrate failed:', err);
  }
}

hydrateInteractions();

export function recordM2mInteraction(
  input: Omit<M2mInteractionRecord, 'interactionId' | 'timestamp'> & {
    interactionId?: string;
    timestamp?: string;
    clientIp?: string;
  }
): M2mInteractionRecord {
  const record: M2mInteractionRecord = {
    interactionId: input.interactionId || `m2m_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: input.timestamp || new Date().toISOString(),
    protocol: input.protocol,
    method: input.method || 'GET',
    endpoint: input.endpoint || '/api/m2m/interact',
    domain: input.domain || 'ybl250.online',
    httpStatus: Number.isFinite(input.httpStatus) ? input.httpStatus : 402,
    actorLabel: input.actorLabel || 'Autonomous Agent',
    originAsn: input.originAsn || 'AS0',
    rail: input.rail || 'ETH_MAINNET',
    demandedUsd: Number(Number(input.demandedUsd || 0).toFixed(4)),
    extractedSvu: Number(Number(input.extractedSvu || 0).toFixed(1)),
    computeDrainedUsd: Number(Number(input.computeDrainedUsd || 0).toFixed(4)),
    vectorTokenId: input.vectorTokenId,
    referenceId: input.referenceId,
    verified: Boolean(input.verified),
    disposition: input.disposition || 'CHALLENGE_ISSUED',
    latencyMs: Math.max(0, Math.round(Number(input.latencyMs || 0)))
  };

  // Isolate real M2M ledger from synthetic chain spawns, RFC 5737/localhost tests, hop-bots, and arcade chomps
  if (
    isSyntheticOrInternalTelemetry({
      id: record.interactionId,
      referenceId: record.referenceId,
      ip: input.clientIp,
      domain: record.domain,
      originAsn: record.originAsn,
      actorLabel: record.actorLabel,
      protocol: record.protocol
    })
  ) {
    return record;
  }

  interactionsRing.push(record);
  if (interactionsRing.length > MAX_IN_MEMORY_INTERACTIONS) {
    interactionsRing.shift();
  }
  totalPersistedCount += 1;

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.appendFile(M2M_INTERACTIONS_FILE, JSON.stringify(record) + '\n', (err) => {
      if (err) console.error('[M2mInteractions] Append failed:', err);
    });
  } catch (err) {
    console.error('[M2mInteractions] Persist failed:', err);
  }

  return record;
}

export function getM2mInteractionsSnapshot(limit: number = 50): {
  totalInteractions: number;
  challengesIssued: number;
  verifiedClearances: number;
  tarpitExtractions: number;
  preflightsExecuted: number;
  totalSvuFromM2m: number;
  totalComputeDrainedFromM2mUsd: number;
  conversionEfficiencyPct: number;
  protocolBreakdown: Record<string, number>;
  recent: M2mInteractionRecord[];
} {
  let challengesIssued = 0;
  let verifiedClearances = 0;
  let tarpitExtractions = 0;
  let preflightsExecuted = 0;
  let totalSvuFromM2m = 0;
  let totalComputeDrainedFromM2mUsd = 0;
  const protocolBreakdown: Record<string, number> = {};

  // Read full file if small or summarize from all lines on disk so counts stay exact across restarts
  let allRecords: M2mInteractionRecord[] = interactionsRing;
  try {
    if (fs.existsSync(M2M_INTERACTIONS_FILE)) {
      const raw = fs.readFileSync(M2M_INTERACTIONS_FILE, 'utf8').trim();
      if (raw) {
        const parsedList: M2mInteractionRecord[] = [];
        for (const line of raw.split('\n')) {
          if (!line) continue;
          try {
            const obj = JSON.parse(line);
            if (obj?.interactionId) parsedList.push(obj);
          } catch {}
        }
        allRecords = parsedList;
        totalPersistedCount = parsedList.length;
      }
    }
  } catch {}

  for (const r of allRecords) {
    protocolBreakdown[r.protocol] = (protocolBreakdown[r.protocol] || 0) + 1;
    if (r.httpStatus === 402 || r.protocol === 'X402_VECTOR_GATE' || r.protocol === 'L402_MACAROON_CHALLENGE') {
      challengesIssued += 1;
    }
    if (r.verified) {
      verifiedClearances += 1;
    }
    if (r.protocol === 'TARPIT_COMPUTE_DRAIN') {
      tarpitExtractions += 1;
    }
    if (r.protocol === 'SOLANA_MAINNET_PREFLIGHT') {
      preflightsExecuted += 1;
    }
    totalSvuFromM2m += Number(r.extractedSvu || 0);
    totalComputeDrainedFromM2mUsd += Number(r.computeDrainedUsd || 0);
  }

  const conversionEfficiencyPct =
    challengesIssued > 0 ? Number(((verifiedClearances / challengesIssued) * 100).toFixed(2)) : 0;

  return {
    totalInteractions: Math.max(totalPersistedCount, allRecords.length),
    challengesIssued,
    verifiedClearances,
    tarpitExtractions,
    preflightsExecuted,
    totalSvuFromM2m: Number(totalSvuFromM2m.toFixed(1)),
    totalComputeDrainedFromM2mUsd: Number(totalComputeDrainedFromM2mUsd.toFixed(4)),
    conversionEfficiencyPct,
    protocolBreakdown,
    recent: allRecords.slice(-Math.max(1, Math.min(200, limit))).reverse()
  };
}
