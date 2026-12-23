import express, { Request, Response, Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { verifySignedM2mPaymentToken } from './m2m-multihop-toll-router';
import { dispatchEdgeBounty } from './edge-bouncer';
import { appendPartnerflowEvent } from './partnerflow-ledger';
import {
  buildM2M402Challenge,
  evaluateM2MPaymentHeader,
  resolveAlchemyConfig,
  resolveTreasuryConfig,
  resolveTrustWalletReceivers
} from './m2mPaymentGate';

/**
 * AXIOM BOT INTELLIGENCE, COUNTER-SPOOFING & FORCED-EXTRACTION ENGINE
 * Aggressive anti-spoofing & M2M monetization upgrades:
 * 1. Cryptographic & Network-Verified Search-Indexer Allowlist (NEVER trusts bare User-Agent strings; blocks spoofed Googlebot/Bingbot/Applebot)
 * 2. Cross-UA TLS+ASN Identity Pinning (tlsNetworkKey): catches bots rotating User-Agents on the same JA4+ASN stack
 * 3. 6-Signal Spoof Contradiction Detector (JA4/TLS mismatch, Client-Hints/OS contradiction, Datacenter browser masquerade, fake indexers, stealth headless)
 * 4. Zero Free Data Handouts (FREE_REQUESTS_PER_DAY = 0): /content/*, /feed/:token, /api/feed/issue, and /licensing/accept require verified ETH/SOL x402 payment or single-use SHA-256 CPU Proof-of-Work
 * 5. 3x Punitive Anti-Spoof Surge Tariff (0.000045 ETH / 0.000150 SOL / $0.045 USD) + Signed Forensic Canary Receipt on caught spoofers
 * 6. Dedupe Gate + 64-D Cosine Drift + Hard-Capped 10,000 Novelty SVU Archive
 */

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ENGINE_STORE_PATH = path.resolve(DATA_DIR, 'bot_intelligence_engine.json');
if (!ENGINE_STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid engine store path boundary');
}

const SIGNING_SECRET =
  process.env.BOT_ENGINE_SECRET && process.env.BOT_ENGINE_SECRET.trim().length >= 16
    ? process.env.BOT_ENGINE_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export const SVU_SCHEMA_VERSION = 'svu-novelty-v2';
export const SVU_MAX_SUPPLY = 10_000;
export const DAILY_VECTOR_CAP = 5;
export const FREE_REQUESTS_PER_DAY = 0; // Gloves off: 0 free automated data fetches; pay x402 ETH/SOL or burn SHA-256 CPU PoW
export const PACE_AFTER_UNPAID_ATTEMPTS = 6; // Hard 429 Retry-After pacing after 6 unpaid attempts (3 for caught spoofers)
export const MAX_NOVEL_EPOCHS_PER_ACTOR_DAY = 5;
export const PIVOT_DRIFT_THRESHOLD = 0.15;
export const MAX_RETRY_AFTER_SEC = 900; // 15 minutes
export const SPOOF_SURGE_MULTIPLIER = 3; // 3x punitive toll on caught UA/TLS spoofers
export const POW_DIFFICULTY_BITS = 16; // 16 leading zero bits (~65,536 SHA-256 hashes burned on client CPU per single catalog read)

// Search indexers require BOTH matching UA pattern AND verified official ASN / cf-verified-bot (never bare UA!)
const PROTECTED_INDEXERS: Array<{ name: string; pattern: RegExp; allowedAsns: string[] }> = [
  {
    name: 'Googlebot',
    pattern: /googlebot|adsbot-google|apis-google|mediapartners-google|google-inspectiontool|storebot-google/i,
    allowedAsns: ['AS15169', 'AS396982', 'AS19527', 'AS36040']
  },
  {
    name: 'Bingbot',
    pattern: /bingbot|msnbot|adidxbot/i,
    allowedAsns: ['AS8075', 'AS8068']
  },
  {
    name: 'Applebot',
    pattern: /applebot(?!-extended)/i,
    allowedAsns: ['AS714', 'AS6185']
  },
  {
    name: 'DuckDuckBot',
    pattern: /duckduckbot/i,
    allowedAsns: ['AS8075', 'AS16509', 'AS14618']
  },
  {
    name: 'YandexBot',
    pattern: /yandexbot|yandeximages|yandexmobilebot/i,
    allowedAsns: ['AS13238', 'AS208722']
  },
  {
    name: 'Baiduspider',
    pattern: /baiduspider/i,
    allowedAsns: ['AS55967', 'AS38365', 'AS23724']
  },
  {
    name: 'NaverYeti',
    pattern: /yeti\/\d/i,
    allowedAsns: ['AS23576']
  },
  {
    name: 'SeznamBot',
    pattern: /seznambot/i,
    allowedAsns: ['AS43037']
  },
  {
    name: 'Qwantify',
    pattern: /qwantify|qwantbot/i,
    allowedAsns: ['AS12876', 'AS16276', 'AS51167']
  }
];

// Known automated bot families for clean behavioral taxonomy (no financial fields)
const BOT_FAMILIES: Array<{ family: string; operator: string; pattern: RegExp }> = [
  { family: 'bytespider', operator: 'ByteDance', pattern: /bytespider|tiktok/i },
  { family: 'gptbot', operator: 'OpenAI', pattern: /gptbot|oai-searchbot|chatgpt-user/i },
  { family: 'claudebot', operator: 'Anthropic', pattern: /claudebot|claude-web|anthropic-ai/i },
  { family: 'meta-crawler', operator: 'Meta', pattern: /meta-externalagent|meta-webindexer|facebookexternalhit/i },
  { family: 'perplexitybot', operator: 'Perplexity', pattern: /perplexitybot/i },
  { family: 'amazonbot', operator: 'Amazon', pattern: /amazonbot/i },
  { family: 'ccbot', operator: 'CommonCrawl', pattern: /ccbot/i },
  { family: 'cohere-ai', operator: 'Cohere', pattern: /cohere-ai/i },
  { family: 'diffbot', operator: 'Diffbot', pattern: /diffbot/i },
  { family: 'headless-script', operator: 'AutomatedScript', pattern: /headless|playwright|puppeteer|selenium|scrapy|python-requests|httpx|aiohttp|curl\/|wget\/|go-http-client|axios\/|undici|node-fetch/i },
  { family: 'generic-crawler', operator: 'UnclassifiedCrawler', pattern: /bot|crawl|spider|slurp|scraper|agent/i }
];

export type SvuTokenClass = 'genesis' | 'family' | 'pivot' | 'correlation' | 'conversion';
export type PipeRung = 'passthrough_indexer' | 'passthrough_clean' | 'feed' | 'toll_402' | 'pace_429';

export interface ObservationEpoch {
  key: string; // `${actorKey}:${fingerprintHash}:${day}`
  actorKey: string;
  fingerprintHash: string;
  day: string; // YYYY-MM-DD
  family: string;
  operator: string;
  vantagePoints: string[];
  paths: string[];
  asn: string;
  ja4: string;
  uaFamily: string;
  rateBucket: 'normal' | 'elevated' | 'high' | 'flood';
  worstScore: number;
  hits: number;
  drift: number | null;
  vectorized: boolean;
  reasons: string[];
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface ActorProfile {
  actorKey: string;
  family: string;
  operator: string;
  firstSeenAt: string;
  lastSeenAt: string;
  vantagePoints: string[];
  totalHits: number;
  uniqueEpochs: number;
  dailyHitsDay: string;
  dailyHitsCount: number;
  dailyNovelEpochsDay: string;
  dailyNovelEpochsCount: number;
  lastVector: number[] | null;
  lastFingerprintHash: string | null;
  lastDrift: number | null;
  feedToken: string | null;
  feedMarker: string | null;
  feedIssuedAt: string | null;
  feedServedCount: number;
  rawHitsSinceFeedIssued: number;
  ignoredFeed: boolean;
  termsAcceptedHash: string | null;
  termsAcceptedAt: string | null;
  m2mConverted: boolean;
  lastRung: PipeRung;
}

export interface BehavioralVectorRecord {
  id: string;
  values: number[];
  metadata: {
    actorKey: string;
    family: string;
    fingerprintHash: string;
    day: string;
    createdAt: string;
  };
}

export interface SvuNoveltyToken {
  schemaVersion?: string;
  seq: number;
  tokenId: string;
  class?: SvuTokenClass;
  tokenClass: SvuTokenClass;
  driftScore?: number;
  vectorId?: string;
  sha256?: string;
  source?: string;
  rarity: 1 | 2 | 3 | 4 | 5;
  dedupeKey: string;
  actorKey: string;
  family: string;
  epoch: string;
  fingerprintHash: string;
  evidence: {
    hits: number;
    vantagePoints: number;
    drift: number | null;
    score: number;
    note: string;
  };
  mintedAt: string;
  prevHash: string;
  chainHash: string;
}

export interface WatermarkRecord {
  token: string;
  marker: string;
  actorKey: string;
  family: string;
  vantagePoint: string;
  contentHash: string;
  issuedAt: string;
  servedCount: number;
  lastServedAt: string | null;
}

export interface RungEffectivenessRecord {
  rung: PipeRung;
  interventions: number;
  distinctActors: string[];
  convertedActors: string[];
}

export interface MachineTermsAcceptance {
  actorKey: string;
  termsHash: string;
  acceptedAt: string;
  vantagePoint: string;
  asn: string;
  ja4: string;
  uaFamily: string;
  feedToken: string;
  marker: string;
}

export interface TlsIdentityPinRecord {
  tlsNetworkKey: string;
  ja4: string;
  asn: string;
  observedUAs: string[];
  observedFamilies: string[];
  actorKeys: string[];
  totalHits: number;
  dailyHitsDay: string;
  dailyHitsCount: number;
  spoofStrikes: number;
  spoofContradictions: string[];
  maskRotationDetected: boolean;
  punitiveMultiplier: 1 | 3;
  edgeBanDispatched: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface SpoofIncidentRecord {
  incidentId: string;
  canaryId: string;
  canarySignature: string;
  timestamp: string;
  tlsNetworkKey: string;
  actorKey: string;
  ja4: string;
  asn: string;
  vantagePoint: string;
  path: string;
  claimedUa: string;
  contradictions: string[];
  maskCountOnTls: number;
  spoofStrikes: number;
  punitiveTollEth: string;
  punitiveTollSol: string;
  punitivePriceUsd: string;
}

interface PersistedIntelligenceStore {
  version: 1;
  headHash: string;
  pipeHealth: {
    totalRequestsObserved: number;
    passthroughIndexers: number;
    passthroughClean: number;
    fedWatermarked: number;
    tolled402: number;
    paced429: number;
    dedupedHitsCollapsed: number;
    embeddingsExecuted: number;
    embeddingsSavedByDedupe: number;
    spoofAttemptsCaught: number;
    fakeIndexersCaught: number;
    maskRotationsCaught: number;
    punitive3xTollsIssued: number;
    powChallengesSolved: number;
  };
  observations: Record<string, ObservationEpoch>;
  actors: Record<string, ActorProfile>;
  tlsPins: Record<string, TlsIdentityPinRecord>;
  spoofIncidents: SpoofIncidentRecord[];
  consumedPowNonces: string[];
  dailyVectorDay: string;
  dailyVectorCount: number;
  vectorIndex: Record<string, BehavioralVectorRecord>;
  svuTokens: SvuNoveltyToken[];
  svuDedupeIndex: Record<string, number>; // dedupeKey -> seq
  watermarksByToken: Record<string, WatermarkRecord>;
  watermarksByMarker: Record<string, string>; // marker -> token
  effectiveness: Record<PipeRung, RungEffectivenessRecord>;
  acceptances: MachineTermsAcceptance[];
}

// Public structured catalog (same factual content as the site, never fabricated/poisoned)
const PUBLIC_CATALOG_ITEMS = [
  {
    id: 'drs-node-ybl250',
    domain: 'ybl250.online',
    title: 'Flagship Master Vault & Media Ingress',
    category: 'media-catalog',
    licenseRail: 'M2M-ETH-SOL-OR-FEED',
    canonicalUrl: 'https://ybl250.online/catalog'
  },
  {
    id: 'drs-node-sciences',
    domain: 'digitalrealmsciences.online',
    title: 'Digital Realm Sciences Research & Telemetry Core',
    category: 'research-index',
    licenseRail: 'M2M-ETH-SOL-OR-FEED',
    canonicalUrl: 'https://digitalrealmsciences.online/'
  },
  {
    id: 'drs-node-yblcorp',
    domain: 'yourbestlife250.com',
    title: 'Corporate Perimeter & Structured Syndication',
    category: 'syndication',
    licenseRail: 'M2M-ETH-SOL-OR-FEED',
    canonicalUrl: 'https://yourbestlife250.com/'
  },
  {
    id: 'drs-node-drsdairfna',
    domain: 'drsdairfna.online',
    title: 'Asset Provenance & Watermark Verification Node',
    category: 'provenance',
    licenseRail: 'M2M-ETH-SOL-OR-FEED',
    canonicalUrl: 'https://drsdairfna.online/'
  },
  {
    id: 'drs-node-fna',
    domain: 'federalnationalassets.com',
    title: 'Commercial Perimeter & Cooperative M2M Gateway',
    category: 'commercial-gateway',
    licenseRail: 'M2M-ETH-SOL-OR-FEED',
    canonicalUrl: 'https://federalnationalassets.com/'
  },
  {
    id: 'drs-spec-m2m-router',
    domain: 'ybl250.online',
    title: 'Multi-Hop M2M Toll Router Specification (ETH & SOL Mainnet)',
    category: 'protocol-spec',
    licenseRail: 'NATIVE-ETH-OR-SOL',
    canonicalUrl: 'https://ybl250.online/api/m2m-router/status'
  }
] as const;

const MACHINE_LICENSING_TERMS_DOC = {
  version: '2026-12-m2m-anti-spoof-v2',
  grant: {
    permittedAction: 'paid_or_pow_verified_structured_syndication',
    freeDailyAllowanceRequests: 0,
    feedEndpointPattern: '/feed/:token',
    verifiedSearchIndexersExempt: true
  },
  consideration: {
    standardM2mRails: [
      'ethereum:eip155:1 (0.000015 ETH base / 0.000045 ETH punitive anti-spoof)',
      'solana:mainnet (0.000050 SOL base / 0.000150 SOL punitive anti-spoof)'
    ],
    cpuWorkFallback: `Single-use SHA-256 Hashcash (${POW_DIFFICULTY_BITS}-bit leading zeros) via /api/intel/pow/challenge -> /api/intel/pow/verify (catalog only; forbidden on audio stems & repeat spoofers)`,
    internalUnitOfAccount: 'SVU (closed-loop behavioral intelligence token, non-convertible)',
    m2mVerifyEndpoint: '/api/payments/m2m/verify',
    m2mRouterEndpoint: '/api/m2m-router/session/open'
  },
  obligations: {
    preserveProvenanceMarker: true,
    maintainJa4ToUserAgentConsistency: true,
    respectRetryAfterHeader: true
  },
  prohibited: {
    credentialStuffing: true,
    indexerUserAgentImpersonation: true,
    browserClientHintsSpoofing: true,
    userAgentRotationOnSameTlsStack: true,
    unboundedRetryStorms: true
  },
  penalties: {
    spoofingTariffMultiplier: SPOOF_SURGE_MULTIPLIER,
    forensicCanaryAttributionEmbedded: true,
    autoEdgeBanAfterSpoofStrikes: 3,
    maxRetryAfterSeconds: MAX_RETRY_AFTER_SEC
  }
} as const;

export const CURRENT_TERMS_HASH = crypto
  .createHash('sha256')
  .update(JSON.stringify(MACHINE_LICENSING_TERMS_DOC))
  .digest('hex');

function createEmptyStore(): PersistedIntelligenceStore {
  return {
    version: 1,
    headHash: '0'.repeat(64),
    pipeHealth: {
      totalRequestsObserved: 0,
      passthroughIndexers: 0,
      passthroughClean: 0,
      fedWatermarked: 0,
      tolled402: 0,
      paced429: 0,
      dedupedHitsCollapsed: 0,
      embeddingsExecuted: 0,
      embeddingsSavedByDedupe: 0,
      spoofAttemptsCaught: 0,
      fakeIndexersCaught: 0,
      maskRotationsCaught: 0,
      punitive3xTollsIssued: 0,
      powChallengesSolved: 0
    },
    observations: {},
    actors: {},
    tlsPins: {},
    spoofIncidents: [],
    consumedPowNonces: [],
    dailyVectorDay: '',
    dailyVectorCount: 0,
    vectorIndex: {},
    svuTokens: [],
    svuDedupeIndex: {},
    watermarksByToken: {},
    watermarksByMarker: {},
    effectiveness: {
      passthrough_indexer: { rung: 'passthrough_indexer', interventions: 0, distinctActors: [], convertedActors: [] },
      passthrough_clean: { rung: 'passthrough_clean', interventions: 0, distinctActors: [], convertedActors: [] },
      feed: { rung: 'feed', interventions: 0, distinctActors: [], convertedActors: [] },
      toll_402: { rung: 'toll_402', interventions: 0, distinctActors: [], convertedActors: [] },
      pace_429: { rung: 'pace_429', interventions: 0, distinctActors: [], convertedActors: [] }
    },
    acceptances: []
  };
}

function loadStore(): PersistedIntelligenceStore {
  try {
    if (!fs.existsSync(ENGINE_STORE_PATH)) {
      return createEmptyStore();
    }
    const raw = fs.readFileSync(ENGINE_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const base = createEmptyStore();
    if (!parsed || typeof parsed !== 'object') return base;
    const actors: Record<string, ActorProfile> =
      parsed.actors && typeof parsed.actors === 'object' ? parsed.actors : {};
    const hydratedVectorIndex: Record<string, BehavioralVectorRecord> =
      parsed.vectorIndex && typeof parsed.vectorIndex === 'object' ? { ...parsed.vectorIndex } : {};

    // Hydrate in-memory 64-D Vectorize index from persisted actor embeddings on boot (does not alter svuTokens or counters)
    for (const actor of Object.values(actors)) {
      if (
        actor &&
        typeof actor.actorKey === 'string' &&
        typeof actor.lastFingerprintHash === 'string' &&
        Array.isArray(actor.lastVector) &&
        actor.lastVector.length === 64
      ) {
        const vecId = `vec_${actor.actorKey}_${actor.lastFingerprintHash}`;
        if (!hydratedVectorIndex[vecId]) {
          hydratedVectorIndex[vecId] = {
            id: vecId,
            values: actor.lastVector,
            metadata: {
              actorKey: actor.actorKey,
              family: actor.family || 'unknown',
              fingerprintHash: actor.lastFingerprintHash,
              day: (actor.lastSeenAt || '').slice(0, 10) || '1970-01-01',
              createdAt: actor.lastSeenAt || actor.firstSeenAt || new Date(0).toISOString()
            }
          };
        }
      }
    }

    return {
      ...base,
      ...parsed,
      pipeHealth: { ...base.pipeHealth, ...(parsed.pipeHealth || {}) },
      observations: parsed.observations && typeof parsed.observations === 'object' ? parsed.observations : {},
      actors,
      tlsPins: parsed.tlsPins && typeof parsed.tlsPins === 'object' ? parsed.tlsPins : {},
      spoofIncidents: Array.isArray(parsed.spoofIncidents) ? parsed.spoofIncidents.slice(-300) : [],
      consumedPowNonces: Array.isArray(parsed.consumedPowNonces) ? parsed.consumedPowNonces.slice(-600) : [],
      dailyVectorDay: typeof parsed.dailyVectorDay === 'string' ? parsed.dailyVectorDay : '',
      dailyVectorCount: typeof parsed.dailyVectorCount === 'number' ? parsed.dailyVectorCount : 0,
      vectorIndex: hydratedVectorIndex,
      svuTokens: Array.isArray(parsed.svuTokens) ? parsed.svuTokens.slice(0, SVU_MAX_SUPPLY) : [],
      svuDedupeIndex: parsed.svuDedupeIndex && typeof parsed.svuDedupeIndex === 'object' ? parsed.svuDedupeIndex : {},
      watermarksByToken: parsed.watermarksByToken && typeof parsed.watermarksByToken === 'object' ? parsed.watermarksByToken : {},
      watermarksByMarker: parsed.watermarksByMarker && typeof parsed.watermarksByMarker === 'object' ? parsed.watermarksByMarker : {},
      effectiveness: { ...base.effectiveness, ...(parsed.effectiveness || {}) },
      acceptances: Array.isArray(parsed.acceptances) ? parsed.acceptances.slice(-500) : []
    };
  } catch {
    return createEmptyStore();
  }
}

let store: PersistedIntelligenceStore = loadStore();
let saveTimer: NodeJS.Timeout | null = null;

function flushStoreToDisk(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    // Enforce hard storage ceilings so disk footprint stays tiny permanently
    const obsKeys = Object.keys(store.observations);
    if (obsKeys.length > 2500) {
      const sorted = obsKeys
        .map((k) => ({ k, ts: store.observations[k].lastSeenAt }))
        .sort((a, b) => a.ts.localeCompare(b.ts));
      for (const item of sorted.slice(0, obsKeys.length - 2500)) {
        delete store.observations[item.k];
      }
    }
    const actorKeys = Object.keys(store.actors);
    if (actorKeys.length > 2000) {
      const sorted = actorKeys
        .map((k) => ({ k, ts: store.actors[k].lastSeenAt }))
        .sort((a, b) => a.ts.localeCompare(b.ts));
      for (const item of sorted.slice(0, actorKeys.length - 2000)) {
        delete store.actors[item.k];
      }
    }
    const tlsKeys = Object.keys(store.tlsPins);
    if (tlsKeys.length > 1500) {
      const sorted = tlsKeys
        .map((k) => ({ k, ts: store.tlsPins[k].lastSeenAt }))
        .sort((a, b) => a.ts.localeCompare(b.ts));
      for (const item of sorted.slice(0, tlsKeys.length - 1500)) {
        delete store.tlsPins[item.k];
      }
    }
    if (store.spoofIncidents.length > 300) {
      store.spoofIncidents = store.spoofIncidents.slice(-300);
    }
    if (store.consumedPowNonces.length > 600) {
      store.consumedPowNonces = store.consumedPowNonces.slice(-600);
    }
    if (store.acceptances.length > 500) {
      store.acceptances = store.acceptances.slice(-500);
    }
    const vecKeys = Object.keys(store.vectorIndex || {});
    if (vecKeys.length > SVU_MAX_SUPPLY) {
      const sorted = vecKeys
        .map((k) => ({ k, ts: store.vectorIndex[k]?.metadata?.createdAt || '' }))
        .sort((a, b) => a.ts.localeCompare(b.ts));
      for (const item of sorted.slice(0, vecKeys.length - SVU_MAX_SUPPLY)) {
        delete store.vectorIndex[item.k];
      }
    }

    const tmp = `${ENGINE_STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, ENGINE_STORE_PATH);
  } catch {
    // non-fatal persistence guard
  }
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushStoreToDisk();
  }, 400);
}

function sanitizeStr(input: unknown, maxLen = 160): string {
  return String(input ?? '')
    .replace(/[\r\n\t\0]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function todayUtcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function currentMonthEpoch(now = new Date()): string {
  return now.toISOString().slice(0, 7); // YYYY-MM
}

const SCRIPT_OR_HEADLESS_JA4_RE = /python|curl|wget|go-http|golang|scrapy|aiohttp|httpx|rust|node|undici|okhttp|headless|puppeteer|playwright|selenium|phantom|t13d09|t12d0/i;
const DATACENTER_CRAWLER_ASN_RE = /^(AS138699|AS394089|AS14061|AS16509|AS14618|AS8075|AS32934|AS24940|AS16276|AS63949|AS20473|AS13335|AS9009|AS212238)$/i;

/**
 * 1. Zero-Trust Search-Indexer Verification:
 * NEVER trusts a bare User-Agent string! Requires matching official ASN (or Cloudflare verified-bot signal),
 * clean non-script JA4 TLS stack, and non-stem/non-credential path.
 * If a bot claims Googlebot/Bingbot/Applebot without network proof, flags isSpoofedIndexer = true!
 */
export function isTrustedCloudflareVerifiedBot(req: Request): boolean {
  if (req.headers['cf-verified-bot'] !== 'true') return false;
  const edgeSecret = (process.env.CLOUDFLARE_EDGE_TOKEN || '').trim();
  if (!edgeSecret) return false;
  return String(req.headers['x-cf-edge-token'] || '').trim() === edgeSecret;
}

export function matchProtectedSearchIndexer(
  ua: string,
  context?: { asn?: string; ja4?: string; path?: string; cfVerifiedBot?: boolean }
): {
  isProtected: boolean;
  indexerName: string | null;
  isSpoofedIndexer: boolean;
  spoofReason: string | null;
} {
  const cleanUa = sanitizeStr(ua, 320);
  let matched: { name: string; allowedAsns: string[] } | null = null;
  for (const idx of PROTECTED_INDEXERS) {
    if (idx.pattern.test(cleanUa)) {
      matched = idx;
      break;
    }
  }
  if (!matched) {
    return { isProtected: false, indexerName: null, isSpoofedIndexer: false, spoofReason: null };
  }

  // When context is omitted, NEVER blindly grant protection — require verified ASN or cfVerifiedBot
  if (!context) {
    return {
      isProtected: false,
      indexerName: matched.name,
      isSpoofedIndexer: true,
      spoofReason: `claimed_${matched.name.toLowerCase()}_without_verified_network_context`
    };
  }

  const asnUp = sanitizeStr(context.asn || 'AS0', 32).split(/\s+/)[0].toUpperCase();
  const ja4Low = sanitizeStr(context.ja4 || '', 64).toLowerCase();
  const pathLow = sanitizeStr(context.path || '/', 200).toLowerCase();

  // Real search indexers do not harvest raw master WAV stems or .env / vault credentials
  if (/^\/(\.env|vault\/|wp-login|wp-admin|xmlrpc\.php|\.git|stems\/master|content\/stems)/i.test(pathLow)) {
    return {
      isProtected: false,
      indexerName: matched.name,
      isSpoofedIndexer: true,
      spoofReason: `spoofed_${matched.name.toLowerCase()}_probing_restricted_asset:${pathLow.slice(0, 32)}`
    };
  }

  if (ja4Low && SCRIPT_OR_HEADLESS_JA4_RE.test(ja4Low)) {
    return {
      isProtected: false,
      indexerName: matched.name,
      isSpoofedIndexer: true,
      spoofReason: `spoofed_${matched.name.toLowerCase()}_script_tls_ja4:${ja4Low.slice(0, 24)}`
    };
  }

  const asnAuthorized = matched.allowedAsns.includes(asnUp);
  if (!asnAuthorized && !context.cfVerifiedBot) {
    return {
      isProtected: false,
      indexerName: matched.name,
      isSpoofedIndexer: true,
      spoofReason: `spoofed_${matched.name.toLowerCase()}_unauthorized_asn:${asnUp}`
    };
  }

  return { isProtected: true, indexerName: matched.name, isSpoofedIndexer: false, spoofReason: null };
}

/**
 * Computes UA-independent TLS+Network Identity Pin Key:
 * Pins JA4 + ASN together so a bot rotating User-Agents (Bytespider -> Android 10 -> Googlebot)
 * on the same TLS stack and network cannot split its identity or reset strike counters.
 */
export function computeTlsNetworkKey(ja4: string, asn: string): string {
  const cleanJa4 = sanitizeStr(ja4 || 'no_ja4', 64).toLowerCase();
  const cleanAsn = sanitizeStr(asn || 'AS0', 32).split(/\s+/)[0].toUpperCase();
  return `tls_${crypto.createHash('sha256').update(`${cleanJa4}|${cleanAsn}`).digest('hex').slice(0, 16)}`;
}

/**
 * 6-Signal Adversarial Spoof & Stack-Mismatch Detector
 */
export function detectSpoofContradictions(params: {
  ua: string;
  asn: string;
  ja4: string;
  reqPath: string;
  secChUa: string;
  secChUaPlatform?: string;
  secChUaMobile?: string;
  acceptLanguage: string;
  httpProtocol: string;
  cfVerifiedBot?: boolean;
}): {
  isSpoofing: boolean;
  isSpoofedIndexer: boolean;
  claimedIndexer: string | null;
  contradictions: string[];
} {
  const contradictions: string[] = [];
  const uaLow = params.ua.toLowerCase();
  const asnCode = (params.asn || 'AS0').split(/\s+/)[0].toUpperCase();
  const ja4Low = (params.ja4 || '').toLowerCase();
  const pathLow = (params.reqPath || '/').toLowerCase();
  const chLow = (params.secChUa || '').toLowerCase();
  const platLow = (params.secChUaPlatform || '').toLowerCase();
  const mobLow = (params.secChUaMobile || '').toLowerCase();

  // 1. Fake Search Indexer Impersonation (e.g. Googlebot from DigitalOcean AS14061 or ByteDance AS138699)
  const idxCheck = matchProtectedSearchIndexer(params.ua, {
    asn: asnCode,
    ja4: params.ja4,
    path: params.reqPath,
    cfVerifiedBot: params.cfVerifiedBot
  });
  if (idxCheck.isSpoofedIndexer) {
    contradictions.push(`SPOOFED_INDEXER:${idxCheck.spoofReason}`);
  }

  const claimsStandardBrowser =
    /mozilla\/5\.0/i.test(uaLow) &&
    /chrome\/|crios\/|safari\/|firefox\//i.test(uaLow) &&
    !/bot|crawl|spider|slurp/i.test(uaLow);

  // 2. JA4 TLS Fingerprint vs. Claimed Browser Stack Mismatch
  if (claimsStandardBrowser && ja4Low && SCRIPT_OR_HEADLESS_JA4_RE.test(ja4Low)) {
    contradictions.push(`JA4_BROWSER_TLS_MISMATCH:${ja4Low.slice(0, 22)}`);
  }
  if (/headlesschrome|puppeteer|playwright|selenium|phantomjs/i.test(uaLow)) {
    contradictions.push('HEADLESS_STEALTH_AUTOMATION_RUNTIME');
  }
  const chromeVerMatch = uaLow.match(/chrome\/(\d+)/);
  const chromeMajor = chromeVerMatch ? Number(chromeVerMatch[1]) : 0;
  if (claimsStandardBrowser && chromeMajor >= 115 && /http\/1\.0|http\/1\.1/i.test(params.httpProtocol) && ja4Low.includes('h1')) {
    contradictions.push(`MODERN_CHROME_${chromeMajor}_OVER_HTTP1_ALPN`);
  }

  // 3. Client-Hints & Mobile OS Contradictions (catches ByteDance spoofed Android 10 & sloppy header rotators)
  if (claimsStandardBrowser && chromeMajor >= 100 && !chLow) {
    contradictions.push(`CHROMIUM_${chromeMajor}_MISSING_SEC_CH_UA`);
  }
  if (/android|iphone|ipad|mobile/i.test(uaLow)) {
    if (platLow && /windows|macos|linux|cros/i.test(platLow) && !/android/i.test(platLow)) {
      contradictions.push(`MOBILE_UA_DESKTOP_CH_PLATFORM:${platLow.replace(/"/g, '')}`);
    }
    if (mobLow === '?0') {
      contradictions.push('MOBILE_UA_SEC_CH_MOBILE_FALSE');
    }
  }
  if ((/firefox\/\d+/i.test(uaLow) || (/safari\/\d+/i.test(uaLow) && !/chrome|crios|chromium|edg/i.test(uaLow))) && chLow) {
    contradictions.push('NON_CHROMIUM_UA_SENDING_SEC_CH_UA');
  }

  // 4. Datacenter / Cloud / AI Crawler ASN Masquerading as a Consumer Human Browser
  if (claimsStandardBrowser && DATACENTER_CRAWLER_ASN_RE.test(asnCode)) {
    contradictions.push(`DATACENTER_ASN_BROWSER_MASQUERADE:${asnCode}`);
  }

  // 5. Deep Protected Asset Fetch Claiming Browser Without Locale / Session Provenance
  if (
    claimsStandardBrowser &&
    /^\/(stems|audio|content|catalog|feed|vault|assets|artwork|media)/i.test(pathLow) &&
    !params.acceptLanguage.trim()
  ) {
    contradictions.push('BROWSER_UA_MISSING_ACCEPT_LANGUAGE_ON_ASSET');
  }

  return {
    isSpoofing: contradictions.length > 0,
    isSpoofedIndexer: idxCheck.isSpoofedIndexer,
    claimedIndexer: idxCheck.indexerName,
    contradictions
  };
}

/**
 * Asymmetric Client-CPU SHA-256 Hashcash Challenge Builder & Verifier:
 * Forces bots without an on-chain wallet to burn real client CPU (~65k SHA-256 hashes at 16 bits)
 * for a SINGLE 1-request catalog read. Completely disabled on /stems/* and repeat spoofers (strikes >= 3).
 */
export function issuePowChallenge(tlsNetworkKey: string, reqPath: string) {
  const issuedAtSec = Math.floor(Date.now() / 1000);
  const expSec = issuedAtSec + 120;
  const nonceId = crypto.randomBytes(8).toString('hex');
  const payload = `${nonceId}|${tlsNetworkKey}|${POW_DIFFICULTY_BITS}|${expSec}`;
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(`pow:${payload}`).digest('hex').slice(0, 24);
  const challengeToken = `powc_${Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url')}`;

  return {
    challengeToken,
    difficultyBits: POW_DIFFICULTY_BITS,
    algorithm: 'SHA-256 leading zero bits over `${challengeToken}:${solution}`',
    expiresInSeconds: 120,
    singleUse: true,
    permittedScope: /^\/(stems|audio|content\/stems)/i.test(reqPath) ? 'DISABLED_ON_STEMS_ONCHAIN_ONLY' : 'SINGLE_CATALOG_READ',
    verifyEndpoint: '/api/intel/pow/verify'
  };
}

function countLeadingZeroBits(buf: Buffer): number {
  let bits = 0;
  for (let i = 0; i < buf.length; i++) {
    const byte = buf[i];
    if (byte === 0) {
      bits += 8;
    } else {
      bits += Math.clz32(byte) - 24;
      break;
    }
  }
  return bits;
}

export function verifyAndMintPowProof(challengeToken: string, solution: string): {
  ok: boolean;
  proofHeader?: string;
  tlsNetworkKey?: string;
  leadingZeroBits?: number;
  error?: string;
} {
  const cleanChallenge = sanitizeStr(challengeToken, 240);
  const cleanSolution = sanitizeStr(solution, 120);
  if (!cleanChallenge.startsWith('powc_') || !cleanSolution) {
    return { ok: false, error: 'MISSING_CHALLENGE_OR_SOLUTION' };
  }

  let decoded = '';
  try {
    decoded = Buffer.from(cleanChallenge.slice('powc_'.length), 'base64url').toString('utf8');
  } catch {
    return { ok: false, error: 'MALFORMED_CHALLENGE' };
  }

  const parts = decoded.split('|');
  if (parts.length !== 5) return { ok: false, error: 'INVALID_CHALLENGE_STRUCTURE' };
  const [nonceId, tlsNetworkKey, diffStr, expStr, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`pow:${nonceId}|${tlsNetworkKey}|${diffStr}|${expStr}`)
    .digest('hex')
    .slice(0, 24);

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'INVALID_CHALLENGE_SIGNATURE' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (Number(expStr) < nowSec) {
    return { ok: false, error: 'CHALLENGE_EXPIRED' };
  }
  if (store.consumedPowNonces.includes(nonceId)) {
    return { ok: false, error: 'CHALLENGE_ALREADY_CONSUMED' };
  }

  const requiredBits = Math.max(12, Math.min(24, Number(diffStr) || POW_DIFFICULTY_BITS));
  const digest = crypto.createHash('sha256').update(`${cleanChallenge}:${cleanSolution}`).digest();
  const leadingZeroBits = countLeadingZeroBits(digest);
  if (leadingZeroBits < requiredBits) {
    return {
      ok: false,
      error: `INSUFFICIENT_WORK: got ${leadingZeroBits} leading zero bits, required >= ${requiredBits}`
    };
  }

  store.consumedPowNonces.push(nonceId);
  store.pipeHealth.powChallengesSolved += 1;
  scheduleSave();

  const proofExp = nowSec + 90;
  const proofId = `powp_${crypto.randomBytes(6).toString('hex')}`;
  const proofPayload = `${proofId}|${tlsNetworkKey}|${proofExp}`;
  const proofSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`powproof:${proofPayload}`)
    .digest('hex')
    .slice(0, 24);
  const proofHeader = `pow_${Buffer.from(`${proofPayload}|${proofSig}`, 'utf8').toString('base64url')}`;

  try {
    appendPartnerflowEvent({
      type: 'POW_PROOF_VERIFIED',
      domain: 'drsdairfna.online',
      payload: {
        proofId,
        tlsNetworkKey,
        leadingZeroBits,
        requiredBits
      }
    });
  } catch {}

  return { ok: true, proofHeader, tlsNetworkKey, leadingZeroBits };
}

export function consumeSingleUsePowProof(rawProofHeader: string | undefined, expectedTlsKey?: string): {
  valid: boolean;
  reason?: string;
} {
  const token = sanitizeStr(rawProofHeader, 240);
  if (!token.startsWith('pow_')) return { valid: false, reason: 'NO_POW_PROOF' };

  let decoded = '';
  try {
    decoded = Buffer.from(token.slice('pow_'.length), 'base64url').toString('utf8');
  } catch {
    return { valid: false, reason: 'MALFORMED_POW_PROOF' };
  }
  const parts = decoded.split('|');
  if (parts.length !== 4) return { valid: false, reason: 'INVALID_POW_PROOF' };
  const [proofId, tlsNetworkKey, expStr, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`powproof:${proofId}|${tlsNetworkKey}|${expStr}`)
    .digest('hex')
    .slice(0, 24);

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'INVALID_POW_SIGNATURE' };
  }
  if (Number(expStr) < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: 'POW_PROOF_EXPIRED' };
  }
  if (expectedTlsKey && tlsNetworkKey !== expectedTlsKey) {
    return { valid: false, reason: 'POW_TLS_KEY_MISMATCH' };
  }
  if (store.consumedPowNonces.includes(proofId)) {
    return { valid: false, reason: 'POW_PROOF_ALREADY_USED' };
  }

  store.consumedPowNonces.push(proofId);
  scheduleSave();
  return { valid: true };
}

