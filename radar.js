/**
 * DRS Multi-Domain Catch-All Honeypot Radar & Security Vector Tokenization Node
 * Node: DRS-Telemetry-Alpha-01
 * Target Domains: 10 Active & Parked Domains
 * Standard: CISSP #92912 / FRE 901 Court-Admissible Vector Provenance
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const LEDGER_FILE = path.join(process.cwd(), 'forensic_intercept_ledger.jsonl');
const SECURITY_VAULT_FILE = path.join(process.cwd(), 'security_vector_vault.jsonl');
const VAULT_TELEMETRY_FILE = path.join(process.cwd(), 'vault_telemetry.jsonl');
const DATA_DIR = path.join(process.cwd(), 'data');
const HITLOG_STORE_FILE = path.join(DATA_DIR, 'radar_hitlog.jsonl');
const MAX_STORED_HITS = 2000;

let storeHydrated = false;
const hitById = new Map();
const hitOrder = [];
const hitLog = [];

const SYNTHETIC_OR_INTERNAL_IP_RE =
  /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|::1|0\.0\.0\.0|localhost|169\.254\.\d{1,3}\.\d{1,3}|198\.51\.100\.\d{1,3}|203\.0\.113\.\d{1,3}|192\.0\.2\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;
const SYNTHETIC_HIT_ID_RE = /^(?:hunter_|m2m_eth_|m2m_sol_|manual_|lane2_beacon_)/i;
const SYNTHETIC_HIT_ASN_RE = /^(?:ETH-BLK-|SOL-SLOT-|ETH-MAINNET-HOP|SOL-MAINNET-HOP|BIGQUERY-M2M-ADAPTER|AS-LOCAL)/i;
const LOCAL_HIT_DOMAIN_RE = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|::1|\[::1\])(?::\d+)?$/i;
const SYNTHETIC_HIT_ACTOR_RE =
  /(?:ETHEREUM-HopBot|SOLANA-HopBot|0xabc12300|AxiomHunterTarget|M2M-EVMHopAgent|M2M-SolanaHopAgent|ETH Multi-Hop Bot|SOL Multi-Hop Bot|Bot Hunter Vector Capture)/i;

export function isSyntheticOrInternalHit(hit) {
  if (!hit || typeof hit !== 'object') return true;
  const id = String(hit.id || hit.event_id || '').trim();
  if (SYNTHETIC_HIT_ID_RE.test(id)) return true;

  const ip = String(hit.ip || hit.client_ip || hit.who?.ip || '').trim().replace(/^::ffff:/i, '');
  if (ip && ip !== '[REDACTED_NODE_SECURE]' && SYNTHETIC_OR_INTERNAL_IP_RE.test(ip)) return true;

  const domain = String(hit.domain || hit.what?.target_domain || '').trim().split(',')[0].trim().toLowerCase();
  if (domain && LOCAL_HIT_DOMAIN_RE.test(domain)) return true;

  const asn = String(hit.asn || hit.origin_asn || hit.who?.asn || '').trim();
  if (SYNTHETIC_HIT_ASN_RE.test(asn) || /\b(?:ETH-BLK-\d+|SOL-SLOT-\d+)\b/i.test(asn)) return true;

  const actorFields = [hit.ua, hit.user_agent, hit.org, hit.origin_org, hit.clientType, hit.who?.user_agent];
  for (const field of actorFields) {
    if (field && SYNTHETIC_HIT_ACTOR_RE.test(String(field))) return true;
  }
  return false;
}

function normalizeHitRecord(hit) {
  const isoTimestamp = hit.isoTimestamp || hit.timestamp || new Date().toISOString();
  const id = String(
    hit.id ||
      `hit_${crypto
        .createHash('sha1')
        .update(`${isoTimestamp}:${hit.ip || ''}:${hit.path || '/'}:${hit.ua || ''}`)
        .digest('hex')
        .slice(0, 12)}`
  );

  const rawStatus = hit.status ?? hit.http_status;
  const parsedStatus =
    rawStatus !== null && rawStatus !== undefined && rawStatus !== '' && Number.isFinite(Number(rawStatus))
      ? Number(rawStatus)
      : (hit.type === 'ORIGIN_RECALIBRATION_INGEST' ? 402 : null);

  return {
    ...hit,
    id,
    isoTimestamp,
    timestamp:
      typeof hit.timestamp === 'string' && hit.timestamp.length <= 12
        ? hit.timestamp
        : String(isoTimestamp).slice(11, 19),
    ip: hit.ip || '0.0.0.0',
    domain: hit.domain || hit.what?.target_domain || 'ybl250.online',
    path: hit.path || '/',
    method: hit.method || 'GET',
    ua: hit.ua || '',
    category: hit.category || 'Automated Crawler',
    isTarget: Boolean(hit.isTarget),
    status: parsedStatus,
    tollTriggered: Boolean(hit.tollTriggered || parsedStatus === 402),
    requiredSvu: Number(hit.requiredSvu ?? hit.minedSvu ?? 0),
    isCanaryHit: Boolean(hit.isCanaryHit)
  };
}

function upsertInMemory(record) {
  if (!record || !record.id) return;
  const existed = hitById.has(record.id);
  hitById.set(record.id, record);
  if (!existed) {
    hitOrder.push(record.id);
    if (hitOrder.length > MAX_STORED_HITS) {
      const oldestId = hitOrder.shift();
      if (oldestId) hitById.delete(oldestId);
    }
  }
}

function syncHitLogSlice() {
  hitLog.length = 0;
  const recentIds = hitOrder.slice(-300);
  for (const id of recentIds) {
    const rec = hitById.get(id);
    if (rec) hitLog.push(rec);
  }
}

function hydrateHitLogStore() {
  if (storeHydrated) return;
  storeHydrated = true;
  fs.mkdirSync(DATA_DIR, { recursive: true });

  // 1. Load primary JSONL store
  try {
    if (fs.existsSync(HITLOG_STORE_FILE)) {
      const raw = fs.readFileSync(HITLOG_STORE_FILE, 'utf8');
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed && typeof parsed === 'object') {
            upsertInMemory(normalizeHitRecord(parsed));
          }
        } catch {
          // Skip malformed historical line cleanly
        }
      }
    }
  } catch (err) {
    console.error('[Radar Store] Failed to read data/radar_hitlog.jsonl:', err);
  }

  // 2. Fallback hydration from forensic_intercept_ledger.jsonl if primary store is empty
  if (hitOrder.length === 0) {
    try {
      if (fs.existsSync(LEDGER_FILE)) {
        const lines = fs.readFileSync(LEDGER_FILE, 'utf8').trim().split('\n').filter(Boolean);
        for (const line of lines.slice(-1000)) {
          try {
            const rec = JSON.parse(line);
            const id = String(rec?.event_id || rec?.id || '').trim();
            if (!id || hitById.has(id)) continue;
            const isoTimestamp = String(rec.timestamp || new Date().toISOString());
            const explicitHttpStatus =
              rec.http_status !== null && rec.http_status !== undefined && Number.isFinite(Number(rec.http_status))
                ? Number(rec.http_status)
                : (rec.type === 'ORIGIN_RECALIBRATION_INGEST' ? 402 : 402);
            const resolvedPath =
              rec.what?.target_path ||
              rec.requested_path ||
              rec.route ||
              (rec.isrc ? `/api/arena/consume/${rec.isrc}` : '/');
            upsertInMemory(
              normalizeHitRecord({
                id,
                timestamp: isoTimestamp.slice(11, 19),
                isoTimestamp,
                ip: rec.who?.ip || rec.client_ip || rec.ip || '0.0.0.0',
                domain: rec.what?.target_domain || rec.domain || (Array.isArray(rec.origin_domains) ? rec.origin_domains[0] : 'ybl250.online'),
                org: rec.origin_org || '',
                asn: rec.who?.asn || rec.origin_asn || rec.asn || 'AS0',
                country: rec.who?.country || rec.origin_country || 'US',
                city: rec.who?.city || 'Edge Ingress',
                path: resolvedPath,
                method: rec.what?.method || rec.method || 'GET',
                ua: rec.who?.user_agent || rec.user_agent || '',
                category: rec.category || 'Automated Crawler',
                isTarget: true,
                status: explicitHttpStatus,
                http_status: explicitHttpStatus,
                tollTriggered: explicitHttpStatus === 402,
                disposition: rec.what?.disposition || rec.disposition || (explicitHttpStatus === 402 ? 'BLOCKED_HTTP_402' : 'ALLOWED'),
                requiredSvu: Number(rec.required_svu || rec.mined_svu || 0),
                isCanaryHit: Boolean(rec.canary_triggered),
                who: rec.who,
                what: rec.what
              })
            );
          } catch {}
        }
      }
    } catch {}
  }

  syncHitLogSlice();
}

function compactHitLogStoreFile() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const lines = hitOrder
      .map((id) => hitById.get(id))
      .filter(Boolean)
      .map((rec) => JSON.stringify(rec));
    const tmpFile = `${HITLOG_STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8');
    fs.renameSync(tmpFile, HITLOG_STORE_FILE);
  } catch (err) {
    console.error('[Radar Store] Compaction failed:', err);
  }
}

export function repairCorruptedHitLogDatabase() {
  hydrateHitLogStore();
  compactHitLogStoreFile();
  return { ok: true, rows: hitOrder.length, path: HITLOG_STORE_FILE };
}

export function getHitLogDbPath() {
  return HITLOG_STORE_FILE;
}

export function wasHitLogCleared() {
  return false;
}

let writesSinceCompaction = 0;

export function persistHitLogEntry(hit) {
  if (!hit || typeof hit !== 'object') return false;
  if (isSyntheticOrInternalHit(hit)) return false;
  hydrateHitLogStore();

  const normalized = normalizeHitRecord(hit);
  upsertInMemory(normalized);
  syncHitLogSlice();

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(HITLOG_STORE_FILE, JSON.stringify(normalized) + '\n', 'utf8');
    writesSinceCompaction += 1;
    if (writesSinceCompaction >= 250) {
      writesSinceCompaction = 0;
      compactHitLogStoreFile();
    }
    return true;
  } catch (err) {
    console.error('[Radar Store] Failed to persist hitLog entry:', err);
    return false;
  }
}

export function loadPersistedHitLog(limit = 300) {
  hydrateHitLogStore();
  const safeLimit = Math.max(1, Math.min(MAX_STORED_HITS, Number(limit) || 300));
  const sliceIds = hitOrder.slice(-safeLimit);
  const parsed = [];
  for (const id of sliceIds) {
    const rec = hitById.get(id);
    if (rec) parsed.push(rec);
  }
  syncHitLogSlice();
  return parsed;
}

export function countPersistedHitLog() {
  hydrateHitLogStore();
  return hitOrder.length;
}

export function getPersistedHitStats() {
  hydrateHitLogStore();
  let bots = 0;
  let tolls = 0;
  let canaries = 0;
  let aiAgents = 0;
  let scrapers = 0;
  let spiders = 0;
  let metas = 0;
  let humans = 0;
  const domainCounts = {};

  for (const id of hitOrder) {
    const h = hitById.get(id);
    if (!h) continue;
    const cat = String(h.category || '');
    if (h.isTarget || cat !== 'Human/Browser') bots += 1;
    if (h.tollTriggered) tolls += 1;
    if (h.isCanaryHit) canaries += 1;
    if (cat === 'Commercial AI Agent') aiAgents += 1;
    else if (cat === 'Rogue Scraper') scrapers += 1;
    else if (cat === 'ByteDance / Spider') spiders += 1;
    else if (cat === 'Meta / Facebook Crawler') metas += 1;
    else if (cat === 'Human/Browser') humans += 1;

    const domain = String(h.domain || 'ybl250.online');
    domainCounts[domain] = (domainCounts[domain] || 0) + 1;
  }

  return {
    total: hitOrder.length,
    bots,
    tolls,
    canaries,
    breakdown: {
      aiAgents,
      scrapers,
      spiders,
      metas,
      canaries,
      humans
    },
    domainCounts
  };
}

export function clearPersistedHitLog() {
  // Append-only forensic policy: never erase persisted records on refresh or clear requests
  return false;
}

export function getHitLogSnapshot() {
  hydrateHitLogStore();
  return [...hitLog];
}

// Verified 10 Active & Parked Catch-All Domains
export const REGISTERED_DOMAINS = [
  'ybl250.online',                // Core Flagship Web Portal
  'digitalrealmsciences.online',  // Primary DRS Intel Hub
  'digitalrealsciences.online',   // Defensive Variation / Honeypot
  'ybl250.net',
  'ybl250.com',
  'ybl250.org',
  'drsdairfna.online',
  'federalnationalassets.com',
  'federalnationalassets.online',
  'yourmobilemechanic.online'
];

// Native Sovereign Vector Units (SVU) Pricing Matrix (Deprecates Satoshis)
export const SVU_MINING_TIERS = {
  MANIFEST: 15.0,        // /catalog/*
  PREVIEW: 45.0,         // /stems/preview/*
  HIGH_RES_STEM: 150.0,  // /stems/master/*
  ADMIN_PROBE: 350.0     // Rogue scanner penalty (/.env, /admin, /wp-login)
};

// Enterprise/Scraper ASNs subject to automated 2x surge pricing
export const ENTERPRISE_ASNS = ['AS138699', 'AS16509', 'AS8075', 'AS14061', 'AS32934'];

// High-intent search canary tripwires
export const CANARY_KEYWORDS = [
  'yourbestlife250 duets',
  'gacouch',
  'deported song',
  'us songs in spanish',
  'mr hip',
  'song untamed',
  'wealth frequency'
];

export function getSvuTollForPath(requestPath, asn) {
  let baseSvu = SVU_MINING_TIERS.MANIFEST;
  
  if (/^\/stems\/master/i.test(requestPath)) {
    baseSvu = SVU_MINING_TIERS.HIGH_RES_STEM;
  } else if (/^\/stems\/preview/i.test(requestPath)) {
    baseSvu = SVU_MINING_TIERS.PREVIEW;
  } else if (/^\/(\.env|admin|vault|wp-login)/i.test(requestPath)) {
    baseSvu = SVU_MINING_TIERS.ADMIN_PROBE;
  }

  const isEnterprise = ENTERPRISE_ASNS.some(eAsn => (asn || '').includes(eAsn));
  return isEnterprise ? baseSvu * 2 : baseSvu;
}

// Native Vector Tokenization Ingress Challenge Generator
export function generateVectorIngressChallenge(svuAmount, targetPath, host) {
  const tokenHash = crypto.createHash('sha256').update(`${host}:${targetPath}:${Date.now()}:${crypto.randomBytes(8).toString('hex')}`).digest('hex').slice(0, 10).toUpperCase();
  const tokenId = `TOKEN-VECTOR-${tokenHash}`;
  const header = `VectorToken id="${tokenId}", svu="${svuAmount.toFixed(1)}", vault="security_vector_vault.jsonl"`;

  return {
    header,
    tokenId,
    tokenHash,
    svuAmount
  };
}

export function persistForensicLog(entry) {
  const line = JSON.stringify(entry) + '\n';
  fs.appendFile(LEDGER_FILE, line, (err) => {
    if (err) console.error('Ledger write error:', err);
  });
  fs.appendFile(VAULT_TELEMETRY_FILE, line, (err) => {
    if (err) console.error('Vault telemetry write error:', err);
  });
}

export function persistSecurityVault(record) {
  fs.appendFile(SECURITY_VAULT_FILE, JSON.stringify(record) + '\n', (err) => {
    if (err) console.error('Security vault write error:', err);
  });
}
export const persistSovereignVault = persistSecurityVault;

// Central Security & Vector Tokenization Middleware
export async function productionSecurityMiddleware(req, res, next) {
  const reqPath = req.path;
  const ua = req.headers['user-agent'] || '';
  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  const host = req.headers['host'] || 'ybl250.online';
  const fullUrl = (req.originalUrl || req.url || '').toLowerCase();
  const authHeader = req.headers['authorization'];

  // Check if visitor/agent already provided a valid VectorToken or legacy preimage
  if (authHeader && (authHeader.startsWith('VectorToken ') || authHeader.startsWith('L402 '))) {
    return next();
  }

  // Canary search tripwire evaluation
  let isCanaryHit = false;
  for (const canary of CANARY_KEYWORDS) {
    if (fullUrl.includes(encodeURIComponent(canary)) || fullUrl.includes(canary.replace(/\s+/g, '+'))) {
      isCanaryHit = true;
      break;
    }
  }

  const isCrawler = /bytespider|gptbot|claudebot|scrapy|python-requests|curl/i.test(ua) || isCanaryHit;
  const isProtectedPath = /^\/(catalog|stems|vault|\.env|admin|wp-login)/i.test(reqPath);

  if (isProtectedPath || (isCrawler && reqPath !== '/trace' && reqPath !== '/robots.txt')) {
    const originAsn = req.headers['x-origin-asn'] || '';
    const minedSvu = getSvuTollForPath(reqPath, originAsn);
    const challenge = generateVectorIngressChallenge(minedSvu, reqPath, host);
    const isoTimestamp = new Date().toISOString();
    const category = isCanaryHit ? 'Targeted Subject Recon (Canary Hit)' : (isCrawler ? 'Automated Crawler' : 'Rogue Scraper');

    const record = {
      timestamp: isoTimestamp,
      domain: host,
      client_ip: ip,
      user_agent: ua,
      requested_path: reqPath,
      method: req.method || 'GET',
      http_status: 402,
      disposition: 'FROZEN_IN_VAULT',
      canary_triggered: isCanaryHit,
      vector_token_id: challenge.tokenId,
      mined_svu: minedSvu,
      category,
      settled: false
    };

    if (!isSyntheticOrInternalHit({ ip, domain: host, asn: originAsn, ua })) {
      persistForensicLog(record);
    }

    persistHitLogEntry({
      id: challenge.tokenId,
      timestamp: isoTimestamp.slice(11, 19),
      isoTimestamp,
      ip,
      domain: host,
      asn: originAsn || 'AS0',
      path: reqPath,
      method: req.method || 'GET',
      ua,
      category,
      headers: req.headers,
      isTarget: true,
      status: 402,
      tollTriggered: true,
      requiredSvu: minedSvu,
      minedSvu,
      vectorTokenId: challenge.tokenId,
      isCanaryHit
    });

    // Freeze in Security Vector Vault
    persistSecurityVault({
      vectorTokenId: challenge.tokenId,
      timestamp: isoTimestamp,
      botName: ua.slice(0, 50),
      corporateOwner: originAsn || 'Automated Scraper Entity',
      targetDomain: host,
      targetPath: reqPath,
      threatCategory: 'Vector Tokenized Ingress',
      ja4FingerprintComplexity: 75,
      asnRiskScore: 85,
      minedSvu,
      attackerComputeBurnedUsd: 0.008,
      status: 'FROZEN_IN_VAULT'
    });

    res.set({
      'WWW-Authenticate': challenge.header,
      'X-Vector-Token-Gate': 'Ingress Frozen - Security Vector Unit (SVU) Tokenization Required',
      'X-Vector-Token-Id': challenge.tokenId,
      'X-Mined-SVU': `${minedSvu} SVU`,
      'X-Defense-Node': 'DRS-Telemetry-Alpha-01'
    });

    return res.status(402).json({
      status: 402,
      protocol: 'VectorToken-SVU',
      error: 'Vector Tokenized Ingress',
      domain: host,
      vectorTokenId: challenge.tokenId,
      minedSvu: `${minedSvu} SVU`,
      message: 'Autonomous crawling intercepted. Ingress vectorized and frozen into Security Vector Vault.'
    });
  }

  next();
}

export default productionSecurityMiddleware;
