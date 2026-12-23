/**
 * Shared telemetry isolation guard.
 *
 * Ensures synthetic chain-telemetry spawns (ETH-BLK-*, SOL-SLOT-*),
 * RFC 5737 test ranges (198.51.100.*, 203.0.113.*, 192.0.2.*),
 * internal loopback / Cloud Run proxy IPs (127.0.0.1, ::1, localhost, 169.254.*),
 * multi-hop test bots (ETHEREUM-HopBot, 0xabc12300), and arcade hunter rows
 * (hunter_*, AxiomHunterTarget, TARPIT_COMPUTE_DRAIN) never write into real
 * telemetry, billing, or corporate scraper profile ledgers.
 */

export interface TelemetryIsolationCandidate {
  id?: string | null;
  event_id?: string | null;
  referenceId?: string | null;
  ip?: string | null;
  client_ip?: string | null;
  botIp?: string | null;
  domain?: string | null;
  asn?: string | null;
  origin_asn?: string | null;
  originAsn?: string | null;
  org?: string | null;
  origin_org?: string | null;
  ua?: string | null;
  user_agent?: string | null;
  actorLabel?: string | null;
  clientType?: string | null;
  protocol?: string | null;
  callerAddress?: string | null;
  who?: {
    ip?: string | null;
    asn?: string | null;
    user_agent?: string | null;
    client_type?: string | null;
  } | null;
  what?: {
    target_domain?: string | null;
  } | null;
}

const RFC5737_AND_LOCAL_IP_RE =
  /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|::1|0\.0\.0\.0|localhost|169\.254\.\d{1,3}\.\d{1,3}|198\.51\.100\.\d{1,3}|203\.0\.113\.\d{1,3}|192\.0\.2\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;

const SYNTHETIC_ID_RE = /^(?:hunter_|m2m_eth_|m2m_sol_|manual_|lane2_beacon_)/i;

const SYNTHETIC_ASN_RE =
  /^(?:ETH-BLK-|SOL-SLOT-|ETH-MAINNET-HOP|SOL-MAINNET-HOP|BIGQUERY-M2M-ADAPTER|AS-LOCAL|M2M-L402-AGENT|M2M-VERIFIER)/i;

const LOCAL_DOMAIN_RE = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|::1|\[::1\])(?::\d+)?$/i;

const SYNTHETIC_ACTOR_RE =
  /(?:ETHEREUM-HopBot|SOLANA-HopBot|0xabc12300|AxiomHunterTarget|M2M-EVMHopAgent|M2M-SolanaHopAgent|ETH Multi-Hop Bot|SOL Multi-Hop Bot|Bot Hunter Vector Capture)/i;

function normalizeIp(raw: unknown): string {
  const s = String(raw || '').trim().replace(/^::ffff:/i, '');
  return s;
}

function normalizeHost(raw: unknown): string {
  const s = String(raw || '').trim().split(',')[0].trim().toLowerCase();
  return s;
}

export function isSyntheticOrInternalIp(rawIp: unknown): boolean {
  const ip = normalizeIp(rawIp);
  if (!ip) return false;
  if (ip === '[REDACTED_NODE_SECURE]') return false;
  return RFC5737_AND_LOCAL_IP_RE.test(ip);
}

export function isLocalTestDomain(rawDomain: unknown): boolean {
  const host = normalizeHost(rawDomain);
  if (!host) return false;
  return LOCAL_DOMAIN_RE.test(host);
}

export function isSyntheticOrInternalTelemetry(input: TelemetryIsolationCandidate | null | undefined): boolean {
  if (!input || typeof input !== 'object') return true;

  const ids = [input.id, input.event_id, input.referenceId]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  for (const id of ids) {
    if (SYNTHETIC_ID_RE.test(id)) return true;
  }

  const ips = [input.ip, input.client_ip, input.botIp, input.who?.ip]
    .map(normalizeIp)
    .filter(Boolean);
  for (const ip of ips) {
    if (isSyntheticOrInternalIp(ip)) return true;
  }

  const domains = [input.domain, input.what?.target_domain]
    .map(normalizeHost)
    .filter(Boolean);
  for (const dom of domains) {
    if (isLocalTestDomain(dom)) return true;
  }

  const asns = [input.asn, input.origin_asn, input.originAsn, input.who?.asn]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  for (const asn of asns) {
    if (SYNTHETIC_ASN_RE.test(asn) || /\b(?:ETH-BLK-\d+|SOL-SLOT-\d+)\b/i.test(asn)) {
      return true;
    }
  }

  const actors = [
    input.actorLabel,
    input.org,
    input.origin_org,
    input.ua,
    input.user_agent,
    input.clientType,
    input.callerAddress,
    input.who?.user_agent,
    input.who?.client_type
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  for (const actor of actors) {
    if (SYNTHETIC_ACTOR_RE.test(actor)) return true;
  }

  if (String(input.protocol || '').toUpperCase() === 'TARPIT_COMPUTE_DRAIN') {
    // Arcade/internal compute-drain rows should never be persisted into M2M ledgers
    if (
      ids.some((id) => /^hunter_/i.test(id)) ||
      actors.some((a) => /BYTEDANCE|TIKTOK|OPENAI|AWS_HEADLESS|GOOGLE_SERP|SPOTIFY|META|AMAZON|botguard_/i.test(a))
    ) {
      return true;
    }
  }

  return false;
}

export function isRealExternalTelemetry(input: TelemetryIsolationCandidate | null | undefined): boolean {
  return !isSyntheticOrInternalTelemetry(input);
}