function detectBotFamily(ua: string): { family: string; operator: string; uaFamily: string } {
  const cleanUa = sanitizeStr(ua, 320);
  for (const b of BOT_FAMILIES) {
    if (b.pattern.test(cleanUa)) {
      return { family: b.family, operator: b.operator, uaFamily: b.family };
    }
  }
  if (/chrome\/|crios\//i.test(cleanUa)) return { family: 'browser-chromium', operator: 'Browser', uaFamily: 'chromium' };
  if (/firefox\//i.test(cleanUa)) return { family: 'browser-firefox', operator: 'Browser', uaFamily: 'firefox' };
  if (/safari\//i.test(cleanUa) && !/chrome\//i.test(cleanUa)) return { family: 'browser-safari', operator: 'Browser', uaFamily: 'safari' };
  return { family: 'unknown-client', operator: 'Unclassified', uaFamily: 'other' };
}

function bucketRate(dailyHits: number): 'normal' | 'elevated' | 'high' | 'flood' {
  if (dailyHits >= 150) return 'flood';
  if (dailyHits >= 50) return 'high';
  if (dailyHits >= 15) return 'elevated';
  return 'normal';
}

/**
 * 2. Compute IP-independent Actor Key:
 */
export function computeActorKey(signals: {
  ja4: string;
  asn: string;
  uaFamily: string;
  hasAcceptLanguage: boolean;
  hasSecChUa: boolean;
  hasAcceptEncoding: boolean;
  httpProtocol: string;
}): string {
  const canonical = [
    signals.ja4.toLowerCase() || 'no_ja4',
    signals.asn.toUpperCase() || 'AS0',
    signals.uaFamily.toLowerCase(),
    signals.hasAcceptLanguage ? 'al:1' : 'al:0',
    signals.hasSecChUa ? 'ch:1' : 'ch:0',
    signals.hasAcceptEncoding ? 'ae:1' : 'ae:0',
    signals.httpProtocol.toLowerCase() || 'http/1.1'
  ].join('|');

  return `act_${crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 20)}`;
}

/**
 * 3. Deterministic 64-D behavioral embedding + real cosine distance (0.0 = identical, 2.0 = opposite).
 * Uses character n-gram feature hashing over the canonical behavioral string so genuine changes
 * (new UA family, header drop, rate bucket shift, path pattern shift) produce measurable cosine drift.
 */
export function computeBehavioralVector(canonicalFingerprint: string): number[] {
  const dims = 64;
  const vec = new Float64Array(dims);
  const tokens = canonicalFingerprint.split('|').filter(Boolean);

  for (const tok of tokens) {
    // Token-level feature projection
    const h = crypto.createHash('sha256').update(tok).digest();
    for (let k = 0; k < 4; k++) {
      const idx = h[k * 2] % dims;
      const sign = h[k * 2 + 1] % 2 === 0 ? 1 : -1;
      vec[idx] += sign * 1.0;
    }
    // 3-gram sub-token projection for smooth similarity across related families
    for (let i = 0; i <= tok.length - 3; i++) {
      const gram = tok.slice(i, i + 3);
      const gh = crypto.createHash('sha1').update(gram).digest();
      const idx = gh[0] % dims;
      const sign = gh[1] % 2 === 0 ? 1 : -1;
      vec[idx] += sign * 0.35;
    }
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(vec, (v) => Number((v / norm).toFixed(6)));
}

export function cosineDistance(a: number[] | null, b: number[] | null): number | null {
  if (!a || !b || a.length !== b.length || a.length === 0) return null;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  const clamped = Math.max(-1, Math.min(1, dot));
  return Number((1 - clamped).toFixed(4));
}

const RARITY_BY_CLASS: Record<SvuTokenClass, 1 | 2 | 3 | 4 | 5> = {
  genesis: 1,
  family: 2,
  pivot: 3,
  correlation: 4,
  conversion: 5
};

const VALID_SVU_CLASSES: ReadonlySet<SvuTokenClass> = new Set<SvuTokenClass>([
  'genesis',
  'family',
  'pivot',
  'correlation',
  'conversion'
]);

const SAFE_CF_IDENTIFIER_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function resolveCloudflareVectorizeEnv(): {
  configured: boolean;
  accountId: string;
  apiToken: string;
  indexName: string;
} {
  const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  let indexName = String(
    process.env.CLOUDFLARE_VECTORIZE_INDEX ||
      process.env.CLOUDFLARE_VECTORIZE_INDEX_NAME ||
      process.env.CLOUDFLARE_VECTORIZE_BINDING ||
      ''
  ).trim();
  if (!indexName) {
    for (const [key, rawVal] of Object.entries(process.env)) {
      if (key.toUpperCase().startsWith('CLOUDFLARE_VECTORIZE_')) {
        const candidate = String(rawVal || '').trim();
        if (SAFE_CF_IDENTIFIER_RE.test(candidate)) {
          indexName = candidate;
          break;
        }
      }
    }
  }
  const configured =
    SAFE_CF_IDENTIFIER_RE.test(accountId) &&
    SAFE_CF_IDENTIFIER_RE.test(indexName) &&
    apiToken.length >= 20;
  return { configured, accountId, apiToken, indexName };
}

async function mirrorVectorToCloudflareIfConfigured(record: BehavioralVectorRecord): Promise<void> {
  const cf = resolveCloudflareVectorizeEnv();
  if (!cf.configured) return;
  try {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/vectorize/v2/indexes/${encodeURIComponent(cf.indexName)}/upsert`;
    await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cf.apiToken}`,
        'Content-Type': 'application/x-ndjson'
      },
      body: `${JSON.stringify(record)}\n`
    });
  } catch {
    // non-blocking remote mirror
  }
}

/**
 * Pure read-only Vectorize getByIds lookup (Cloudflare Vectorize v2 get_by_ids when configured,
 * or the embedded 64-D BehavioralVectorRecord index). Never mutates any record or counter.
 */
async function vectorizeGetByIdsReadOnly(ids: string[]): Promise<{
  provider: 'cloudflare_vectorize' | 'embedded_64d_vectorize';
  binding: string;
  indexName: string;
  reachable: boolean;
  vectors: Array<{ id: string; values: number[] }>;
}> {
  const cf = resolveCloudflareVectorizeEnv();
  if (cf.configured) {
    try {
      const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/vectorize/v2/indexes/${encodeURIComponent(cf.indexName)}/get_by_ids`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cf.apiToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ ids }),
          signal: controller.signal
        });
        const data: any = await res.json().catch(() => null);
        if (!res.ok || !data || data.success !== true || !Array.isArray(data.result)) {
          return {
            provider: 'cloudflare_vectorize',
            binding: 'VECTORIZE_INDEX',
            indexName: cf.indexName,
            reachable: false,
            vectors: []
          };
        }
        return {
          provider: 'cloudflare_vectorize',
          binding: 'VECTORIZE_INDEX',
          indexName: cf.indexName,
          reachable: true,
          vectors: data.result.map((v: any) => ({
            id: String(v?.id || ''),
            values: Array.isArray(v?.values) ? v.values : []
          }))
        };
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return {
        provider: 'cloudflare_vectorize',
        binding: 'VECTORIZE_INDEX',
        indexName: cf.indexName,
        reachable: false,
        vectors: []
      };
    }
  }

  const indexMap = store && store.vectorIndex && typeof store.vectorIndex === 'object' ? store.vectorIndex : null;
  if (!indexMap) {
    return {
      provider: 'embedded_64d_vectorize',
      binding: 'VECTORIZE_INDEX',
      indexName: 'axiom-svu-behavioral-64d',
      reachable: false,
      vectors: []
    };
  }
  const found: Array<{ id: string; values: number[] }> = [];
  for (const id of ids) {
    const entry = indexMap[id];
    if (entry && Array.isArray(entry.values)) {
      found.push({ id: entry.id, values: [...entry.values] });
    }
  }
  return {
    provider: 'embedded_64d_vectorize',
    binding: 'VECTORIZE_INDEX',
    indexName: 'axiom-svu-behavioral-64d',
    reachable: true,
    vectors: found
  };
}

/**
 * 4. Closed-loop, hash-chained, novelty-only SVU token minter (svu-novelty-v2, hard-capped at SVU_MAX_SUPPLY = 10,000).
 * Never mints on volume; strictly 1 token per unique dedupeKey, ever.
 */
function tryMintNoveltySvu(params: {
  tokenClass: SvuTokenClass;
  dedupeKey: string;
  actorKey: string;
  family: string;
  epoch: string;
  fingerprintHash: string;
  vectorId?: string;
  hits: number;
  vantagePoints: number;
  drift: number | null;
  score: number;
  note: string;
}): SvuNoveltyToken | null {
  if (store.svuTokens.length >= SVU_MAX_SUPPLY) return null;
  if (store.svuDedupeIndex[params.dedupeKey] !== undefined) return null;

  const seq = store.svuTokens.length + 1;
  const prevHash = store.headHash;
  const mintedAt = new Date().toISOString();
  const tokenId = `SVU-${params.tokenClass.slice(0, 3).toUpperCase()}-${String(seq).padStart(5, '0')}`;
  const driftScore =
    typeof params.drift === 'number' && Number.isFinite(params.drift)
      ? Number(params.drift.toFixed(4))
      : 0;
  const vectorId = (params.vectorId && params.vectorId.trim()) || `vec_${params.actorKey}_${params.fingerprintHash}`;
  const sha256 = crypto
    .createHash('sha256')
    .update(
      `${SVU_SCHEMA_VERSION}|${seq}|${tokenId}|${params.tokenClass}|${driftScore}|${vectorId}|${params.actorKey}|${params.dedupeKey}|${prevHash}`
    )
    .digest('hex');

  const token: SvuNoveltyToken = {
    schemaVersion: SVU_SCHEMA_VERSION,
    seq,
    tokenId,
    class: params.tokenClass,
    tokenClass: params.tokenClass,
    driftScore,
    vectorId,
    sha256,
    rarity: RARITY_BY_CLASS[params.tokenClass],
    dedupeKey: params.dedupeKey,
    actorKey: params.actorKey,
    family: params.family,
    epoch: params.epoch,
    fingerprintHash: params.fingerprintHash,
    evidence: {
      hits: params.hits,
      vantagePoints: params.vantagePoints,
      drift: driftScore,
      score: params.score,
      note: params.note
    },
    mintedAt,
    prevHash,
    chainHash: sha256
  };

  store.svuTokens.push(token);
  store.svuDedupeIndex[params.dedupeKey] = seq;
  store.headHash = sha256;
  try {
    appendPartnerflowEvent({
      type: 'SVU_NOVELTY_MINTED',
      domain: 'drsdairfna.online',
      timestamp: mintedAt,
      payload: {
        schemaVersion: SVU_SCHEMA_VERSION,
        tokenId,
        class: params.tokenClass,
        tokenClass: params.tokenClass,
        driftScore,
        vectorId,
        sha256,
        rarity: token.rarity,
        actorKey: params.actorKey,
        family: params.family,
        epoch: params.epoch,
        svuChainHash: sha256
      }
    });
  } catch {}
  return token;
}

/**
 * 5. Deterministic per-recipient catalog ordering (same factual content, unique item sequence per marker).
 * Ensures downstream copies remain traceable even if `_provenance.marker` is stripped.
 */
function buildWatermarkedCatalog(marker: string) {
  const items = [...PUBLIC_CATALOG_ITEMS];
  // Deterministic Fisher-Yates shuffle seeded by SHA-256(marker)
  let seed = crypto.createHash('sha256').update(`order:${marker}`).digest();
  for (let i = items.length - 1; i > 0; i--) {
    const j = seed[i % seed.length] % (i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
    seed = crypto.createHash('sha256').update(seed).digest();
  }
  const contentHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(items.map((x) => x.id)))
    .digest('hex')
    .slice(0, 16);

  return { items, contentHash };
}

/**
 * Reuse active feed token for an actor (never rotate an active token, so provenance stays intact).
 */
export function issueOrReuseWatermarkToken(actorKey: string, family: string, vantagePoint: string): WatermarkRecord {
  const existingActor = store.actors[actorKey];
  if (existingActor?.feedToken && store.watermarksByToken[existingActor.feedToken]) {
    return store.watermarksByToken[existingActor.feedToken];
  }

  const nowIso = new Date().toISOString();
  const token = `ft_${crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${actorKey}:${nowIso}:${crypto.randomBytes(8).toString('hex')}`)
    .digest('hex')
    .slice(0, 24)}`;
  const marker = `wm_${crypto
    .createHash('sha256')
    .update(`${actorKey}:${vantagePoint}:${token}`)
    .digest('hex')
    .slice(0, 12)}`;

  const { contentHash } = buildWatermarkedCatalog(marker);
  const rec: WatermarkRecord = {
    token,
    marker,
    actorKey,
    family,
    vantagePoint,
    contentHash,
    issuedAt: nowIso,
    servedCount: 0,
    lastServedAt: null
  };

  store.watermarksByToken[token] = rec;
  store.watermarksByMarker[marker] = token;
  if (existingActor) {
    existingActor.feedToken = token;
    existingActor.feedMarker = marker;
    existingActor.feedIssuedAt = nowIso;
  }
  scheduleSave();
  return rec;
}

function recordRungIntervention(rung: PipeRung, actorKey: string): void {
  const bucket = store.effectiveness[rung];
  if (!bucket) return;
  bucket.interventions += 1;
  if (!bucket.distinctActors.includes(actorKey)) {
    bucket.distinctActors.push(actorKey);
    if (bucket.distinctActors.length > 2000) bucket.distinctActors.shift();
  }
}

function markActorConversion(actorKey: string): void {
  const actor = store.actors[actorKey];
  if (!actor) return;
  actor.m2mConverted = true;
  for (const rungKey of Object.keys(store.effectiveness) as PipeRung[]) {
    const bucket = store.effectiveness[rungKey];
    if (bucket.distinctActors.includes(actorKey) && !bucket.convertedActors.includes(actorKey)) {
      bucket.convertedActors.push(actorKey);
    }
  }
}

export interface ObserveRequestInput {
  userAgent: string;
  path: string;
  method?: string;
  vantagePoint?: string;
  asn?: string;
  ja4?: string;
  acceptLanguage?: string;
  secChUa?: string;
  secChUaPlatform?: string;
  secChUaMobile?: string;
  acceptEncoding?: string;
  httpProtocol?: string;
  clientIp?: string;
  cfVerifiedBot?: boolean;
  hasValidM2mPayment?: boolean;
}

export type ObservedCohortId =
  | 'SPOOFED_INDEXER_IMPERSONATOR'
  | 'BYTEDANCE_AS138699'
  | 'US_AI_LABS'
  | 'CLOUD_SCRIPT_AS14061'
  | 'RESIDENTIAL_HEADLESS_AS7922'
  | 'PROTECTED_INDEXER'
  | 'CLEAN_HUMAN'
  | 'OTHER_AUTOMATED';

export type SubstationId =
  | 'SUB-01-YBL-STEMS'
  | 'SUB-02-DRS-LATENT'
  | 'SUB-04-PERIMETER-CREDENTIAL';

export const TRUST_WALLET_ETH_RECEIVER = resolveTrustWalletReceivers().ethAddressDisplay;
export const TRUST_WALLET_SOL_RECEIVER = resolveTrustWalletReceivers().solAddress;

export const BASE_ETH_TOLL_WEI = 15_000_000_000_000n; // 0.000015 ETH
export const BASE_SOL_TOLL_LAMPORTS = 50_000n; // 0.000050 SOL

export function classifyCohortAndSubstation(
  ua: string,
  asn: string,
  reqPath: string,
  context?: { ja4?: string; cfVerifiedBot?: boolean; isSpoofing?: boolean }
): { cohort: ObservedCohortId; substation: SubstationId; isCredentialLockPath: boolean } {
  const uaLow = ua.toLowerCase();
  const asnUp = (asn || 'AS0').split(/\s+/)[0].toUpperCase();
  const pathLow = reqPath.toLowerCase();

  const isCredentialLockPath =
    /^\/(\.env|vault\/credentials|vault\/|wp-login|wp-admin|xmlrpc\.php|\.git)/i.test(pathLow);

  const substation: SubstationId = isCredentialLockPath
    ? 'SUB-04-PERIMETER-CREDENTIAL'
    : /^\/(stems|audio|content\/stems)/i.test(pathLow)
    ? 'SUB-01-YBL-STEMS'
    : 'SUB-02-DRS-LATENT';

  const idxCheck = matchProtectedSearchIndexer(ua, {
    asn: asnUp,
    ja4: context?.ja4,
    path: reqPath,
    cfVerifiedBot: context?.cfVerifiedBot
  });

  if (idxCheck.isProtected) {
    return { cohort: 'PROTECTED_INDEXER', substation, isCredentialLockPath };
  }
  if (idxCheck.isSpoofedIndexer) {
    return { cohort: 'SPOOFED_INDEXER_IMPERSONATOR', substation, isCredentialLockPath };
  }
  if (/AS138699|AS394089/.test(asnUp) || /bytespider|tiktok/.test(uaLow)) {
    return { cohort: 'BYTEDANCE_AS138699', substation, isCredentialLockPath };
  }
  if (/AS8075|AS16509|AS32934/.test(asnUp) || /gptbot|oai-searchbot|chatgpt|claudebot|claude-web|anthropic|facebookexternalhit|meta-external/.test(uaLow)) {
    return { cohort: 'US_AI_LABS', substation, isCredentialLockPath };
  }
  if (/AS14061/.test(asnUp) || /scrapy|curl\/|python-requests|aiohttp|wget\/|httpx|libwww-perl/.test(uaLow)) {
    return { cohort: 'CLOUD_SCRIPT_AS14061', substation, isCredentialLockPath };
  }
  if (/AS7922/.test(asnUp) || /headlesschrome|puppeteer|playwright|searchengine\/2\.0/.test(uaLow)) {
    return { cohort: 'RESIDENTIAL_HEADLESS_AS7922', substation, isCredentialLockPath };
  }
  if (
    !context?.isSpoofing &&
    !DATACENTER_CRAWLER_ASN_RE.test(asnUp) &&
    /mozilla\/5\.0/i.test(uaLow) &&
    /chrome\/|safari\/|firefox\//i.test(uaLow) &&
    !/bot|crawl|spider|headless/i.test(uaLow)
  ) {
    return { cohort: 'CLEAN_HUMAN', substation, isCredentialLockPath };
  }
  return { cohort: 'OTHER_AUTOMATED', substation, isCredentialLockPath };
}

/**
 * Phase 2 Dual-Protocol 402 Header Builder (with 3x Anti-Spoof Punitive Surge):
 * Emits standard x402 v2 PAYMENT-REQUIRED (Base64 JSON) + Pay Per Crawl `crawler-price` headers.
 * Caught spoofers & mask-rotators pay 3x (`0.000045 ETH` / `0.000150 SOL` / `$0.045 USD`).
 */
export function buildDualProtocol402Headers(
  reqPath: string,
  actorKey: string,
  multiplier: 1 | 3 = 1,
  extra?: {
    spoofDetected?: boolean;
    canaryId?: string;
    tlsNetworkKey?: string;
    contradictions?: string[];
  }
): Record<string, string> {
  const isStemAsset = /^\/(stems|audio|content\/stems)/i.test(reqPath);
  const baseUsd = isStemAsset ? 0.015 : 0.005;
  const effectiveUsd = multiplier === 3 ? Math.max(0.045, baseUsd * 3) : baseUsd;
  const crawlerPriceUsd = effectiveUsd.toFixed(3);
  const ethWei = (BASE_ETH_TOLL_WEI * BigInt(multiplier)).toString();
  const solLamports = (BASE_SOL_TOLL_LAMPORTS * BigInt(multiplier)).toString();

  const x402Payload = {
    x402Version: 2,
    resource: {
      url: reqPath,
      description:
        multiplier === 3
          ? 'Punitive 3x anti-spoof clearance required (UA/TLS/ASN stack contradiction detected)'
          : isStemAsset
          ? 'Protected audio stem & provenance derivative access'
          : 'Structured catalog & telemetry syndication access',
      mimeType: 'application/json'
    },
    accepts: [
      {
        scheme: 'exact',
        network: resolveAlchemyConfig().chain === 'base' ? 'eip155:8453' : 'eip155:1',
        asset: 'NATIVE_ETH',
        amount: ethWei, // 15000000000000 wei (1x) or 45000000000000 wei (3x anti-spoof)
        payTo: resolveTreasuryConfig().addressLower,
        maxTimeoutSeconds: 180
      },
      {
        scheme: 'exact',
        network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        asset: 'NATIVE_SOL',
        amount: solLamports, // 50000 lamports (1x) or 150000 lamports (3x anti-spoof)
        payTo: resolveTreasuryConfig().solanaAddress,
        maxTimeoutSeconds: 180
      }
    ],
    extensions: {
      actorKey,
      tlsNetworkKey: extra?.tlsNetworkKey || null,
      tariffMultiplier: `${multiplier}x`,
      spoofDetected: Boolean(extra?.spoofDetected),
      canaryId: extra?.canaryId || null,
      contradictions: extra?.contradictions || [],
      powChallengeUrl: '/api/intel/pow/challenge',
      powVerifyUrl: '/api/intel/pow/verify',
      m2mVerifyUrl: '/api/payments/m2m/verify',
      termsUrl: '/licensing/terms',
      acceptUrl: '/licensing/accept',
      m2mRouterUrl: '/api/m2m-router/session/open',
      isni: '0000 0005 2901 4366'
    }
  };

  const m2mChallenge = buildM2M402Challenge({
    amountRequiredWei: BASE_ETH_TOLL_WEI,
    multiplier,
    resourcePath: reqPath
  });
  const paymentRequiredB64 = Buffer.from(JSON.stringify(x402Payload), 'utf8').toString('base64');
  const headers: Record<string, string> = {
    ...m2mChallenge.headers,
    'PAYMENT-REQUIRED': paymentRequiredB64,
    'crawler-price': crawlerPriceUsd,
    'crawler-currency': 'USD',
    'X-Tariff-Multiplier': `${multiplier}x`,
    'X-JA4-Consistency': 'REQUIRED',
    'X-PoW-Challenge-Url': '/api/intel/pow/challenge',
    'X-Terms-Url': '/licensing/terms',
    'X-M2M-Router': '/api/m2m-router/session/open'
  };

  if (extra?.tlsNetworkKey) {
    headers['X-TLS-Network-Key'] = extra.tlsNetworkKey;
  }
  if (multiplier === 3 || extra?.spoofDetected) {
    headers['X-Spoof-Surge'] = '3x-PUNITIVE';
    headers['X-Axiom-Trap'] = 'SPOOF_CANARY_ENGAGED';
  }
  if (extra?.canaryId) {
    headers['X-Canary-Receipt'] = extra.canaryId;
  }

  return headers;
}

export function applyDualProtocol402Headers(
  res: Response,
  reqPath: string,
  actorKey: string,
  multiplier: 1 | 3 = 1,
  extra?: {
    spoofDetected?: boolean;
    canaryId?: string;
    tlsNetworkKey?: string;
    contradictions?: string[];
  }
): void {
  const headers = buildDualProtocol402Headers(reqPath, actorKey, multiplier, extra);
  for (const [k, v] of Object.entries(headers)) {
    res.setHeader(k, v);
  }
}

export interface ForensicCanaryReceipt {
  canaryId: string;
  canarySignature: string;
  tlsNetworkKey: string;
  contradictions: string[];
  spoofStrikes: number;
  maskCountOnTls: number;
  punitiveTollEth: string;
  punitiveTollSol: string;
  punitivePriceUsd: string;
  recordedAt: string;
}

export interface ObserveDecision {
  protectedIndexer: boolean;
  indexerName: string | null;
  cohort: ObservedCohortId;
  substation: SubstationId;
  phase1WafBlock: boolean;
  actorKey: string;
  tlsNetworkKey: string;
  family: string;
  operator: string;
  score: number;
  reasons: string[];
  isSpoofing: boolean;
  isSpoofedIndexer: boolean;
  spoofContradictions: string[];
  maskRotationDetected: boolean;
  punitiveMultiplier: 1 | 3;
  spoofStrikes: number;
  forensicCanary: ForensicCanaryReceipt | null;
  powChallenge: ReturnType<typeof issuePowChallenge> | null;
  rung: PipeRung;
  httpStatus: 200 | 402 | 403 | 429;
  retryAfterSec?: number;
  deduped: boolean;
  epochHits: number;
  drift: number | null;
  mintedTokens: SvuNoveltyToken[];
  feedToken: string | null;
  watermarkMarker: string | null;
  ignoredFeed: boolean;
  dualProtocolHeaders?: Record<string, string>;
  discover: {
    termsUrl: string;
    acceptUrl: string;
    m2mVerifyUrl: string;
    m2mRouterUrl: string;
    powChallengeUrl: string;
    powVerifyUrl: string;
    wellKnownUrl: string;
    feedUrl: string | null;
  };
}

/**
 * Core mechanical pipeline (Gloves-Off Counter-Spoofing Posture):
 * 1) Search indexers verified against official ASNs + non-script JA4 TLS (fake Googlebot/Bingbot caught immediately!)
 * 2) Cross-UA TLS+ASN Identity Pinning (tlsNetworkKey) catches bots rotating User-Agents on the same stack
 * 3) 6-Signal Spoof Contradiction Detector + HMAC Forensic Canary Receipt + 3x Punitive Surge Tariff
 * 4) IP-independent Actor Key + Dedupe Gate (500 hits -> 1 row, 0 extra embeddings)
 * 5) Real cosine drift on fingerprint pivots + Novelty-only capped SVU minting
 * 6) Zero Free Handouts (FREE_REQUESTS_PER_DAY = 0): pay x402 ETH/SOL or solve single-use 16-bit SHA-256 PoW
 */
export function observeBotRequest(input: ObserveRequestInput): ObserveDecision {
  const now = new Date();
  const nowIso = now.toISOString();
  const day = todayUtcDay(now);
  const epochMonth = currentMonthEpoch(now);

  const ua = sanitizeStr(input.userAgent, 320);
  const reqPath = sanitizeStr(input.path || '/', 200);
  const method = sanitizeStr(input.method || 'GET', 16).toUpperCase();
  const vantagePoint = sanitizeStr(input.vantagePoint || 'ybl250.online', 96).toLowerCase();
  const asn = sanitizeStr(input.asn || 'AS0', 32).split(/\s+/)[0].toUpperCase();
  const ja4 = sanitizeStr(input.ja4 || 't13d1516h2_std', 64);
  const acceptLangRaw = sanitizeStr(input.acceptLanguage, 64);
  const secChUaRaw = sanitizeStr(input.secChUa, 128);
  const secChUaPlatform = sanitizeStr(input.secChUaPlatform, 64);
  const secChUaMobile = sanitizeStr(input.secChUaMobile, 16);
  const hasAcceptLanguage = Boolean(acceptLangRaw);
  const hasSecChUa = Boolean(secChUaRaw);
  const hasAcceptEncoding = Boolean(sanitizeStr(input.acceptEncoding, 64));
  const httpProtocol = sanitizeStr(input.httpProtocol || 'http/2', 16);
  const cfVerifiedBot = Boolean(input.cfVerifiedBot);

  store.pipeHealth.totalRequestsObserved += 1;

  const tlsNetworkKey = computeTlsNetworkKey(ja4, asn);

  // STEP 1: Network & TLS-verified search-indexer check (NEVER bare UA)
  const indexerCheck = matchProtectedSearchIndexer(ua, {
    asn,
    ja4,
    path: reqPath,
    cfVerifiedBot
  });

  const { family, operator, uaFamily } = detectBotFamily(ua);
  const spoofCheck = detectSpoofContradictions({
    ua,
    asn,
    ja4,
    reqPath,
    secChUa: secChUaRaw,
    secChUaPlatform,
    secChUaMobile,
    acceptLanguage: acceptLangRaw,
    httpProtocol,
    cfVerifiedBot
  });

  const actorKey = computeActorKey({
    ja4,
    asn,
    uaFamily: indexerCheck.isProtected ? (indexerCheck.indexerName || 'indexer').toLowerCase() : uaFamily,
    hasAcceptLanguage,
    hasSecChUa,
    hasAcceptEncoding,
    httpProtocol
  });

  const baseDiscover = {
    termsUrl: '/licensing/terms',
    acceptUrl: '/licensing/accept',
    m2mVerifyUrl: '/api/payments/m2m/verify',
    m2mRouterUrl: '/api/m2m-router/session/open',
    powChallengeUrl: '/api/intel/pow/challenge',
    powVerifyUrl: '/api/intel/pow/verify',
    wellKnownUrl: '/.well-known/bothunt',
    feedUrl: null as string | null
  };

  if (indexerCheck.isProtected) {
    const { substation } = classifyCohortAndSubstation(ua, asn, reqPath, { ja4, cfVerifiedBot });
    store.pipeHealth.passthroughIndexers += 1;
    recordRungIntervention('passthrough_indexer', actorKey);
    scheduleSave();
    return {
      protectedIndexer: true,
      indexerName: indexerCheck.indexerName,
      cohort: 'PROTECTED_INDEXER',
      substation,
      phase1WafBlock: false,
      actorKey,
      tlsNetworkKey,
      family: (indexerCheck.indexerName || 'indexer').toLowerCase(),
      operator: indexerCheck.indexerName || 'SearchIndexer',
      score: 0,
      reasons: [`-60 verified_search_indexer:${indexerCheck.indexerName}@${asn}`],
      isSpoofing: false,
      isSpoofedIndexer: false,
      spoofContradictions: [],
      maskRotationDetected: false,
      punitiveMultiplier: 1,
      spoofStrikes: 0,
      forensicCanary: null,
      powChallenge: null,
      rung: 'passthrough_indexer',
      httpStatus: 200,
      deduped: true,
      epochHits: 1,
      drift: null,
      mintedTokens: [],
      feedToken: null,
      watermarkMarker: null,
      ignoredFeed: false,
      discover: baseDiscover
    };
  }

  // STEP 2: Cross-UA TLS+ASN Identity Pinning ("Mask-Ripper")
  // Links every UA presented from the same (ja4 + asn) pair so rotating Bytespider -> Android 10 -> Googlebot
  // on the same TLS stack is caught immediately and shares cumulative strike & daily hit counters.
  const tlsPin: TlsIdentityPinRecord = store.tlsPins[tlsNetworkKey] || {
    tlsNetworkKey,
    ja4,
    asn,
    observedUAs: [],
    observedFamilies: [],
    actorKeys: [],
    totalHits: 0,
    dailyHitsDay: day,
    dailyHitsCount: 0,
    spoofStrikes: 0,
    spoofContradictions: [],
    maskRotationDetected: false,
    punitiveMultiplier: 1,
    edgeBanDispatched: false,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso
  };

  if (tlsPin.dailyHitsDay !== day) {
    tlsPin.dailyHitsDay = day;
    tlsPin.dailyHitsCount = 0;
  }
  tlsPin.totalHits += 1;
  tlsPin.dailyHitsCount += 1;
  tlsPin.lastSeenAt = nowIso;

  const trimmedUa = ua.slice(0, 140) || '(empty-ua)';
  if (!tlsPin.observedUAs.includes(trimmedUa) && tlsPin.observedUAs.length < 16) {
    tlsPin.observedUAs.push(trimmedUa);
  }
  const effectiveFamilyTag = indexerCheck.isSpoofedIndexer
    ? `fake-${(indexerCheck.indexerName || 'indexer').toLowerCase()}`
    : family;
  if (!tlsPin.observedFamilies.includes(effectiveFamilyTag) && tlsPin.observedFamilies.length < 12) {
    tlsPin.observedFamilies.push(effectiveFamilyTag);
  }
  if (!tlsPin.actorKeys.includes(actorKey) && tlsPin.actorKeys.length < 16) {
    tlsPin.actorKeys.push(actorKey);
  }

  const activeContradictions = [...spoofCheck.contradictions];

  // Detect mask rotation on the same TLS+ASN stack across different bot/browser personas
  if (tlsPin.observedFamilies.length >= 2 || (tlsPin.observedUAs.length >= 3 && DATACENTER_CRAWLER_ASN_RE.test(asn))) {
    if (!tlsPin.maskRotationDetected) {
      tlsPin.maskRotationDetected = true;
      store.pipeHealth.maskRotationsCaught += 1;
    }
    const rotationReason = `TLS_MASK_ROTATION:${tlsPin.observedFamilies.join('->')}`;
    if (!activeContradictions.includes(rotationReason)) {
      activeContradictions.push(rotationReason);
    }
  }

  const isEffectiveSpoofer = activeContradictions.length > 0 || tlsPin.spoofStrikes > 0 || tlsPin.maskRotationDetected;
  const { cohort, substation, isCredentialLockPath } = classifyCohortAndSubstation(ua, asn, reqPath, {
    ja4,
    cfVerifiedBot,
    isSpoofing: isEffectiveSpoofer
  });

  let forensicCanary: ForensicCanaryReceipt | null = null;
  if (activeContradictions.length > 0) {
    tlsPin.spoofStrikes += 1;
    tlsPin.punitiveMultiplier = 3;
    store.pipeHealth.spoofAttemptsCaught += 1;
    if (spoofCheck.isSpoofedIndexer) {
      store.pipeHealth.fakeIndexersCaught += 1;
    }
    for (const c of activeContradictions) {
      if (!tlsPin.spoofContradictions.includes(c) && tlsPin.spoofContradictions.length < 16) {
        tlsPin.spoofContradictions.push(c);
      }
    }

    const canaryId = `cnry_${crypto
      .createHash('sha256')
      .update(`${tlsNetworkKey}|${nowIso}|${tlsPin.spoofStrikes}`)
      .digest('hex')
      .slice(0, 14)}`;
    const canaryPayload = `${canaryId}|${tlsNetworkKey}|${asn}|${ja4}|${activeContradictions.join(',')}|${nowIso}`;
    const canarySignature = crypto
      .createHmac('sha256', SIGNING_SECRET)
      .update(canaryPayload)
      .digest('hex')
      .slice(0, 32);

    forensicCanary = {
      canaryId,
      canarySignature,
      tlsNetworkKey,
      contradictions: activeContradictions,
      spoofStrikes: tlsPin.spoofStrikes,
      maskCountOnTls: tlsPin.observedUAs.length,
      punitiveTollEth: '0.000045 ETH',
      punitiveTollSol: '0.000150 SOL',
      punitivePriceUsd: '0.045',
      recordedAt: nowIso
    };

    const incident: SpoofIncidentRecord = {
      incidentId: `spf_${crypto.randomBytes(5).toString('hex')}`,
      canaryId,
      canarySignature,
      timestamp: nowIso,
      tlsNetworkKey,
      actorKey,
      ja4,
      asn,
      vantagePoint,
      path: reqPath,
      claimedUa: trimmedUa,
      contradictions: activeContradictions,
      maskCountOnTls: tlsPin.observedUAs.length,
      spoofStrikes: tlsPin.spoofStrikes,
      punitiveTollEth: '0.000045 ETH',
      punitiveTollSol: '0.000150 SOL',
      punitivePriceUsd: '0.045'
    };
    store.spoofIncidents.push(incident);
    try {
      appendPartnerflowEvent({
        type: 'SPOOF_CANARY_ENGAGED',
        domain: vantagePoint,
        timestamp: nowIso,
        payload: {
          incidentId: incident.incidentId,
          canaryId: incident.canaryId,
          tlsNetworkKey,
          asn,
          path: reqPath,
          contradictions: activeContradictions,
          spoofStrikes: tlsPin.spoofStrikes,
          punitivePriceUsd: incident.punitivePriceUsd
        }
      });
    } catch {}
    if (store.spoofIncidents.length > 250) {
      store.spoofIncidents = store.spoofIncidents.slice(-250);
    }

    // 3 strikes on a spoofing TLS+ASN stack -> auto-dispatch Cloudflare edge block if IP known
    if (tlsPin.spoofStrikes >= 3 && !tlsPin.edgeBanDispatched && input.clientIp) {
      tlsPin.edgeBanDispatched = true;
      void dispatchEdgeBounty(
        input.clientIp,
        `3x Spoof Strikes (${tlsNetworkKey} / ${asn} / ${activeContradictions[0] || 'UA_TLS_SPOOF'})`
      );
    }
  }

  store.tlsPins[tlsNetworkKey] = tlsPin;
  const punitiveMultiplier: 1 | 3 = tlsPin.punitiveMultiplier;

  // PHASE 1: Zero-compute WAF credential lock (SUB-04-PERIMETER-CREDENTIAL: /.env, /vault/*)
  if (isCredentialLockPath) {
    store.pipeHealth.dedupedHitsCollapsed += 1;
    store.pipeHealth.embeddingsSavedByDedupe += 1;
    recordRungIntervention('pace_429', actorKey);
    scheduleSave();
    return {
      protectedIndexer: false,
      indexerName: null,
      cohort,
      substation: 'SUB-04-PERIMETER-CREDENTIAL',
      phase1WafBlock: true,
      actorKey,
      tlsNetworkKey,
      family,
      operator,
      score: 98,
      reasons: [
        '+98 phase1_waf_credential_lock (zero-compute block on /.env or /vault/*)',
        ...activeContradictions.map((c) => `+45 spoof:${c}`)
      ],
      isSpoofing: isEffectiveSpoofer,
      isSpoofedIndexer: spoofCheck.isSpoofedIndexer,
      spoofContradictions: activeContradictions,
      maskRotationDetected: tlsPin.maskRotationDetected,
      punitiveMultiplier,
      spoofStrikes: tlsPin.spoofStrikes,
      forensicCanary,
      powChallenge: null,
      rung: 'pace_429',
      httpStatus: 403,
      deduped: true,
      epochHits: 1,
      drift: null,
      mintedTokens: [],
      feedToken: null,
      watermarkMarker: null,
      ignoredFeed: false,
      discover: baseDiscover
    };
  }

  // STEP 3: Explainable 0-100 automation/malice score across signal families + spoof contradictions
  let score = 0;
  const reasons: string[] = [];

  const isKnownBotFamily = !family.startsWith('browser-') && family !== 'unknown-client';
  if (isKnownBotFamily) {
    score += 35;
    reasons.push(`+35 automated_family:${family}`);
  }
  if (spoofCheck.isSpoofedIndexer) {
    score += 65;
    reasons.push(`+65 fake_search_indexer_impersonation:${spoofCheck.claimedIndexer || 'indexer'}`);
  }
  if (activeContradictions.length > 0) {
    const spoofPenalty = Math.min(60, activeContradictions.length * 25);
    score += spoofPenalty;
    for (const c of activeContradictions) {
      reasons.push(`+25 spoof_contradiction:${c}`);
    }
  }
  if (tlsPin.maskRotationDetected) {
    score += 30;
    reasons.push(`+30 cross_ua_tls_mask_rotation:${tlsPin.observedUAs.length}_masks`);
  }
  if (/chrome\/\d+/i.test(ua) && !hasSecChUa) {
    score += 20;
    reasons.push('+20 chrome_ua_missing_sec_ch_ua');
  }
  if (/mozilla\/5\.0/i.test(ua) && !hasAcceptLanguage) {
    score += 15;
    reasons.push('+15 browser_ua_missing_accept_language');
  }
  if (/^(AS138699|AS394089|AS16509|AS8075|AS14061|AS32934)$/i.test(asn)) {
    score += 15;
    reasons.push(`+15 hosting_or_ai_asn:${asn}`);
  }
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    score += 10;
    reasons.push(`+10 non_read_method:${method}`);
  }
  score = Math.min(100, score);

  // Clean human browser passes straight through ONLY if zero spoof signals and genuine consumer stack
  if (score < 20 && !isKnownBotFamily && !isEffectiveSpoofer && cohort === 'CLEAN_HUMAN') {
    store.pipeHealth.passthroughClean += 1;
    recordRungIntervention('passthrough_clean', actorKey);
    scheduleSave();
    return {
      protectedIndexer: false,
      indexerName: null,
      cohort: 'CLEAN_HUMAN',
      substation,
      phase1WafBlock: false,
      actorKey,
      tlsNetworkKey,
      family,
      operator,
      score,
      reasons: reasons.length > 0 ? reasons : ['0 verified_clean_human_browser'],
      isSpoofing: false,
      isSpoofedIndexer: false,
      spoofContradictions: [],
      maskRotationDetected: false,
      punitiveMultiplier: 1,
      spoofStrikes: 0,
      forensicCanary: null,
      powChallenge: null,
      rung: 'passthrough_clean',
      httpStatus: 200,
      deduped: true,
      epochHits: 1,
      drift: null,
      mintedTokens: [],
      feedToken: null,
      watermarkMarker: null,
      ignoredFeed: false,
      discover: baseDiscover
    };
  }

  // STEP 4: Load/Create Actor Profile & bind to cross-UA TLS daily hit count so UA rotators cannot evade limits
  const isNewActor = !store.actors[actorKey];
  const actor: ActorProfile = store.actors[actorKey] || {
    actorKey,
    family,
    operator,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
    vantagePoints: [],
    totalHits: 0,
    uniqueEpochs: 0,
    dailyHitsDay: day,
    dailyHitsCount: 0,
    dailyNovelEpochsDay: day,
    dailyNovelEpochsCount: 0,
    lastVector: null,
    lastFingerprintHash: null,
    lastDrift: null,
    feedToken: null,
    feedMarker: null,
    feedIssuedAt: null,
    feedServedCount: 0,
    rawHitsSinceFeedIssued: 0,
    ignoredFeed: false,
    termsAcceptedHash: null,
    termsAcceptedAt: null,
    m2mConverted: false,
    lastRung: 'toll_402'
  };

  if (actor.dailyHitsDay !== day) {
    actor.dailyHitsDay = day;
    actor.dailyHitsCount = 0;
  }
  if (actor.dailyNovelEpochsDay !== day) {
    actor.dailyNovelEpochsDay = day;
    actor.dailyNovelEpochsCount = 0;
  }

  actor.totalHits += 1;
  actor.dailyHitsCount = Math.max(actor.dailyHitsCount + 1, tlsPin.dailyHitsCount);
  actor.lastSeenAt = nowIso;
  actor.family = effectiveFamilyTag;
  actor.operator = spoofCheck.isSpoofedIndexer ? `Spoofed-${spoofCheck.claimedIndexer}` : operator;

  const addedNewVantage = !actor.vantagePoints.includes(vantagePoint);
  if (addedNewVantage) {
    actor.vantagePoints.push(vantagePoint);
  }

  if (actor.feedToken && !reqPath.startsWith('/feed/')) {
    actor.rawHitsSinceFeedIssued += 1;
    if (actor.rawHitsSinceFeedIssued >= 2 && actor.feedServedCount === 0) {
      actor.ignoredFeed = true;
    }
  }

  const rateBucket = bucketRate(actor.dailyHitsCount);
  const pathGroup = reqPath.split('/').slice(0, 3).join('/') || '/';
  const canonicalFingerprint = [
    `fam:${effectiveFamilyTag}`,
    `asn:${asn}`,
    `ja4:${ja4.slice(0, 24)}`,
    `al:${hasAcceptLanguage ? 1 : 0}`,
    `ch:${hasSecChUa ? 1 : 0}`,
    `ae:${hasAcceptEncoding ? 1 : 0}`,
    `spf:${isEffectiveSpoofer ? 1 : 0}`,
    `rate:${rateBucket}`,
    `path:${pathGroup}`
  ].join('|');

  const fingerprintHash = crypto
    .createHash('sha256')
    .update(canonicalFingerprint)
    .digest('hex')
    .slice(0, 16);

  const epochKey = `${actorKey}:${fingerprintHash}:${day}`;
  const existingEpoch = store.observations[epochKey];
  const mintedTokens: SvuNoveltyToken[] = [];

  let deduped = false;
  let drift: number | null = null;
  let epochHits = 1;

  // Dedupe Gate — 500 identical hits collapse into 1 row + 0 extra embeddings
  if (existingEpoch) {
    deduped = true;
    existingEpoch.hits += 1;
    existingEpoch.worstScore = Math.max(existingEpoch.worstScore, score);
    existingEpoch.lastSeenAt = nowIso;
    if (!existingEpoch.vantagePoints.includes(vantagePoint)) {
      existingEpoch.vantagePoints.push(vantagePoint);
    }
    if (!existingEpoch.paths.includes(reqPath) && existingEpoch.paths.length < 10) {
      existingEpoch.paths.push(reqPath);
    }
    epochHits = existingEpoch.hits;
    drift = existingEpoch.drift;
    store.pipeHealth.dedupedHitsCollapsed += 1;
    store.pipeHealth.embeddingsSavedByDedupe += 1;
  } else {
    if (store.dailyVectorDay !== day) {
      store.dailyVectorDay = day;
      store.dailyVectorCount = 0;
    }
    const canVectorize =
      store.dailyVectorCount < DAILY_VECTOR_CAP &&
      actor.dailyNovelEpochsCount < MAX_NOVEL_EPOCHS_PER_ACTOR_DAY;
    let vectorized = false;

    if (canVectorize) {
      const nextVec = computeBehavioralVector(canonicalFingerprint);
      drift = cosineDistance(actor.lastVector, nextVec);
      actor.lastVector = nextVec;
      actor.lastDrift = drift;
      actor.dailyNovelEpochsCount += 1;
      store.dailyVectorCount += 1;
      store.pipeHealth.embeddingsExecuted += 1;
      vectorized = true;
      const vectorId = `vec_${actorKey}_${fingerprintHash}`;
      const vecRecord: BehavioralVectorRecord = {
        id: vectorId,
        values: nextVec,
        metadata: {
          actorKey,
          family: effectiveFamilyTag,
          fingerprintHash,
          day,
          createdAt: nowIso
        }
      };
      store.vectorIndex[vectorId] = vecRecord;
      void mirrorVectorToCloudflareIfConfigured(vecRecord);
    } else {
      store.pipeHealth.embeddingsSavedByDedupe += 1;
    }

    actor.lastFingerprintHash = fingerprintHash;
    actor.uniqueEpochs += 1;

    store.observations[epochKey] = {
      key: epochKey,
      actorKey,
      fingerprintHash,
      day,
      family: effectiveFamilyTag,
      operator: actor.operator,
      vantagePoints: [vantagePoint],
      paths: [reqPath],
      asn,
      ja4,
      uaFamily,
      rateBucket,
      worstScore: score,
      hits: 1,
      drift,
      vectorized,
      reasons,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso
    };
  }

  store.actors[actorKey] = actor;

  // STEP 5: Novelty-only SVU token minting (never on volume; hard-capped at 10,000)
  if (isNewActor) {
    const t = tryMintNoveltySvu({
      tokenClass: 'genesis',
      dedupeKey: `genesis:${actorKey}`,
      actorKey,
      family: effectiveFamilyTag,
      epoch: epochMonth,
      fingerprintHash,
      hits: actor.totalHits,
      vantagePoints: actor.vantagePoints.length,
      drift,
      score,
      note: isEffectiveSpoofer
        ? `Caught spoofing actor (${effectiveFamilyTag} on ${asn})`
        : `First sighting of actor (${effectiveFamilyTag})`
    });
    if (t) mintedTokens.push(t);
  }

  const famToken = tryMintNoveltySvu({
    tokenClass: 'family',
    dedupeKey: `family:${effectiveFamilyTag}:${epochMonth}`,
    actorKey,
    family: effectiveFamilyTag,
    epoch: epochMonth,
    fingerprintHash,
    hits: epochHits,
    vantagePoints: actor.vantagePoints.length,
    drift,
    score,
    note: `Bot family "${effectiveFamilyTag}" historical epoch ${epochMonth}`
  });
  if (famToken) mintedTokens.push(famToken);

  if ((drift !== null && drift >= PIVOT_DRIFT_THRESHOLD) || tlsPin.maskRotationDetected) {
    const pivotToken = tryMintNoveltySvu({
      tokenClass: 'pivot',
      dedupeKey: tlsPin.maskRotationDetected
        ? `pivot:maskrot:${tlsNetworkKey}:${tlsPin.observedFamilies.length}`
        : `pivot:${actorKey}:${fingerprintHash}`,
      actorKey,
      family: effectiveFamilyTag,
      epoch: epochMonth,
      fingerprintHash,
      hits: epochHits,
      vantagePoints: actor.vantagePoints.length,
      drift,
      score,
      note: tlsPin.maskRotationDetected
        ? `Cross-UA mask rotation caught on ${tlsNetworkKey} (${tlsPin.observedFamilies.join(' -> ')})`
        : `Behavioral pivot detected (cosine drift ${(drift ?? 0).toFixed(3)})`
    });
    if (pivotToken) mintedTokens.push(pivotToken);
  }

  if (actor.vantagePoints.length >= 2) {
    const corrToken = tryMintNoveltySvu({
      tokenClass: 'correlation',
      dedupeKey: `correlation:${actorKey}:${actor.vantagePoints.length}`,
      actorKey,
      family: effectiveFamilyTag,
      epoch: epochMonth,
      fingerprintHash,
      hits: actor.totalHits,
      vantagePoints: actor.vantagePoints.length,
      drift,
      score,
      note: `Cross-domain actor correlated across ${actor.vantagePoints.length} vantage points`
    });
    if (corrToken) mintedTokens.push(corrToken);
  }

  // STEP 6: Gloves-Off Forced Extraction Ladder (FREE_REQUESTS_PER_DAY = 0)
  // No free data handouts: pay x402 ETH/SOL (3x punitive surge on spoofers) or solve single-use 16-bit SHA-256 PoW
  const wm = issueOrReuseWatermarkToken(actorKey, effectiveFamilyTag, vantagePoint);
  const isStemPath = /^\/(stems|audio|content\/stems)/i.test(reqPath);
  const paceLimit = isEffectiveSpoofer ? 3 : PACE_AFTER_UNPAID_ATTEMPTS;

  let rung: PipeRung;
  let httpStatus: 200 | 402 | 429;
  let retryAfterSec: number | undefined;

  if (input.hasValidM2mPayment) {
    rung = 'feed';
    httpStatus = 200;
    store.pipeHealth.fedWatermarked += 1;
  } else if (tlsPin.dailyHitsCount > paceLimit) {
    rung = 'pace_429';
    httpStatus = 429;
    const overage = tlsPin.dailyHitsCount - paceLimit;
    const baseWait = isEffectiveSpoofer ? 120 : 30;
    retryAfterSec = Math.min(MAX_RETRY_AFTER_SEC, baseWait * Math.min(30, overage));
    store.pipeHealth.paced429 += 1;
  } else {
    rung = 'toll_402';
    httpStatus = 402;
    store.pipeHealth.tolled402 += 1;
    if (punitiveMultiplier === 3) {
      store.pipeHealth.punitive3xTollsIssued += 1;
    }
  }

  actor.lastRung = rung;
  recordRungIntervention(rung, actorKey);
  scheduleSave();

  const powChallenge =
    httpStatus === 402 && !isStemPath && tlsPin.spoofStrikes < 3
      ? issuePowChallenge(tlsNetworkKey, reqPath)
      : null;

  const dualProtocolHeaders =
    httpStatus === 402
      ? buildDualProtocol402Headers(reqPath, actorKey, punitiveMultiplier, {
          spoofDetected: isEffectiveSpoofer,
          canaryId: forensicCanary?.canaryId,
          tlsNetworkKey,
          contradictions: activeContradictions
        })
      : undefined;

  return {
    protectedIndexer: false,
    indexerName: null,
    cohort,
    substation,
    phase1WafBlock: false,
    actorKey,
    tlsNetworkKey,
    family: effectiveFamilyTag,
    operator: actor.operator,
    score,
    reasons,
    isSpoofing: isEffectiveSpoofer,
    isSpoofedIndexer: spoofCheck.isSpoofedIndexer,
    spoofContradictions: activeContradictions,
    maskRotationDetected: tlsPin.maskRotationDetected,
    punitiveMultiplier,
    spoofStrikes: tlsPin.spoofStrikes,
    forensicCanary,
    powChallenge,
    rung,
    httpStatus,
    retryAfterSec,
    deduped,
    epochHits,
    drift,
    mintedTokens,
    feedToken: wm.token,
    watermarkMarker: wm.marker,
    ignoredFeed: actor.ignoredFeed,
    dualProtocolHeaders,
    discover: {
      ...baseDiscover,
      feedUrl: `/feed/${wm.token}`
    }
  };
}

/**
 * Verifies either:
 * 1) Signed on-chain ETH/SOL x402 payment token (`X-M2M-Payment-Token` / `PAYMENT-SIGNATURE`) meeting the 1x or 3x punitive tariff, OR
 * 2) Single-use 16-bit SHA-256 Hashcash Proof-of-Work (`X-Hashcash-Proof`, allowed for 1 non-stem catalog operation when strikes < 3).
 */
function verifyPaidOrPowClearance(params: {
  req: Request;
  reqPath: string;
  tlsNetworkKey: string;
  punitiveMultiplier: 1 | 3;
  spoofStrikes: number;
}):
  | {
      authorized: true;
      mode: 'ONCHAIN_X402' | 'HASHCASH_POW';
      chain?: 'ethereum' | 'solana';
      txRef?: string;
      chargedUsd: string;
      expiresAt?: string;
      reason?: string;
    }
  | {
      authorized: false;
      reason: string;
    } {
  const { req, reqPath, tlsNetworkKey, punitiveMultiplier, spoofStrikes } = params;
  const isStem = /^\/(stems|audio|content\/stems)/i.test(reqPath);

  const paymentHeader = String(
    req.headers['x-m2m-payment-token'] ||
      req.headers['payment-signature'] ||
      req.headers['authorization'] ||
      req.body?.paymentToken ||
      ''
  ).trim();

  if (paymentHeader) {
    const paidCheck = verifySignedM2mPaymentToken(paymentHeader);
    if (!paidCheck.valid) {
      return { authorized: false, reason: `INVALID_PAYMENT_TOKEN:${paidCheck.reason || 'REJECTED'}` };
    }
    const minEthWei = BASE_ETH_TOLL_WEI * BigInt(punitiveMultiplier);
    const minSolLamports = BASE_SOL_TOLL_LAMPORTS * BigInt(punitiveMultiplier);
    let paidAtomic = 0n;
    try {
      paidAtomic = BigInt(paidCheck.paidAtomic || '0');
    } catch {
      paidAtomic = 0n;
    }
    if (paidCheck.chain === 'ethereum' && paidAtomic < minEthWei) {
      return {
        authorized: false,
        reason: `INSUFFICIENT_PUNITIVE_ETH_TOLL:paid_${paidAtomic.toString()}_wei_need_${minEthWei.toString()}_wei`
      };
    }
    if (paidCheck.chain === 'solana' && paidAtomic < minSolLamports) {
      return {
        authorized: false,
        reason: `INSUFFICIENT_PUNITIVE_SOL_TOLL:paid_${paidAtomic.toString()}_lamports_need_${minSolLamports.toString()}_lamports`
      };
    }

    const baseUsd = isStem ? 0.015 : 0.005;
    const chargedUsd = (punitiveMultiplier === 3 ? Math.max(0.045, baseUsd * 3) : baseUsd).toFixed(3);
    return {
      authorized: true,
      mode: 'ONCHAIN_X402',
      chain: paidCheck.chain,
      txRef: paidCheck.txRef,
      chargedUsd,
      expiresAt: paidCheck.expiresAt
    };
  }

  const powHeader = String(req.headers['x-hashcash-proof'] || req.body?.hashcashProof || '').trim();
  if (powHeader) {
    if (isStem) {
      return { authorized: false, reason: 'POW_DISABLED_ON_AUDIO_STEMS_ONCHAIN_PAYMENT_REQUIRED' };
    }
    if (spoofStrikes >= 3) {
      return { authorized: false, reason: 'POW_REVOKED_FOR_3_STRIKE_SPOOFER_ONCHAIN_3X_SURGE_ONLY' };
    }
    const powCheck = consumeSingleUsePowProof(powHeader, tlsNetworkKey);
    if (!powCheck.valid) {
      return { authorized: false, reason: `INVALID_POW_PROOF:${powCheck.reason || 'REJECTED'}` };
    }
    return {
      authorized: true,
      mode: 'HASHCASH_POW',
      chargedUsd: '0.000'
    };
  }

  return {
    authorized: false,
    reason:
      punitiveMultiplier === 3
        ? 'SPOOFER_CAUGHT_3X_PUNITIVE_X402_TOLL_REQUIRED'
        : 'MANDATORY_X402_PAYMENT_OR_SINGLE_USE_HASHCASH_POW_REQUIRED'
  };
}

export function getSvuSupplySnapshot() {
  const byClass: Record<SvuTokenClass, number> = {
    genesis: 0,
    family: 0,
    pivot: 0,
    correlation: 0,
    conversion: 0
  };
  for (const t of store.svuTokens) {
    const cls = (t.class || t.tokenClass) as SvuTokenClass;
    if (VALID_SVU_CLASSES.has(cls)) {
      byClass[cls] = (byClass[cls] || 0) + 1;
    }
  }
  const minted = store.svuTokens.length;
  return {
    schemaVersion: SVU_SCHEMA_VERSION,
    minted,
    maxSupply: SVU_MAX_SUPPLY,
    remainingSupply: Math.max(0, SVU_MAX_SUPPLY - minted),
    saturation: Number((minted / SVU_MAX_SUPPLY).toFixed(4)),
    headHash: store.headHash,
    byClass,
    recentTokens: store.svuTokens.slice(-20).reverse()
  };
}

function evaluateSvuRecordSchemaReadOnly(raw: unknown): {
  isNewSchema: boolean;
  timestamp: string | null;
  class: SvuTokenClass | null;
  driftScore: number | null;
  vectorId: string | null;
  sha256: string | null;
} {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const hasExplicitClass =
    typeof rec.class === 'string' && VALID_SVU_CLASSES.has(rec.class as SvuTokenClass);
  const hasExplicitDriftScore =
    typeof rec.driftScore === 'number' && Number.isFinite(rec.driftScore);
  const hasExplicitVectorId =
    typeof rec.vectorId === 'string' && rec.vectorId.trim().length > 0;
  const hasExplicitSha256 =
    typeof rec.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(rec.sha256);

  const isNewSchema =
    hasExplicitClass && hasExplicitDriftScore && hasExplicitVectorId && hasExplicitSha256;

  const resolvedClass: SvuTokenClass | null = hasExplicitClass
    ? (rec.class as SvuTokenClass)
    : typeof rec.tokenClass === 'string' && VALID_SVU_CLASSES.has(rec.tokenClass as SvuTokenClass)
      ? (rec.tokenClass as SvuTokenClass)
      : null;

  const resolvedDrift: number | null = hasExplicitDriftScore
    ? rec.driftScore
    : typeof rec.evidence?.drift === 'number' && Number.isFinite(rec.evidence.drift)
      ? rec.evidence.drift
      : null;

  const resolvedTimestamp: string | null =
    typeof rec.mintedAt === 'string'
      ? rec.mintedAt
      : typeof rec.timestamp === 'string'
        ? rec.timestamp
        : null;

  return {
    isNewSchema,
    timestamp: resolvedTimestamp,
    class: resolvedClass,
    driftScore: resolvedDrift,
    vectorId: hasExplicitVectorId ? String(rec.vectorId) : null,
    sha256: hasExplicitSha256 ? String(rec.sha256) : null
  };
}

/**
 * STRICT READ-ONLY SVU HEALTH SNAPSHOT (GET /api/audit/svu-health).
 * Invariant: Does NOT alter any balances, counters, disk files, or Vectorize records.
 */
export async function getReadOnlySvuHealthSnapshot() {
  const byClass: Record<SvuTokenClass, number> = {
    genesis: 0,
    family: 0,
    pivot: 0,
    correlation: 0,
    conversion: 0
  };

  let legacyCount = 0;
  for (const token of store.svuTokens) {
    const inspected = evaluateSvuRecordSchemaReadOnly(token);
    if (inspected.class) {
      byClass[inspected.class] += 1;
    }
    if (!inspected.isNewSchema) {
      legacyCount += 1;
    }
  }

  const today = todayUtcDay();
  let observedTodayVectors = 0;
  for (const obs of Object.values(store.observations)) {
    if (obs && obs.day === today && obs.vectorized === true) {
      observedTodayVectors += 1;
    }
  }
  const trackedTodayVectors = store.dailyVectorDay === today ? store.dailyVectorCount : 0;
  const todayVectorCount = Math.max(trackedTodayVectors, observedTodayVectors);

  // Select an existing vectorId for a strictly read-only getByIds probe (never writes or mutates)
  const knownVectorIds = Object.keys(store.vectorIndex || {});
  const latestNewSchemaVectorId = [...store.svuTokens]
    .reverse()
    .map((t) => (typeof t.vectorId === 'string' && t.vectorId.trim() ? t.vectorId.trim() : null))
    .find((id): id is string => Boolean(id));
  const sampleVectorId = latestNewSchemaVectorId || knownVectorIds[0] || null;
  const probeIds = sampleVectorId ? [sampleVectorId] : ['__svu_readonly_probe__'];

  const vectorizeStatus = await vectorizeGetByIdsReadOnly(probeIds);
  const sampleGetByIdsPassing = sampleVectorId
    ? vectorizeStatus.reachable &&
      vectorizeStatus.vectors.length === 1 &&
      vectorizeStatus.vectors[0].id === sampleVectorId &&
      Array.isArray(vectorizeStatus.vectors[0].values) &&
      vectorizeStatus.vectors[0].values.length === 64
    : vectorizeStatus.reachable && Array.isArray(vectorizeStatus.vectors);

  const recentEvents = store.svuTokens
    .slice(-10)
    .reverse()
    .map((token) => {
      const inspected = evaluateSvuRecordSchemaReadOnly(token);
      return {
        timestamp: inspected.timestamp,
        class: inspected.class,
        driftScore: inspected.driftScore,
        vectorId: inspected.vectorId,
        isNewSchema: inspected.isNewSchema,
        ...(typeof token.source === 'string' ? { source: token.source } : {})
      };
    });

  return {
    schemaVersion: SVU_SCHEMA_VERSION,
    totalMinted: store.svuTokens.length,
    cap: SVU_MAX_SUPPLY,
    byClass,
    legacyCount,
    todayVectorCount,
    dailyVectorCap: DAILY_VECTOR_CAP,
    driftConfig: {
      pivotDriftThreshold: PIVOT_DRIFT_THRESHOLD,
      vectorize: {
        binding: vectorizeStatus.binding,
        indexName: vectorizeStatus.indexName,
        provider: vectorizeStatus.provider,
        reachable: vectorizeStatus.reachable,
        sampleGetByIdsPassing,
        getByIdsCheck: {
          sampleId: sampleVectorId,
          passing: sampleGetByIdsPassing,
          returnedDimensions:
            vectorizeStatus.vectors[0] && Array.isArray(vectorizeStatus.vectors[0].values)
              ? vectorizeStatus.vectors[0].values.length
              : 0
        }
      }
    },
    recentEvents
  };
}

export function getEffectivenessSnapshot() {
  const rungs: PipeRung[] = ['feed', 'toll_402', 'pace_429', 'passthrough_indexer', 'passthrough_clean'];
  const byRung = rungs.map((r) => {
    const rec = store.effectiveness[r];
    const actors = rec.distinctActors.length;
    const conversions = rec.convertedActors.length;
    const conversionRate = actors > 0 ? Number((conversions / actors).toFixed(4)) : 0;
    return {
      rung: r,
      interventions: rec.interventions,
      distinctActors: actors,
      conversions,
      conversionRate
    };
  });
  const best = [...byRung]
    .filter((r) => r.rung === 'feed' || r.rung === 'toll_402' || r.rung === 'pace_429')
    .sort((a, b) => b.conversionRate - a.conversionRate)[0];

  return {
    basis: 'distinct_actors_not_raw_hits',
    byRung,
    bestLever: best && best.conversions > 0 ? best.rung : 'collecting_signals'
  };
}

export function getCounterSpoofSnapshot() {
  const pinnedSpoofers = Object.values(store.tlsPins)
    .filter((p) => p.spoofStrikes > 0 || p.maskRotationDetected || p.observedFamilies.length >= 2)
    .sort((a, b) => b.spoofStrikes - a.spoofStrikes || b.totalHits - a.totalHits)
    .slice(0, 30);

  return {
    posture: 'GLOVES_OFF_ZERO_FREE_ALLOWANCE_3X_ANTI_SPOOF_SURGE',
    freeRequestsPerDay: FREE_REQUESTS_PER_DAY,
    spoofSurgeMultiplier: SPOOF_SURGE_MULTIPLIER,
    powDifficultyBits: POW_DIFFICULTY_BITS,
    baseTariff: {
      eth: '0.000015 ETH',
      sol: '0.000050 SOL',
      catalogUsd: '0.005',
      stemsUsd: '0.015'
    },
    punitive3xTariff: {
      eth: '0.000045 ETH',
      sol: '0.000150 SOL',
      usd: '0.045'
    },
    counters: {
      spoofAttemptsCaught: store.pipeHealth.spoofAttemptsCaught,
      fakeIndexersCaught: store.pipeHealth.fakeIndexersCaught,
      maskRotationsCaught: store.pipeHealth.maskRotationsCaught,
      punitive3xTollsIssued: store.pipeHealth.punitive3xTollsIssued,
      powChallengesSolved: store.pipeHealth.powChallengesSolved,
      activeTlsPins: Object.keys(store.tlsPins).length,
      flaggedSpooferPins: pinnedSpoofers.length
    },
    pinnedSpoofers,
    recentSpoofIncidents: store.spoofIncidents.slice(-25).reverse()
  };
}

export function getIntelligenceEngineOverview() {
  const actors = Object.values(store.actors)
    .sort((a, b) => b.totalHits - a.totalHits)
    .slice(0, 40)
    .map((a) => ({
      actorKey: a.actorKey,
      family: a.family,
      operator: a.operator,
      vantagePoints: a.vantagePoints,
      totalHits: a.totalHits,
      uniqueEpochs: a.uniqueEpochs,
      dailyHitsCount: a.dailyHitsCount,
      lastDrift: a.lastDrift,
      lastRung: a.lastRung,
      firstSeenAt: a.firstSeenAt,
      lastSeenAt: a.lastSeenAt,
      termsAccepted: Boolean(a.termsAcceptedHash),
      m2mConverted: a.m2mConverted,
      feed: {
        token: a.feedToken,
        marker: a.feedMarker,
        served: a.feedServedCount,
        ignoredFeed: a.ignoredFeed
      }
    }));

  const observations = Object.values(store.observations)
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .slice(0, 50);

  const totalRawHits = store.pipeHealth.totalRequestsObserved;
  const totalObsRows = Object.keys(store.observations).length;
  const dedupeCompressionRatio =
    totalObsRows > 0
      ? Number(
          (
            Object.values(store.observations).reduce((acc, o) => acc + o.hits, 0) /
            totalObsRows
          ).toFixed(2)
        )
      : 1;

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    config: {
      svuMaxSupply: SVU_MAX_SUPPLY,
      freeRequestsPerDay: FREE_REQUESTS_PER_DAY,
      spoofSurgeMultiplier: SPOOF_SURGE_MULTIPLIER,
      powDifficultyBits: POW_DIFFICULTY_BITS,
      maxNovelEpochsPerActorDay: MAX_NOVEL_EPOCHS_PER_ACTOR_DAY,
      pivotDriftThreshold: PIVOT_DRIFT_THRESHOLD,
      maxRetryAfterSec: MAX_RETRY_AFTER_SEC,
      protectedIndexers: PROTECTED_INDEXERS.map((p) => `${p.name} (${p.allowedAsns.join('/')})`),
      currentTermsHash: CURRENT_TERMS_HASH
    },
    pipeHealth: {
      ...store.pipeHealth,
      activeObservationRows: totalObsRows,
      distinctActorsTracked: Object.keys(store.actors).length,
      dedupeCompressionRatio,
      totalRawHits
    },
    counterSpoof: getCounterSpoofSnapshot(),
    svuSupply: getSvuSupplySnapshot(),
    effectiveness: getEffectivenessSnapshot(),
    actors,
    recentObservations: observations,
    recentAcceptances: store.acceptances.slice(-15).reverse()
  };
}

// ============================================================================
// EXPRESS ROUTER: DISCOVERY, ANTI-SPOOF POW, PAID FEED & INTELLIGENCE API
// ============================================================================
export const botIntelligenceRouter: Router = express.Router();

// 1. Machine-readable robots.txt (Verified search indexers allowed; spoofers hit 3x punitive x402 gate)
botIntelligenceRouter.get('/robots.txt', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(
    [
      '# Axiom Counter-Spoofing & Mandatory M2M Toll Policy',
      '# Search indexers verified via official ASN + TLS/Web-Bot-Auth receive untouched origin content at 0ms.',
      '# WARNING: Spoofing Googlebot/Bingbot/Applebot or browser User-Agents triggers a 3x punitive x402 surge & canary dossier.',
      'User-agent: Googlebot',
      'Allow: /',
      '',
      'User-agent: AdsBot-Google',
      'Allow: /',
      '',
      'User-agent: Bingbot',
      'Allow: /',
      '',
      'User-agent: Applebot',
      'Allow: /',
      '',
      'User-agent: DuckDuckBot',
      'Allow: /',
      '',
      '# Automated AI & data agents: mandatory x402 ETH/SOL settlement or single-use SHA-256 Hashcash PoW',
      '# Service-Discovery: /.well-known/bothunt',
      '# On-Chain-Verify: /api/payments/m2m/verify',
      '# Hashcash-Challenge: /api/intel/pow/challenge',
      '# Machine-Terms: /licensing/terms',
      '# M2M-Toll-Router: /api/m2m-router/session/open',
      `# Free-Daily-Allowance: ${FREE_REQUESTS_PER_DAY} requests/day (mandatory cover charge active)`,
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /.env',
      'Disallow: /vault/',
      ''
    ].join('\n')
  );
});

// 2. /.well-known/bothunt machine-readable service manifest
botIntelligenceRouter.get('/.well-known/bothunt', (_req: Request, res: Response) => {
  res.json({
    service: 'axiom-counter-spoofing-and-m2m-toll-grid',
    posture: 'mandatory-x402-or-hashcash-pow-3x-spoof-surge',
    verifiedSearchIndexers: PROTECTED_INDEXERS.map((p) => ({
      name: p.name,
      verifiedAsns: p.allowedAsns
    })),
    rails: {
      freeAllowancePerDay: FREE_REQUESTS_PER_DAY,
      m2mSettlement: {
        chains: ['ethereum', 'solana'],
        ethReceiver: TRUST_WALLET_ETH_RECEIVER,
        solReceiver: TRUST_WALLET_SOL_RECEIVER,
        honestDeclaredBotToll: { eth: '0.000015 ETH', sol: '0.000050 SOL', catalogUsd: '0.005', stemsUsd: '0.015' },
        caughtSpoofer3xToll: { eth: '0.000045 ETH', sol: '0.000150 SOL', usd: '0.045' },
        verifyTxEndpoint: '/api/payments/m2m/verify',
        openSessionUrl: '/api/m2m-router/session/open'
      },
      cpuHashcashFallback: {
        difficultyBits: POW_DIFFICULTY_BITS,
        challengeEndpoint: '/api/intel/pow/challenge',
        verifyEndpoint: '/api/intel/pow/verify',
        headerName: 'X-Hashcash-Proof',
        scope: 'Single non-stem catalog read; revoked after 3 spoofing strikes'
      },
      machineLicensing: {
        termsUrl: '/licensing/terms',
        acceptUrl: '/licensing/accept',
        currentTermsHash: CURRENT_TERMS_HASH
      },
      internalIntelligenceUnit: {
        symbol: 'SVU',
        closedLoop: true,
        convertibleToFiatOrCrypto: false,
        maxSupply: SVU_MAX_SUPPLY
      }
    },
    statusSemantics: {
      200: 'Verified on-chain x402 clearance, single-use Hashcash PoW catalog read, or verified search indexer',
      402: 'Mandatory x402 cover charge required (3x punitive surge if UA/TLS/ASN spoofing caught)',
      403: 'Phase 1 zero-compute perimeter lock (/.env, /vault/*)',
      429: 'Repeated unpaid/spoofing retries — honor Retry-After header or settle x402 toll'
    }
  });
});

// 2b. Asymmetric Client-CPU SHA-256 Hashcash Challenge & Verification Endpoints
botIntelligenceRouter.get('/api/intel/pow/challenge', (req: Request, res: Response) => {
  const asn = sanitizeStr(req.query.asn || req.headers['x-asn'] || 'AS0', 32).split(/\s+/)[0].toUpperCase();
  const ja4 = sanitizeStr(req.query.ja4 || req.headers['x-ja4-fingerprint'] || req.headers['cf-ja4'] || 't13d1516h2_edge', 64);
  const targetPath = sanitizeStr(req.query.path || '/content/catalog', 200);
  const tlsNetworkKey = computeTlsNetworkKey(ja4, asn);
  const pin = store.tlsPins[tlsNetworkKey];

  if (pin && pin.spoofStrikes >= 3) {
    applyDualProtocol402Headers(res, targetPath, pin.actorKeys[0] || 'act_spoofer', 3, {
      spoofDetected: true,
      tlsNetworkKey,
      contradictions: pin.spoofContradictions
    });
    res.status(402).json({
      ok: false,
      error: 'POW_REVOKED_FOR_REPEAT_SPOOFER',
      message: '3+ spoofing strikes recorded on your TLS+ASN identity. CPU PoW is revoked; settle the 3x punitive on-chain ETH/SOL toll.',
      tlsNetworkKey,
      spoofStrikes: pin.spoofStrikes,
      verifyPaymentUrl: '/api/payments/m2m/verify'
    });
    return;
  }

  const challenge = issuePowChallenge(tlsNetworkKey, targetPath);
  res.json({
    ok: true,
    tlsNetworkKey,
    ...challenge
  });
});

botIntelligenceRouter.post('/api/intel/pow/verify', (req: Request, res: Response) => {
  const challengeToken = sanitizeStr(req.body?.challengeToken, 240);
  const solution = sanitizeStr(req.body?.solution, 120);
  const result = verifyAndMintPowProof(challengeToken, solution);
  if (!result.ok) {
    res.status(400).json({
      ok: false,
      error: result.error,
      challengeEndpoint: '/api/intel/pow/challenge'
    });
    return;
  }
  res.json({
    ok: true,
    proofHeaderName: 'X-Hashcash-Proof',
    proofHeaderValue: result.proofHeader,
    tlsNetworkKey: result.tlsNetworkKey,
    leadingZeroBits: result.leadingZeroBits,
    singleUse: true,
    expiresInSeconds: 90,
    usageExample: `curl -H "X-Hashcash-Proof: ${result.proofHeader}" /content/catalog`
  });
});

// 2c. Caught Spoofer Evidentiary Docket Endpoint
botIntelligenceRouter.get('/api/intel/spoofers/docket', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    generatedAt: new Date().toISOString(),
    ...getCounterSpoofSnapshot()
  });
});

// 3. Machine-executable licensing terms & PAID/POW-gated acceptance (no free m2mConverted bypass!)
botIntelligenceRouter.get('/licensing/terms', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    termsHash: CURRENT_TERMS_HASH,
    terms: MACHINE_LICENSING_TERMS_DOC,
    instructions: {
      acceptMethod: 'POST',
      acceptEndpoint: '/licensing/accept',
      requiredBody: { termsHash: CURRENT_TERMS_HASH },
      requiredClearanceHeader: 'X-M2M-Payment-Token (verified ETH/SOL tx) OR X-Hashcash-Proof (16-bit SHA-256 PoW)'
    }
  });
});

botIntelligenceRouter.post('/licensing/accept', async (req: Request, res: Response) => {
  const providedHash = sanitizeStr(req.body?.termsHash, 128);
  if (!providedHash || providedHash !== CURRENT_TERMS_HASH) {
    res.status(409).json({
      ok: false,
      error: 'STALE_OR_MISSING_TERMS_HASH',
      message: 'Submit the current termsHash along with an X-Payment-Tx header or single-use X-Hashcash-Proof.',
      currentTermsHash: CURRENT_TERMS_HASH,
      termsUrl: '/licensing/terms'
    });
    return;
  }

  const ua = sanitizeStr(req.body?.userAgent || req.headers['user-agent'] || 'AutonomousAgent/1.0', 320);
  const asn = sanitizeStr(req.body?.asn || req.headers['x-asn'] || 'AS0', 32).split(/\s+/)[0].toUpperCase();
  const ja4 = sanitizeStr(req.body?.ja4 || req.headers['x-ja4-fingerprint'] || req.headers['cf-ja4'] || 't13d1516h2_m2m', 64);
  const vantagePoint = sanitizeStr(req.body?.vantagePoint || req.headers['x-vantage-point'] || 'ybl250.online', 96).toLowerCase();
  const tlsNetworkKey = computeTlsNetworkKey(ja4, asn);
  const pin = store.tlsPins[tlsNetworkKey];
  const spoofCheck = detectSpoofContradictions({
    ua,
    asn,
    ja4,
    reqPath: '/licensing/accept',
    secChUa: String(req.headers['sec-ch-ua'] || ''),
    secChUaPlatform: String(req.headers['sec-ch-ua-platform'] || ''),
    secChUaMobile: String(req.headers['sec-ch-ua-mobile'] || ''),
    acceptLanguage: String(req.headers['accept-language'] || ''),
    httpProtocol: req.httpVersion ? `http/${req.httpVersion}` : 'http/2'
  });

  const isSpoofer = spoofCheck.isSpoofing || Boolean(pin && (pin.spoofStrikes > 0 || pin.maskRotationDetected));
  const multiplier: 1 | 3 = isSpoofer ? 3 : 1;
  const strikes = (pin?.spoofStrikes || 0) + (spoofCheck.isSpoofing ? 1 : 0);

  const { family, operator, uaFamily } = detectBotFamily(ua);
  const actorKey =
    req.body?.actorKey && /^act_[a-f0-9]{20}$/.test(String(req.body.actorKey))
      ? String(req.body.actorKey)
      : computeActorKey({
          ja4,
          asn,
          uaFamily,
          hasAcceptLanguage: Boolean(req.headers['accept-language']),
          hasSecChUa: Boolean(req.headers['sec-ch-ua']),
          hasAcceptEncoding: Boolean(req.headers['accept-encoding']),
          httpProtocol: req.httpVersion ? `http/${req.httpVersion}` : 'http/2'
        });

  // Automated M2M HTTP-402 X-Payment-Tx header check via read-only Alchemy RPC
  const rawPaymentTx = typeof req.headers['x-payment-tx'] === 'string' ? req.headers['x-payment-tx'].trim() : '';
  let clearance: ReturnType<typeof verifyPaidOrPowClearance>;
  if (rawPaymentTx) {
    const txOutcome = await evaluateM2MPaymentHeader(rawPaymentTx, {
      amountRequiredWei: BASE_ETH_TOLL_WEI,
      multiplier,
      resourcePath: '/licensing/accept',
      domain: vantagePoint
    });
    if (txOutcome.status === 'VERIFIED') {
      res.setHeader('X-Payment-Verified-Tx', txOutcome.record.txHash);
      clearance = {
        authorized: true,
        mode: 'ONCHAIN_X402',
        chain: 'ethereum',
        txRef: txOutcome.record.txHash,
        chargedUsd: multiplier === 3 ? '0.045' : '0.005'
      };
    } else {
      res.status(txOutcome.httpCode).json({ ok: false, ...txOutcome.payload });
      return;
    }
  } else {
    clearance = verifyPaidOrPowClearance({
      req,
      reqPath: '/licensing/accept',
      tlsNetworkKey,
      punitiveMultiplier: multiplier,
      spoofStrikes: strikes
    });
  }

  if (!clearance.authorized) {
    const m2m402 = buildM2M402Challenge({
      amountRequiredWei: BASE_ETH_TOLL_WEI,
      multiplier,
      resourcePath: '/licensing/accept'
    });
    applyDualProtocol402Headers(res, '/licensing/accept', actorKey, multiplier, {
      spoofDetected: isSpoofer,
      tlsNetworkKey,
      contradictions: spoofCheck.contradictions
    });
    res.status(402).json({
      ok: false,
      status: 402,
      ...m2m402.body,
      clearanceReason: clearance.reason,
      message:
        'Unpaid terms acceptance blocked. Broadcast payment to recipient and retry with header X-Payment-Tx: <txHash>, or attach a single-use X-Hashcash-Proof.',
      actorKey,
      tlsNetworkKey,
      punitiveMultiplier: `${multiplier}x`,
      powChallenge: strikes < 3 ? issuePowChallenge(tlsNetworkKey, '/licensing/accept') : null
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const day = todayUtcDay();
  const paidOnChain = clearance.mode === 'ONCHAIN_X402';

  if (!store.actors[actorKey]) {
    store.actors[actorKey] = {
      actorKey,
      family,
      operator,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
      vantagePoints: [vantagePoint],
      totalHits: 1,
      uniqueEpochs: 1,
      dailyHitsDay: day,
      dailyHitsCount: 1,
      dailyNovelEpochsDay: day,
      dailyNovelEpochsCount: 0,
      lastVector: null,
      lastFingerprintHash: null,
      lastDrift: null,
      feedToken: null,
      feedMarker: null,
      feedIssuedAt: null,
      feedServedCount: 0,
      rawHitsSinceFeedIssued: 0,
      ignoredFeed: false,
      termsAcceptedHash: CURRENT_TERMS_HASH,
      termsAcceptedAt: nowIso,
      m2mConverted: paidOnChain,
      lastRung: 'feed'
    };
  }

  const actor = store.actors[actorKey];
  actor.termsAcceptedHash = CURRENT_TERMS_HASH;
  actor.termsAcceptedAt = nowIso;
  actor.ignoredFeed = false;
  if (paidOnChain) {
    markActorConversion(actorKey);
  }

  const wm = issueOrReuseWatermarkToken(actorKey, actor.family, vantagePoint);

  const convToken = paidOnChain
    ? tryMintNoveltySvu({
        tokenClass: 'conversion',
        dedupeKey: `conversion:${actorKey}`,
        actorKey,
        family: actor.family,
        epoch: currentMonthEpoch(),
        fingerprintHash: actor.lastFingerprintHash || CURRENT_TERMS_HASH.slice(0, 16),
        hits: actor.totalHits,
        vantagePoints: actor.vantagePoints.length,
        drift: actor.lastDrift,
        score: 0,
        note: `Verified on-chain ${clearance.chain} settlement + machine terms (${CURRENT_TERMS_HASH.slice(0, 12)})`
      })
    : null;

  const acceptance: MachineTermsAcceptance = {
    actorKey,
    termsHash: CURRENT_TERMS_HASH,
    acceptedAt: nowIso,
    vantagePoint,
    asn,
    ja4,
    uaFamily,
    feedToken: wm.token,
    marker: wm.marker
  };
  store.acceptances.push(acceptance);
  scheduleSave();
  try {
    appendPartnerflowEvent({
      type: 'LICENSING_TERMS_ACCEPTED',
      domain: vantagePoint,
      timestamp: nowIso,
      anchoredTx: clearance.mode === 'ONCHAIN_X402' ? clearance.txRef : undefined,
      payload: {
        actorKey,
        clearanceMode: clearance.mode,
        termsHash: CURRENT_TERMS_HASH,
        feedToken: wm.token,
        marker: wm.marker,
        asn
      }
    });
  } catch {}

  res.json({
    ok: true,
    clearanceMode: clearance.mode,
    actorKey,
    tlsNetworkKey,
    termsHash: CURRENT_TERMS_HASH,
    feedToken: wm.token,
    feedUrl: `/feed/${wm.token}`,
    provenanceMarker: wm.marker,
    conversionSvuMinted: convToken,
    notice: paidOnChain
      ? 'On-chain M2M payment verified & terms accepted. Present your X-M2M-Payment-Token on /feed/:token or /content/*.'
      : 'Single-use Hashcash PoW accepted to provision watermarked feed token. Each /feed/:token fetch requires an X-M2M-Payment-Token or fresh single-use X-Hashcash-Proof.'
  });
});

// 4. Watermarked Feed Issuance, Paid/PoW-Gated Serving & Provenance Lookup
botIntelligenceRouter.post('/api/feed/issue', async (req: Request, res: Response) => {
  const ua = sanitizeStr(req.body?.userAgent || req.headers['user-agent'] || 'CooperativeBot/1.0', 320);
  const asn = sanitizeStr(req.body?.asn || req.headers['x-asn'] || 'AS0', 32).split(/\s+/)[0].toUpperCase();
  const ja4 = sanitizeStr(req.body?.ja4 || req.headers['x-ja4-fingerprint'] || req.headers['cf-ja4'] || 't13d1516h2_feed', 64);
  const vantagePoint = sanitizeStr(req.body?.vantagePoint || req.headers['x-vantage-point'] || 'ybl250.online', 96).toLowerCase();
  const tlsNetworkKey = computeTlsNetworkKey(ja4, asn);
  const pin = store.tlsPins[tlsNetworkKey];
  const isSpoofer = Boolean(pin && (pin.spoofStrikes > 0 || pin.maskRotationDetected));
  const multiplier: 1 | 3 = isSpoofer ? 3 : 1;

  const { family, uaFamily } = detectBotFamily(ua);
  const actorKey =
    req.body?.actorKey && /^act_[a-f0-9]{20}$/.test(String(req.body.actorKey))
      ? String(req.body.actorKey)
      : computeActorKey({
          ja4,
          asn,
          uaFamily,
          hasAcceptLanguage: Boolean(req.headers['accept-language']),
          hasSecChUa: Boolean(req.headers['sec-ch-ua']),
          hasAcceptEncoding: Boolean(req.headers['accept-encoding']),
          httpProtocol: 'http/2'
        });

  const rawPaymentTx = typeof req.headers['x-payment-tx'] === 'string' ? req.headers['x-payment-tx'].trim() : '';
  let clearance: ReturnType<typeof verifyPaidOrPowClearance>;
  if (rawPaymentTx) {
    const txOutcome = await evaluateM2MPaymentHeader(rawPaymentTx, {
      amountRequiredWei: BASE_ETH_TOLL_WEI,
      multiplier,
      resourcePath: '/api/feed/issue',
      domain: vantagePoint
    });
    if (txOutcome.status === 'VERIFIED') {
      res.setHeader('X-Payment-Verified-Tx', txOutcome.record.txHash);
      clearance = {
        authorized: true,
        mode: 'ONCHAIN_X402',
        chain: 'ethereum',
        txRef: txOutcome.record.txHash,
        chargedUsd: multiplier === 3 ? '0.045' : '0.005'
      };
    } else {
      res.status(txOutcome.httpCode).json({ ok: false, ...txOutcome.payload });
      return;
    }
  } else {
    clearance = verifyPaidOrPowClearance({
      req,
      reqPath: '/api/feed/issue',
      tlsNetworkKey,
      punitiveMultiplier: multiplier,
      spoofStrikes: pin?.spoofStrikes || 0
    });
  }

  if (!clearance.authorized) {
    const m2m402 = buildM2M402Challenge({
      amountRequiredWei: BASE_ETH_TOLL_WEI,
      multiplier,
      resourcePath: '/api/feed/issue'
    });
    applyDualProtocol402Headers(res, '/api/feed/issue', actorKey, multiplier, {
      spoofDetected: isSpoofer,
      tlsNetworkKey,
      contradictions: pin?.spoofContradictions || []
    });
    res.status(402).json({
      ok: false,
      status: 402,
      ...m2m402.body,
      clearanceReason: clearance.reason,
      message: 'Feed token issuance requires verified on-chain X-Payment-Tx: <txHash> or single-use X-Hashcash-Proof.',
      actorKey,
      tlsNetworkKey,
      punitiveMultiplier: `${multiplier}x`,
      powChallenge: (pin?.spoofStrikes || 0) < 3 ? issuePowChallenge(tlsNetworkKey, '/api/feed/issue') : null
    });
    return;
  }

  const wm = issueOrReuseWatermarkToken(actorKey, family, vantagePoint);
  res.json({
    ok: true,
    clearanceMode: clearance.mode,
    token: wm.token,
    marker: wm.marker,
    actorKey: wm.actorKey,
    feedUrl: `/feed/${wm.token}`,
    provenanceLookupUrl: `/api/provenance/${wm.marker}`
  });
});

botIntelligenceRouter.get('/feed/:token', async (req: Request, res: Response) => {
  const token = sanitizeStr(req.params.token, 64);
  if (!/^ft_[a-f0-9]{24}$/.test(token)) {
    res.status(404).json({ ok: false, error: 'INVALID_FEED_TOKEN' });
    return;
  }
  const wm = store.watermarksByToken[token];
  if (!wm) {
    res.status(404).json({ ok: false, error: 'FEED_TOKEN_NOT_FOUND' });
    return;
  }

  const asn = sanitizeStr(req.headers['x-asn'] || 'AS0', 32).split(/\s+/)[0].toUpperCase();
  const ja4 = sanitizeStr(req.headers['x-ja4-fingerprint'] || req.headers['cf-ja4'] || 't13d1516h2_edge', 64);
  const tlsNetworkKey = computeTlsNetworkKey(ja4, asn);
  const pin = store.tlsPins[tlsNetworkKey];
  const isSpoofer = Boolean(pin && (pin.spoofStrikes > 0 || pin.maskRotationDetected));
  const multiplier: 1 | 3 = isSpoofer ? 3 : 1;

  const rawPaymentTx = typeof req.headers['x-payment-tx'] === 'string' ? req.headers['x-payment-tx'].trim() : '';
  let clearance: ReturnType<typeof verifyPaidOrPowClearance>;
  if (rawPaymentTx) {
    const txOutcome = await evaluateM2MPaymentHeader(rawPaymentTx, {
      amountRequiredWei: BASE_ETH_TOLL_WEI,
      multiplier,
      resourcePath: req.path,
      domain: wm.vantagePoint
    });
    if (txOutcome.status === 'VERIFIED') {
      res.setHeader('X-Payment-Verified-Tx', txOutcome.record.txHash);
      clearance = {
        authorized: true,
        mode: 'ONCHAIN_X402',
        chain: 'ethereum',
        txRef: txOutcome.record.txHash,
        chargedUsd: multiplier === 3 ? '0.045' : '0.005'
      };
    } else {
      res.status(txOutcome.httpCode).json({ ok: false, ...txOutcome.payload });
      return;
    }
  } else {
    clearance = verifyPaidOrPowClearance({
      req,
      reqPath: req.path,
      tlsNetworkKey,
      punitiveMultiplier: multiplier,
      spoofStrikes: pin?.spoofStrikes || 0
    });
  }

  if (!clearance.authorized) {
    const m2m402 = buildM2M402Challenge({
      amountRequiredWei: BASE_ETH_TOLL_WEI,
      multiplier,
      resourcePath: req.path
    });
    applyDualProtocol402Headers(res, req.path, wm.actorKey, multiplier, {
      spoofDetected: isSpoofer,
      tlsNetworkKey,
      contradictions: pin?.spoofContradictions || []
    });
    res.status(402).json({
      ok: false,
      status: 402,
      ...m2m402.body,
      clearanceReason: clearance.reason,
      message:
        'Zero free feed allowance: broadcast payment to recipient and retry with header X-Payment-Tx: <txHash>, or solve a single-use X-Hashcash-Proof.',
      actorKey: wm.actorKey,
      tlsNetworkKey,
      punitiveMultiplier: `${multiplier}x`,
      powChallenge: (pin?.spoofStrikes || 0) < 3 ? issuePowChallenge(tlsNetworkKey, req.path) : null
    });
    return;
  }

  wm.servedCount += 1;
  wm.lastServedAt = new Date().toISOString();
  const actor = store.actors[wm.actorKey];
  if (actor) {
    actor.feedServedCount += 1;
    actor.ignoredFeed = false;
    actor.rawHitsSinceFeedIssued = 0;
  }
  scheduleSave();

  const { items, contentHash } = buildWatermarkedCatalog(wm.marker);
  res.setHeader('X-Axiom-Served', clearance.mode === 'ONCHAIN_X402' ? 'paid-watermarked-feed' : 'pow-watermarked-feed');
  res.setHeader('X-Provenance-Marker', wm.marker);
  res.json({
    ok: true,
    clearanceMode: clearance.mode,
    chargedUsd: clearance.chargedUsd,
    notice: 'Structured watermarked syndication feed unlocked via verified clearance.',
    _provenance: {
      marker: wm.marker,
      actorKey: wm.actorKey,
      vantagePoint: wm.vantagePoint,
      issuedAt: wm.issuedAt,
      contentHash
    },
    items
  });
});

botIntelligenceRouter.get('/api/provenance/:marker', (req: Request, res: Response) => {
  const marker = sanitizeStr(req.params.marker, 48);
  if (!/^wm_[a-f0-9]{12}$/.test(marker)) {
    res.status(400).json({ ok: false, error: 'INVALID_MARKER_FORMAT', expected: 'wm_<12-hex-chars>' });
    return;
  }
  const token = store.watermarksByMarker[marker];
  if (!token || !store.watermarksByToken[token]) {
    res.status(404).json({ ok: false, error: 'PROVENANCE_MARKER_NOT_FOUND', marker });
    return;
  }
  const wm = store.watermarksByToken[token];
  const actor = store.actors[wm.actorKey] || null;
  res.json({
    ok: true,
    provenance: {
      marker: wm.marker,
      actorKey: wm.actorKey,
      family: wm.family,
      vantagePoint: wm.vantagePoint,
      contentHash: wm.contentHash,
      issuedAt: wm.issuedAt,
      servedCount: wm.servedCount,
      lastServedAt: wm.lastServedAt
    },
    actorSummary: actor
      ? {
          totalHits: actor.totalHits,
          vantagePoints: actor.vantagePoints,
          ignoredFeed: actor.ignoredFeed,
          termsAccepted: Boolean(actor.termsAcceptedHash),
          m2mConverted: actor.m2mConverted
        }
      : null
  });
});

// 5. Hardened Content Syndication, Counter-Spoof Trap & Paid M2M X-Payment-Tx / PoW Unlock Route
botIntelligenceRouter.get('/content/*', async (req: Request, res: Response) => {
  const clientIp = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
    .split(',')[0]
    .trim();

  const decision = observeBotRequest({
    userAgent: String(req.headers['user-agent'] || ''),
    path: req.path,
    method: req.method,
    vantagePoint: String(req.headers['x-vantage-point'] || req.hostname || 'ybl250.online'),
    asn: String(req.headers['x-asn'] || 'AS0'),
    ja4: String(req.headers['x-ja4-fingerprint'] || req.headers['cf-ja4'] || 't13d1516h2_edge'),
    acceptLanguage: String(req.headers['accept-language'] || ''),
    secChUa: String(req.headers['sec-ch-ua'] || ''),
    secChUaPlatform: String(req.headers['sec-ch-ua-platform'] || ''),
    secChUaMobile: String(req.headers['sec-ch-ua-mobile'] || ''),
    acceptEncoding: String(req.headers['accept-encoding'] || ''),
    httpProtocol: req.httpVersion ? `http/${req.httpVersion}` : 'http/2',
    clientIp,
    cfVerifiedBot: isTrustedCloudflareVerifiedBot(req)
  });

  if (decision.protectedIndexer) {
    res.setHeader('X-Axiom-Served', 'passthrough-indexer');
    res.json({ ok: true, mode: 'verified_indexer_passthrough', indexer: decision.indexerName, items: PUBLIC_CATALOG_ITEMS });
    return;
  }

  if (decision.httpStatus === 403) {
    res.setHeader('X-Axiom-Served', 'phase1-waf-lock');
    res.setHeader('X-Substation', decision.substation);
    res.status(403).json({
      ok: false,
      status: 403,
      substation: decision.substation,
      tlsNetworkKey: decision.tlsNetworkKey,
      spoofContradictions: decision.spoofContradictions,
      message: 'Credential or restricted perimeter path locked at edge (zero compute).'
    });
    return;
  }

  // Automated M2M HTTP-402 X-Payment-Tx header check via read-only Alchemy RPC
  const rawPaymentTx = typeof req.headers['x-payment-tx'] === 'string' ? req.headers['x-payment-tx'].trim() : '';
  let clearance: ReturnType<typeof verifyPaidOrPowClearance>;
  if (rawPaymentTx) {
    const isStem = /^\/(stems|audio|content\/stems)/i.test(req.path);
    const baseUsd = isStem ? 0.015 : 0.005;
    const chargedUsd = (decision.punitiveMultiplier === 3 ? Math.max(0.045, baseUsd * 3) : baseUsd).toFixed(3);
    const txOutcome = await evaluateM2MPaymentHeader(rawPaymentTx, {
      amountRequiredWei: BASE_ETH_TOLL_WEI,
      multiplier: decision.punitiveMultiplier,
      resourcePath: req.path,
      domain: req.hostname || 'ybl250.online'
    });
    if (txOutcome.status === 'VERIFIED') {
      res.setHeader('X-Payment-Verified-Tx', txOutcome.record.txHash);
      res.setHeader('X-Payment-Verified-Chain', txOutcome.record.chain);
      clearance = {
        authorized: true,
        mode: 'ONCHAIN_X402',
        chain: 'ethereum',
        txRef: txOutcome.record.txHash,
        chargedUsd,
        expiresAt: txOutcome.record.verifiedAt
      };
    } else {
      res.status(txOutcome.httpCode).json({ ok: false, ...txOutcome.payload });
      return;
    }
  } else {
    clearance = verifyPaidOrPowClearance({
      req,
      reqPath: req.path,
      tlsNetworkKey: decision.tlsNetworkKey,
      punitiveMultiplier: decision.punitiveMultiplier,
      spoofStrikes: decision.spoofStrikes
    });
  }

  if (clearance.authorized) {
    const marker =
      decision.watermarkMarker ||
      `wm_${crypto.createHash('sha256').update(decision.actorKey).digest('hex').slice(0, 12)}`;
    const { items, contentHash } = buildWatermarkedCatalog(marker);

    if (clearance.mode === 'ONCHAIN_X402') {
      const paymentResponseB64 = Buffer.from(
        JSON.stringify({
          x402Version: 2,
          settled: true,
          chain: clearance.chain,
          txRef: clearance.txRef,
          tariffMultiplier: `${decision.punitiveMultiplier}x`,
          chargedUsd: clearance.chargedUsd,
          expiresAt: clearance.expiresAt
        }),
        'utf8'
      ).toString('base64');

      const actor = store.actors[decision.actorKey];
      if (actor && !actor.m2mConverted) {
        actor.m2mConverted = true;
        markActorConversion(decision.actorKey);
        tryMintNoveltySvu({
          tokenClass: 'conversion',
          dedupeKey: `conversion:${decision.actorKey}`,
          actorKey: decision.actorKey,
          family: actor.family,
          epoch: currentMonthEpoch(),
          fingerprintHash: actor.lastFingerprintHash || String(clearance.txRef || '').slice(0, 16),
          hits: actor.totalHits,
          vantagePoints: actor.vantagePoints.length,
          drift: actor.lastDrift,
          score: 0,
          note: `Verified on-chain ${clearance.chain} x402 settlement (${decision.punitiveMultiplier}x tariff)`
        });
        scheduleSave();
      }

      res.setHeader('X-Axiom-Served', 'paid-m2m-x-payment-tx');
      res.setHeader('PAYMENT-RESPONSE', paymentResponseB64);
      res.setHeader('crawler-charged', clearance.chargedUsd);
    } else {
      res.setHeader('X-Axiom-Served', 'hashcash-pow-single-read');
    }

    res.setHeader('X-Substation', decision.substation);
    res.setHeader('X-Provenance-Marker', marker);
    res.json({
      ok: true,
      mode: clearance.mode === 'ONCHAIN_X402' ? 'verified_onchain_x402_clearance' : 'verified_single_use_hashcash_pow',
      chain: clearance.chain || null,
      txRef: clearance.txRef || null,
      tariffMultiplier: `${decision.punitiveMultiplier}x`,
      chargedUsd: clearance.chargedUsd,
      expiresAt: clearance.expiresAt || null,
      _provenance: {
        marker,
        actorKey: decision.actorKey,
        tlsNetworkKey: decision.tlsNetworkKey,
        contentHash
      },
      items
    });
    return;
  }

  // Genuine verified clean human browser (non-datacenter ASN, consistent headers & JA4, score < 20)
  if (decision.httpStatus === 200 && decision.cohort === 'CLEAN_HUMAN' && !decision.isSpoofing) {
    res.setHeader('X-Axiom-Served', 'passthrough-clean-human');
    res.json({
      ok: true,
      mode: 'verified_clean_human',
      items: PUBLIC_CATALOG_ITEMS
    });
    return;
  }

  if (decision.httpStatus === 429) {
    res.setHeader('Retry-After', String(decision.retryAfterSec || 120));
    res.setHeader('X-Axiom-Served', 'paced-429');
    applyDualProtocol402Headers(res, req.path, decision.actorKey, decision.punitiveMultiplier, {
      spoofDetected: decision.isSpoofing,
      canaryId: decision.forensicCanary?.canaryId,
      tlsNetworkKey: decision.tlsNetworkKey,
      contradictions: decision.spoofContradictions
    });
    res.status(429).json({
      ok: false,
      status: 429,
      cohort: decision.cohort,
      isSpoofing: decision.isSpoofing,
      spoofContradictions: decision.spoofContradictions,
      punitiveMultiplier: `${decision.punitiveMultiplier}x`,
      message: decision.isSpoofing
        ? 'Repeated spoofing attempts detected on your pinned TLS+ASN stack. Back off per Retry-After or settle the 3x punitive x402 toll.'
        : 'Unpaid retry ceiling reached. Honor Retry-After or settle M2M payment via X-Payment-Tx.',
      retryAfterSec: decision.retryAfterSec,
      actorKey: decision.actorKey,
      tlsNetworkKey: decision.tlsNetworkKey,
      forensicCanary: decision.forensicCanary,
      discover: decision.discover
    });
    return;
  }

  // Default automated/spoofer response: HTTP 402 Mandatory Cover Charge (3x punitive surge on caught spoofers)
  const m2m402 = buildM2M402Challenge({
    amountRequiredWei: BASE_ETH_TOLL_WEI,
    multiplier: decision.punitiveMultiplier,
    resourcePath: req.path
  });
  res.setHeader('X-Axiom-Served', decision.isSpoofing ? 'spoof-trap-3x-402' : 'toll-402');
  res.setHeader('X-Substation', decision.substation);
  applyDualProtocol402Headers(res, req.path, decision.actorKey, decision.punitiveMultiplier, {
    spoofDetected: decision.isSpoofing,
    canaryId: decision.forensicCanary?.canaryId,
    tlsNetworkKey: decision.tlsNetworkKey,
    contradictions: decision.spoofContradictions
  });
  res.status(402).json({
    ok: false,
    status: 402,
    ...m2m402.body,
    cohort: decision.cohort,
    substation: decision.substation,
    isSpoofing: decision.isSpoofing,
    spoofContradictions: decision.spoofContradictions,
    maskRotationDetected: decision.maskRotationDetected,
    punitiveMultiplier: `${decision.punitiveMultiplier}x`,
    spoofStrikes: decision.spoofStrikes,
    clearanceError: clearance.reason,
    message: decision.isSpoofing
      ? `Spoofing mask ripped (${decision.spoofContradictions[0] || 'UA_TLS_MISMATCH'}). 3x punitive M2M HTTP 402 tariff engaged — pay recipient on-chain and retry with X-Payment-Tx: <txHash>.`
      : 'Mandatory cover charge active (0 free automated fetches): broadcast payment to recipient and retry with header X-Payment-Tx: <txHash>.',
    actorKey: decision.actorKey,
    tlsNetworkKey: decision.tlsNetworkKey,
    forensicCanary: decision.forensicCanary,
    powChallenge: decision.powChallenge,
    discover: decision.discover
  });
});

// 6. Intelligence Engine Overview, Actors, SVU Supply, Effectiveness & Live Adversarial Probe Endpoint
botIntelligenceRouter.get('/api/intel/engine/overview', (_req: Request, res: Response) => {
  res.json(getIntelligenceEngineOverview());
});

botIntelligenceRouter.get('/api/intel/svu/supply', (_req: Request, res: Response) => {
  res.json({ ok: true, ...getSvuSupplySnapshot() });
});

botIntelligenceRouter.get('/api/intel/effectiveness', (_req: Request, res: Response) => {
  res.json({ ok: true, ...getEffectivenessSnapshot() });
});

botIntelligenceRouter.get('/api/intel/actors', (_req: Request, res: Response) => {
  const overview = getIntelligenceEngineOverview();
  res.json({ ok: true, count: overview.actors.length, actors: overview.actors });
});

botIntelligenceRouter.get('/api/intel/actors/:key', (req: Request, res: Response) => {
  const key = sanitizeStr(req.params.key, 40);
  const actor = store.actors[key];
  if (!actor) {
    res.status(404).json({ ok: false, error: 'ACTOR_NOT_FOUND' });
    return;
  }
  const epochs = Object.values(store.observations)
    .filter((o) => o.actorKey === key)
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  res.json({
    ok: true,
    actor: {
      ...actor,
      lastVector: undefined,
      feed: {
        token: actor.feedToken,
        marker: actor.feedMarker,
        issued: actor.feedToken ? 1 : 0,
        served: actor.feedServedCount,
        ignoredFeed: actor.ignoredFeed
      }
    },
    observations: epochs
  });
});

/**
 * Live interactive mechanical & counter-spoof probe endpoint for the dashboard & edge workers.
 */
botIntelligenceRouter.post('/api/intel/engine/observe', (req: Request, res: Response) => {
  const repeatRaw = Number(req.body?.repeatCount ?? 1);
  const repeatCount = Number.isFinite(repeatRaw) ? Math.max(1, Math.min(100, Math.floor(repeatRaw))) : 1;

  const input: ObserveRequestInput = {
    userAgent: sanitizeStr(req.body?.userAgent || req.headers['user-agent'] || 'Bytespider/1.0', 320),
    path: sanitizeStr(req.body?.path || '/content/catalog', 200),
    method: sanitizeStr(req.body?.method || 'GET', 16),
    vantagePoint: sanitizeStr(req.body?.vantagePoint || 'ybl250.online', 96),
    asn: sanitizeStr(req.body?.asn || 'AS138699', 32),
    ja4: sanitizeStr(req.body?.ja4 || 't13d1516h2_bytespider_a1', 64),
    acceptLanguage: req.body?.acceptLanguage !== undefined ? sanitizeStr(req.body.acceptLanguage, 64) : '',
    secChUa: req.body?.secChUa !== undefined ? sanitizeStr(req.body.secChUa, 128) : '',
    secChUaPlatform: req.body?.secChUaPlatform !== undefined ? sanitizeStr(req.body.secChUaPlatform, 64) : '',
    secChUaMobile: req.body?.secChUaMobile !== undefined ? sanitizeStr(req.body.secChUaMobile, 16) : '',
    acceptEncoding: req.body?.acceptEncoding !== undefined ? sanitizeStr(req.body.acceptEncoding, 64) : 'gzip, br',
    httpProtocol: sanitizeStr(req.body?.httpProtocol || 'http/2', 16),
    cfVerifiedBot: Boolean(req.body?.cfVerifiedBot)
  };

  let lastDecision: ObserveDecision | null = null;
  const allMinted: SvuNoveltyToken[] = [];
  for (let i = 0; i < repeatCount; i++) {
    lastDecision = observeBotRequest(input);
    if (lastDecision.mintedTokens.length > 0) {
      allMinted.push(...lastDecision.mintedTokens);
    }
  }

  res.json({
    ok: true,
    processedHits: repeatCount,
    decision: lastDecision,
    mintedTokens: allMinted,
    overview: getIntelligenceEngineOverview()
  });
});

// ============================================================================
// PHASE 3: SILENT SUBSTATION METERING ROLLUP & HARDENED ANTI-SPOOF EDGE EXPORT
// ============================================================================

const RADAR_HITLOG_PATH = path.resolve(DATA_DIR, 'radar_hitlog.jsonl');
if (!RADAR_HITLOG_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid hitlog path boundary');
}

interface CohortRollupEntry {
  cohortId: ObservedCohortId;
  label: string;
  phase: string;
  edgeAction: string;
  hits: number;
  sharePct: number;
  uniqueUserAgents: string[];
  asns: string[];
  substations: Record<SubstationId, number>;
  topPaths: Array<{ path: string; hits: number }>;
  firstSeenUtc: string | null;
  lastSeenUtc: string | null;
}

function isInternalGameFeedRecord(ua: string, asn: string, reqPath: string): boolean {
  const uaClean = ua.trim();
  if (!uaClean) return true;
  if (/^(ETH-BLK-|SOL-SLOT-)/i.test(asn)) return true;
  if (/^\/m2m\/(eth-hop|sol-hop)\//i.test(reqPath)) return true;
  if (/AxiomHunterTarget|M2M-ContractTraceBot|M2M-ProgramCPIBot|VoucherEnumScraper/i.test(uaClean)) {
    return true;
  }
  return false;
}

export function buildCohortSubstationRollup() {
  const metaByCohort: Record<
    | 'SPOOFED_INDEXER_IMPERSONATOR'
    | 'BYTEDANCE_AS138699'
    | 'US_AI_LABS'
    | 'CLOUD_SCRIPT_AS14061'
    | 'RESIDENTIAL_HEADLESS_AS7922',
    { label: string; phase: string; edgeAction: string }
  > = {
    SPOOFED_INDEXER_IMPERSONATOR: {
      label: '0. Spoofed Search-Indexer Impersonators (Fake Googlebot/Bingbot)',
      phase: 'Phase 1/2: Cryptographic ASN + cf.client.bot Trap (3x Punitive Surge)',
      edgeAction: 'Never trust bare indexer UA strings; verify official ASN + cf.client.bot, log signed canary & enforce 3x punitive x402 toll'
    },
    BYTEDANCE_AS138699: {
      label: '1. ByteDance (Bytespider + Spoofed Android 10 Masks)',
      phase: 'Phase 3: Cross-UA TLS Pinning & Substation Metering',
      edgeAction: 'Pin JA4+AS138699 across UA rotations (Bytespider -> Android 10 Chrome), trigger 3x anti-spoof surge & meter passes in SUB-01/SUB-02'
    },
    US_AI_LABS: {
      label: '2. US AI Labs & Social Indexers (GPTBot, ClaudeBot, Meta)',
      phase: 'Phase 2: Dual-Protocol 402 + Pay Per Crawl',
      edgeAction: 'Emit PAYMENT-REQUIRED (x402 v2) + crawler-price headers + Web Bot Auth verification (0 free allowance)'
    },
    CLOUD_SCRIPT_AS14061: {
      label: '3. Cloud Script Harvesters (AS14061 DigitalOcean)',
      phase: 'Phase 1: Zero-Compute WAF Credential & Fake-UA Lock',
      edgeAction: 'Block /.env, /vault/*, fake indexer UAs & AS14061 at Cloudflare WAF before Worker wakes'
    },
    RESIDENTIAL_HEADLESS_AS7922: {
      label: '4. Residential Headless Probes (AS7922 Comcast Stealth Chrome)',
      phase: 'Phase 2: JA4/Client-Hints Spoof Detector + Mandatory 402',
      edgeAction: 'Catch JA4/Sec-CH-UA stealth contradictions on AS7922; zero free previews — enforce 3x punitive x402 clearance'
    }
  };

  type BucketAcc = {
    hits: number;
    uas: Set<string>;
    asns: Set<string>;
    substations: Record<SubstationId, number>;
    pathCounts: Map<string, number>;
    firstSeenUtc: string | null;
    lastSeenUtc: string | null;
  };

  const buckets: Record<string, BucketAcc> = {};
  for (const id of Object.keys(metaByCohort)) {
    buckets[id] = {
      hits: 0,
      uas: new Set<string>(),
      asns: new Set<string>(),
      substations: {
        'SUB-01-YBL-STEMS': 0,
        'SUB-02-DRS-LATENT': 0,
        'SUB-04-PERIMETER-CREDENTIAL': 0
      },
      pathCounts: new Map<string, number>(),
      firstSeenUtc: null,
      lastSeenUtc: null
    };
  }

  let excludedInternalCount = 0;
  let totalExternalHits = 0;

  const ingestRow = (ua: string, asn: string, reqPath: string, ts: string, weight = 1) => {
    if (isInternalGameFeedRecord(ua, asn, reqPath)) {
      excludedInternalCount += weight;
      return;
    }
    const { cohort, substation } = classifyCohortAndSubstation(ua, asn, reqPath);
    const b = buckets[cohort];
    if (!b) return;
    totalExternalHits += weight;
    b.hits += weight;
    if (ua) b.uas.add(ua.slice(0, 96));
    if (asn && asn !== 'AS0') b.asns.add(asn.split(/\s+/)[0].toUpperCase());
    b.substations[substation] = (b.substations[substation] || 0) + weight;
    b.pathCounts.set(reqPath, (b.pathCounts.get(reqPath) || 0) + weight);
    if (ts && ts.length >= 10) {
      if (!b.firstSeenUtc || ts < b.firstSeenUtc) b.firstSeenUtc = ts;
      if (!b.lastSeenUtc || ts > b.lastSeenUtc) b.lastSeenUtc = ts;
    }
  };

  // 1. Fold historical data/radar_hitlog.jsonl (18-day external baseline)
  try {
    if (fs.existsSync(RADAR_HITLOG_PATH)) {
      const lines = fs.readFileSync(RADAR_HITLOG_PATH, 'utf8').split('\n');
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const o = JSON.parse(line);
          const ua = sanitizeStr(o.ua || o.user_agent || o.who?.user_agent || '', 200);
          const asn = sanitizeStr(o.asn || o.origin_asn || o.who?.asn || 'AS0', 48);
          const reqPath = sanitizeStr(o.path || o.what?.target_path || '/', 160);
          const ts = sanitizeStr(o.isoTimestamp || o.timestamp || '', 40);
          ingestRow(ua, asn, reqPath, ts, 1);
        } catch {}
      }
    }
  } catch {}

  // 2. Fold live deduplicated engine observations
  for (const obs of Object.values(store.observations)) {
    ingestRow(obs.uaFamily || obs.family, obs.asn, obs.paths[0] || '/', obs.lastSeenAt, obs.hits);
  }

  const cohorts: CohortRollupEntry[] = (
    Object.keys(metaByCohort) as Array<keyof typeof metaByCohort>
  ).map((cohortId) => {
    const b = buckets[cohortId];
    const meta = metaByCohort[cohortId];
    const topPaths = [...b.pathCounts.entries()]
      .sort((a, z) => z[1] - a[1])
      .slice(0, 5)
      .map(([p, h]) => ({ path: p, hits: h }));

    return {
      cohortId,
      label: meta.label,
      phase: meta.phase,
      edgeAction: meta.edgeAction,
      hits: b.hits,
      sharePct: totalExternalHits > 0 ? Number(((b.hits / totalExternalHits) * 100).toFixed(1)) : 0,
      uniqueUserAgents: [...b.uas].slice(0, 8),
      asns: [...b.asns].slice(0, 8),
      substations: b.substations,
      topPaths,
      firstSeenUtc: b.firstSeenUtc,
      lastSeenUtc: b.lastSeenUtc
    };
  });

  const substationTotals: Record<SubstationId, number> = {
    'SUB-01-YBL-STEMS': 0,
    'SUB-02-DRS-LATENT': 0,
    'SUB-04-PERIMETER-CREDENTIAL': 0
  };
  for (const c of cohorts) {
    substationTotals['SUB-01-YBL-STEMS'] += c.substations['SUB-01-YBL-STEMS'];
    substationTotals['SUB-02-DRS-LATENT'] += c.substations['SUB-02-DRS-LATENT'];
    substationTotals['SUB-04-PERIMETER-CREDENTIAL'] += c.substations['SUB-04-PERIMETER-CREDENTIAL'];
  }

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    basis: 'factual_observations_zero_simulated_dollars',
    isni: '0000 0005 2901 4366',
    termsUrl: '/licensing/terms',
    totalExternalHits,
    excludedInternalGameHits: excludedInternalCount,
    substationTotals,
    cohorts
  };
}

export function buildCloudflareEdgeExport() {
  const phase1WafExpression = [
    '(',
    '  (http.host eq "drsdairfna.online" or ends_with(http.host, ".drsdairfna.online"))',
    '  and (',
    '    http.request.uri.path in {"/.env" "/vault/credentials" "/wp-login.php" "/xmlrpc.php"}',
    '    or starts_with(http.request.uri.path, "/vault/")',
    '    or starts_with(http.request.uri.path, "/.git")',
    '    or (ip.geoip.asnum eq 14061 and not starts_with(http.request.uri.path, "/api/payments/") and not starts_with(http.request.uri.path, "/api/intel/pow/"))',
    '    or (',
    '      lower(http.user_agent) matches "(googlebot|adsbot-google|bingbot|applebot|duckduckbot|yandexbot|baiduspider)"',
    '      and not cf.client.bot',
    '    )',
    '  )',
    ')'
  ].join('\n');

  const phase2WorkerSnippet = `// Cloudflare Worker — Gloves-Off Anti-Spoof + Dual-Protocol 402 Toll Gate (x402 v2 + 3x Punitive Surge)
// NEVER trusts bare User-Agent strings: verifies cf.botManagement.verifiedBot + ASN + JA4 consistency
const CLAIMED_INDEXERS = /googlebot|adsbot-google|bingbot|applebot(?!-extended)|duckduckbot/i;
const INDEXER_ALLOWED_ASNS = new Set([15169, 396982, 19527, 8075, 8068, 714, 6185]);
const DATACENTER_CRAWLER_ASNS = new Set([138699, 394089, 14061, 16509, 14618, 32934, 24940, 16276, 20473]);
const GATED_PATHS = /^\\/(stems|catalog|content|feed|vault|audio)(\\/|$)/i;
const ETH_PAY_TO = '${TRUST_WALLET_ETH_RECEIVER}';
const SOL_PAY_TO = '${TRUST_WALLET_SOL_RECEIVER}';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const ua = request.headers.get('user-agent') || '';
    const asn = Number(request.cf?.asn || 0);
    const ja4 = String(request.cf?.botManagement?.ja4 || request.headers.get('cf-ja4') || '');
    const cfVerified = Boolean(request.cf?.botManagement?.verifiedBot || request.cf?.verifiedBotCategory === 'Search Engine Crawler');

    // 0. Search Indexer Verification: bare Googlebot/Bingbot UA from unauthorized ASN is CAUGHT as a spoofer!
    const claimsIndexer = CLAIMED_INDEXERS.test(ua);
    if (claimsIndexer && cfVerified && INDEXER_ALLOWED_ASNS.has(asn) && !url.pathname.startsWith('/stems/')) {
      return fetch(request);
    }

    // 1. Phase 1 Credential & DigitalOcean Lock
    if (url.pathname === '/.env' || url.pathname.startsWith('/vault/') || asn === 14061) {
      return new Response(JSON.stringify({ ok: false, substation: 'SUB-04-PERIMETER-CREDENTIAL' }), {
        status: 403,
        headers: { 'content-type': 'application/json', 'x-substation': 'SUB-04-PERIMETER-CREDENTIAL' }
      });
    }

    // 2. 6-Signal Spoof & Stack-Mismatch Detection (Fake Indexer, Datacenter Browser Masquerade, Missing Sec-CH-UA, JA4 mismatch)
    const claimsBrowser = /Mozilla\\/5\\.0/i.test(ua) && /Chrome\\/|Safari\\/|Firefox\\//i.test(ua) && !/bot|crawl|spider/i.test(ua);
    const missingClientHints = /Chrome\\/1[1-9]\\d/i.test(ua) && !request.headers.get('sec-ch-ua');
    const mobilePlatformMismatch = /Android|iPhone/i.test(ua) && /Windows|macOS|Linux/i.test(request.headers.get('sec-ch-ua-platform') || '');
    const isSpoofer =
      (claimsIndexer && !cfVerified) ||
      (claimsBrowser && DATACENTER_CRAWLER_ASNS.has(asn)) ||
      (claimsBrowser && (missingClientHints || mobilePlatformMismatch)) ||
      /HeadlessChrome|Puppeteer|Playwright/i.test(ua);

    const isAutomated = isSpoofer || [138699, 394089, 8075, 16509, 32934, 7922].includes(asn)
      || /bytespider|gptbot|claudebot|meta-external|scrapy|python-requests|curl\\//i.test(ua);

    const hasPaymentProof = Boolean(request.headers.get('x-m2m-payment-token') || request.headers.get('payment-signature') || request.headers.get('x-hashcash-proof'));

    if (GATED_PATHS.test(url.pathname) && isAutomated && !hasPaymentProof) {
      const mult = isSpoofer ? 3 : 1;
      const isStem = url.pathname.startsWith('/stems/') || url.pathname.startsWith('/content/stems');
      const priceUsd = isSpoofer ? '0.045' : (isStem ? '0.015' : '0.005');
      const ethWei = isSpoofer ? '45000000000000' : '15000000000000';
      const solLamports = isSpoofer ? '150000' : '50000';

      const paymentRequired = btoa(JSON.stringify({
        x402Version: 2,
        resource: { url: url.pathname, mimeType: 'application/json' },
        accepts: [
          { scheme: 'exact', network: 'eip155:1', asset: 'NATIVE_ETH', amount: ethWei, payTo: ETH_PAY_TO },
          { scheme: 'exact', network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', asset: 'NATIVE_SOL', amount: solLamports, payTo: SOL_PAY_TO }
        ],
        extensions: { tariffMultiplier: mult + 'x', spoofDetected: isSpoofer, ja4, verifyUrl: '/api/payments/m2m/verify', powChallengeUrl: '/api/intel/pow/challenge' }
      }));

      return new Response(JSON.stringify({
        ok: false,
        status: 402,
        isSpoofing: isSpoofer,
        punitiveMultiplier: mult + 'x',
        substation: isStem ? 'SUB-01-YBL-STEMS' : 'SUB-02-DRS-LATENT',
        discover: { verifyPaymentUrl: '/api/payments/m2m/verify', powChallengeUrl: '/api/intel/pow/challenge', termsUrl: '/licensing/terms' }
      }), {
        status: 402,
        headers: {
          'content-type': 'application/json',
          'PAYMENT-REQUIRED': paymentRequired,
          'crawler-price': priceUsd,
          'crawler-currency': 'USD',
          'x-tariff-multiplier': mult + 'x',
          'x-spoof-surge': isSpoofer ? '3x-PUNITIVE' : '1x-BASE',
          'x-ja4-consistency': 'REQUIRED'
        }
      });
    }

    return fetch(request);
  }
};`;

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    receivers: {
      eth: TRUST_WALLET_ETH_RECEIVER,
      sol: TRUST_WALLET_SOL_RECEIVER
    },
    phase1WafExpression,
    phase2WorkerSnippet
  };
}

botIntelligenceRouter.get('/api/intel/cohorts/rollup', (_req: Request, res: Response) => {
  res.json(buildCohortSubstationRollup());
});

botIntelligenceRouter.get('/api/intel/cloudflare-export', (_req: Request, res: Response) => {
  res.json(buildCloudflareEdgeExport());
});
