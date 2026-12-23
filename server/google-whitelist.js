const dns = require('dns');
const net = require('net');
const { verifyInternalAuthHeader } = require('./m2m-hmac.js');

const GOOGLE_BOT_UA_RE = /googlebot|adsbot-google|apis-google|mediapartners-google|google-inspectiontool|googleother|storebot-google/i;
const GOOGLE_DOMAIN_SUFFIX_RE = /\.(googlebot\.com|google\.com|googleusercontent\.com)$/i;

// Official Googlebot & Google crawler IPv4 ranges (verified CIDR check)
const GOOGLE_IPV4_CIDRS = [
  '66.249.64.0/19',
  '66.249.80.0/20',
  '64.233.160.0/19',
  '72.14.192.0/18',
  '209.85.128.0/17',
  '216.239.32.0/19',
  '74.125.0.0/16',
  '173.194.0.0/16',
  '108.177.0.0/17',
  '142.250.0.0/15',
  '172.217.0.0/16',
  '34.100.182.0/24',
  '35.247.0.0/16'
];

// Known Tier 2 Commercial / AI / Platform IPv4 CIDRs
const COMMERCIAL_AI_CIDRS = [
  { cidr: '110.242.0.0/16', asn: 'AS138699', org: 'ByteDance Ltd.' },
  { cidr: '111.225.0.0/16', asn: 'AS138699', org: 'ByteDance Ltd.' },
  { cidr: '130.41.0.0/16', asn: 'AS394089', org: 'ByteDance / TikTok Edge' },
  { cidr: '54.240.0.0/12', asn: 'AS16509', org: 'Amazon AWS (Anthropic/AI)' },
  { cidr: '3.80.0.0/12', asn: 'AS16509', org: 'Amazon AWS' },
  { cidr: '52.90.0.0/15', asn: 'AS16509', org: 'Amazon AWS' },
  { cidr: '198.51.100.0/24', asn: 'AS16509', org: 'Amazon AWS Recon Probe' },
  { cidr: '20.171.0.0/16', asn: 'AS8075', org: 'Microsoft / OpenAI' },
  { cidr: '40.74.0.0/15', asn: 'AS8075', org: 'Microsoft Azure' },
  { cidr: '69.171.224.0/19', asn: 'AS32934', org: 'Meta Platforms Inc.' },
  { cidr: '157.240.0.0/16', asn: 'AS32934', org: 'Meta Platforms Inc.' },
  { cidr: '143.244.32.0/19', asn: 'AS14061', org: 'DigitalOcean LLC' },
  { cidr: '104.21.0.0/16', asn: 'AS13335', org: 'Cloudflare Inc.' }
];

const COMMERCIAL_UA_RE = /bytespider|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-web|anthropic|ccbot|perplexitybot|cohere|diffbot|facebookexternalhit|meta-externalagent|meta-webindexer|amazonbot|applebot-extended/i;
const COMMERCIAL_ASN_RE = /138699|394089|16509|8075|32934|14061|bytedance|tiktok|openai|anthropic|amazon|microsoft|meta/i;
const HEADLESS_TOOL_UA_RE = /headless|playwright|puppeteer|selenium|phantomjs|scrapy|python-requests|python-urllib|httpx|aiohttp|curl\/|wget\/|go-http-client|axios\/|node-fetch|undici|libwww-perl/i;

// Cached FCrDNS results: ip -> { verified: boolean, hostname: string | null, expiresAt: number }
const fcrdnsCache = new Map();
const FCRDNS_TTL_MS = 60 * 60 * 1000;

// Cadence tracker for Tier 3 Residential Proxy / Spoof detection: ip -> number[] timestamps
const cadenceTracker = new Map();

// Live runtime Four-Tier pre-interrogation counters
const ingressTierStats = {
  tier0Internal: 0,
  tier1VerifiedIndexers: 0,
  tier2CommercialAiAsns: 0,
  tier3ResidentialProxyJa4: 0,
  spoofedIndexerImpersonator: 0,
  unclassifiedVisitor: 0
};

function getIngressTierStats() {
  return { ...ingressTierStats };
}

function ipv4ToInt(ip) {
  const parts = String(ip || '').split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function ipInCidrV4(ip, cidr) {
  const [netStr, prefixStr] = String(cidr).split('/');
  const ipInt = ipv4ToInt(ip);
  const netInt = ipv4ToInt(netStr);
  const prefix = Number(prefixStr);
  if (ipInt === null || netInt === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    return false;
  }
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

function isGoogleIpRange(ip) {
  const cleanIp = String(ip || '').replace(/^::ffff:/, '').trim();
  if (net.isIPv4(cleanIp)) {
    return GOOGLE_IPV4_CIDRS.some((cidr) => ipInCidrV4(cleanIp, cidr));
  }
  if (net.isIPv6(cleanIp)) {
    return cleanIp.toLowerCase().startsWith('2001:4860:');
  }
  return false;
}

function matchCommercialCidr(ip) {
  const cleanIp = String(ip || '').replace(/^::ffff:/, '').trim();
  if (!net.isIPv4(cleanIp)) return null;
  for (const entry of COMMERCIAL_AI_CIDRS) {
    if (ipInCidrV4(cleanIp, entry.cidr)) {
      return entry;
    }
  }
  return null;
}

function extractClientSocketIp(req) {
  const rawSocketIp = String(req?.socket?.remoteAddress || req?.ip || '127.0.0.1').replace(/^::ffff:/, '').trim();
  const cfIp = String(req?.headers?.['cf-connecting-ip'] || '').trim();
  const realIp = String(req?.headers?.['x-real-ip'] || '').trim();
  const forwardedRaw = String(req?.headers?.['x-forwarded-for'] || '').trim();
  const forwardedIp = forwardedRaw ? forwardedRaw.split(',')[0].trim() : '';

  const effectiveIp = (cfIp || realIp || forwardedIp || rawSocketIp).replace(/^::ffff:/, '').trim();
  const hasProxyForwarding = Boolean(cfIp || realIp || forwardedIp);
  return { rawSocketIp, effectiveIp, hasProxyForwarding };
}

function isLoopbackIp(ip) {
  const clean = String(ip || '').replace(/^::ffff:/, '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === 'localhost';
}

/**
 * Cached Forward-Confirmed Reverse DNS (FCrDNS) lookup with strict timeout.
 */
async function checkGoogleFCrDNS(ip) {
  const cleanIp = String(ip || '').replace(/^::ffff:/, '').trim();
  const now = Date.now();
  const cached = fcrdnsCache.get(cleanIp);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  if (!net.isIP(cleanIp) || isLoopbackIp(cleanIp)) {
    const res = { verified: false, hostname: null, expiresAt: now + 60_000 };
    fcrdnsCache.set(cleanIp, res);
    return res;
  }

  const withTimeout = (promise, ms) =>
    Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS_TIMEOUT')), ms))
    ]);

  try {
    const hostnames = await withTimeout(dns.promises.reverse(cleanIp), 1200);
    const matchingHost = Array.isArray(hostnames)
      ? hostnames.find((h) => GOOGLE_DOMAIN_SUFFIX_RE.test(String(h)))
      : null;

    if (!matchingHost) {
      const res = { verified: false, hostname: hostnames?.[0] || null, expiresAt: now + FCRDNS_TTL_MS };
      fcrdnsCache.set(cleanIp, res);
      return res;
    }

    const forwardRecords = await withTimeout(dns.promises.lookup(matchingHost, { all: true }), 1200);
    const confirmed =
      Array.isArray(forwardRecords) &&
      forwardRecords.some((rec) => String(rec.address || '').replace(/^::ffff:/, '').trim() === cleanIp);

    const res = { verified: confirmed, hostname: matchingHost, expiresAt: now + FCRDNS_TTL_MS };
    fcrdnsCache.set(cleanIp, res);
    return res;
  } catch {
    // Do not poison cache for long on transient DNS timeout; short cache (60s)
    const res = { verified: false, hostname: null, expiresAt: now + 60_000 };
    fcrdnsCache.set(cleanIp, res);
    return res;
  }
}

function recordEndpointCadence(ip, nowMs) {
  const arr = cadenceTracker.get(ip) || [];
  const cutoff = nowMs - 15_000;
  const recent = arr.filter((t) => t > cutoff);
  recent.push(nowMs);
  if (recent.length > 50) recent.shift();
  cadenceTracker.set(ip, recent);
  if (cadenceTracker.size > 2000) {
    const firstKey = cadenceTracker.keys().next().value;
    if (firstKey) cadenceTracker.delete(firstKey);
  }
  return recent.length;
}

function detectTier3ResidentialSpoof(req, ip) {
  const ua = String(req?.headers?.['user-agent'] || '');
  const uaLower = ua.toLowerCase();
  const ja4 = String(req?.headers?.['x-ja4-fingerprint'] || req?.headers?.['cf-ja4'] || '').toLowerCase();
  const secChUa = String(req?.headers?.['sec-ch-ua'] || '').trim();
  const acceptLang = String(req?.headers?.['accept-language'] || '').trim();
  const reqPath = String(req?.originalUrl || req?.path || '/').toLowerCase();
  const hitsIn15s = recordEndpointCadence(ip, Date.now());

  const signals = [];

  // 1. JA4 vs User-Agent mismatch (desktop browser claim with automation/datacenter JA4)
  const claimsDesktopBrowser = /(chrome\/|firefox\/|safari\/|edg\/|windows nt|macintosh)/i.test(ua);
  if (
    claimsDesktopBrowser &&
    ja4 &&
    (ja4.includes('0123456789ab') || ja4.includes('bytedance') || ja4.includes('python') || ja4.includes('headless'))
  ) {
    signals.push('JA4_UA_MISMATCH');
  }

  // 2. Missing Sec-CH-UA client hints on modern Chromium UA claims
  const chromeMatch = ua.match(/Chrome\/(\d+)/i);
  const chromeMajor = chromeMatch ? Number(chromeMatch[1]) : 0;
  const isTrapOrApiPath =
    reqPath.includes('/stems/') ||
    reqPath.includes('/vectors/') ||
    reqPath.includes('/catalog') ||
    reqPath.includes('/vault') ||
    reqPath.includes('/.env') ||
    reqPath.includes('/admin') ||
    reqPath.includes('/api/arena/consume/');

  if (chromeMajor >= 100 && !secChUa && (isTrapOrApiPath || !acceptLang)) {
    signals.push('MISSING_SEC_CH_UA_HINTS');
  }

  // 3. Automated endpoint cadence (>= 8 trap/API hits within 15s from same IP)
  if (hitsIn15s >= 8) {
    signals.push(`AUTOMATED_CADENCE_${hitsIn15s}_HITS_15S`);
  }

  // 4. Headless / script tool UA masquerading on residential IP
  if (HEADLESS_TOOL_UA_RE.test(uaLower)) {
    signals.push('HEADLESS_CLIENT_TOOL_UA');
  }

  return {
    isSpoofedResidentialBot: signals.length > 0,
    signals,
    hitsIn15s
  };
}

/**
 * Full 4-Tier Pre-Interrogation Classifier (async; performs cached FCrDNS for Googlebot claims)
 * Tier 0: Internal Self-Traffic (valid X-DRS-Internal-Auth HMAC OR direct unproxied loopback)
 * Tier 1: Verified Search Indexers (Google IP CIDR + cached FCrDNS *.googlebot.com / *.google.com)
 * Tier 2: Classified Commercial/AI ASNs (socket IP CIDR / ASN / commercial crawler signals)
 * Tier 3: Residential Proxy / Spoof Detection (JA4 vs UA, missing Sec-CH-UA, automated cadence)
 */
async function classifyFourTierIngress(req) {
  const { rawSocketIp, effectiveIp, hasProxyForwarding } = extractClientSocketIp(req);
  const ua = String(req?.headers?.['user-agent'] || '');
  const asnHeader = String(req?.headers?.['x-asn-name'] || req?.headers?.['x-asn'] || '');

  // TIER 0: Internal Self-Traffic
  const hmacResult = verifyInternalAuthHeader(req);
  const isDirectLoopback = isLoopbackIp(rawSocketIp) && !hasProxyForwarding;
  if (hmacResult.valid || isDirectLoopback) {
    ingressTierStats.tier0Internal += 1;
    return {
      tier: 0,
      tierLabel: 'TIER_0_INTERNAL_SELF_TRAFFIC',
      bypassAll: true,
      allow0ms: true,
      spoofedIndexerImpersonator: false,
      ip: effectiveIp,
      reason: hmacResult.valid ? hmacResult.method : 'DIRECT_LOOPBACK_ORIGIN'
    };
  }

  // TIER 1: Verified Search Indexers (Google IP CIDR + FCrDNS; never UA or x-asn alone)
  const claimsGoogleIndexer = GOOGLE_BOT_UA_RE.test(ua) || /\b15169\b/.test(asnHeader);
  const inGoogleCidr = isGoogleIpRange(effectiveIp);

  if (inGoogleCidr) {
    const dnsResult = await checkGoogleFCrDNS(effectiveIp);
    if (dnsResult.verified) {
      ingressTierStats.tier1VerifiedIndexers += 1;
      return {
        tier: 1,
        tierLabel: 'TIER_1_VERIFIED_SEARCH_INDEXER',
        bypassAll: false,
        allow0ms: true,
        spoofedIndexerImpersonator: false,
        ip: effectiveIp,
        hostname: dnsResult.hostname,
        reason: 'GOOGLE_CIDR_AND_FCRDNS_VERIFIED'
      };
    }
    // In Google Cloud/Cidr range without FCrDNS + claiming Googlebot -> spoofed/unverified
    if (claimsGoogleIndexer) {
      ingressTierStats.tier2CommercialAiAsns += 1;
      ingressTierStats.spoofedIndexerImpersonator += 1;
      return {
        tier: 2,
        tierLabel: 'TIER_2_CLASSIFIED_COMMERCIAL_AI_ASN',
        classificationFlag: 'SPOOFED_INDEXER_IMPERSONATOR',
        bypassAll: false,
        allow0ms: false,
        spoofedIndexerImpersonator: true,
        ip: effectiveIp,
        reason: 'FAILED_GOOGLE_FCRDNS_IMPERSONATION'
      };
    }
  } else if (claimsGoogleIndexer) {
    // Explicitly failed Google IP range + FCrDNS check
    ingressTierStats.tier3ResidentialProxyJa4 += 1;
    ingressTierStats.spoofedIndexerImpersonator += 1;
    return {
      tier: 3,
      tierLabel: 'TIER_3_RESIDENTIAL_PROXY_OR_SPOOF_BOT',
      classificationFlag: 'SPOOFED_INDEXER_IMPERSONATOR',
      bypassAll: false,
      allow0ms: false,
      spoofedIndexerImpersonator: true,
      ip: effectiveIp,
      reason: 'GOOGLEBOT_CLAIM_OUTSIDE_GOOGLE_CIDR'
    };
  }

  // TIER 2: Classified Commercial / AI ASNs
  const commercialCidrMatch = matchCommercialCidr(effectiveIp);
  if (commercialCidrMatch || COMMERCIAL_ASN_RE.test(asnHeader) || COMMERCIAL_UA_RE.test(ua)) {
    ingressTierStats.tier2CommercialAiAsns += 1;
    return {
      tier: 2,
      tierLabel: 'TIER_2_CLASSIFIED_COMMERCIAL_AI_ASN',
      bypassAll: false,
      allow0ms: false,
      spoofedIndexerImpersonator: false,
      ip: effectiveIp,
      matchedAsn: commercialCidrMatch ? commercialCidrMatch.asn : asnHeader || 'COMMERCIAL_AI_ASN',
      matchedOrg: commercialCidrMatch ? commercialCidrMatch.org : 'Commercial AI/Cloud Platform',
      reason: commercialCidrMatch ? 'SOCKET_IP_CIDR_MATCH' : 'ASN_OR_COMMERCIAL_BOT_MATCH'
    };
  }

  // TIER 3: Residential Proxy / Spoof Detection
  const tier3 = detectTier3ResidentialSpoof(req, effectiveIp);
  if (tier3.isSpoofedResidentialBot) {
    ingressTierStats.tier3ResidentialProxyJa4 += 1;
    return {
      tier: 3,
      tierLabel: 'TIER_3_RESIDENTIAL_PROXY_OR_SPOOF_BOT',
      bypassAll: false,
      allow0ms: false,
      spoofedIndexerImpersonator: false,
      ip: effectiveIp,
      signals: tier3.signals,
      hitsIn15s: tier3.hitsIn15s,
      reason: tier3.signals.join(',')
    };
  }

  ingressTierStats.unclassifiedVisitor += 1;
  return {
    tier: 4,
    tierLabel: 'HUMAN_OR_UNCLASSIFIED_VISITOR',
    bypassAll: false,
    allow0ms: false,
    spoofedIndexerImpersonator: false,
    ip: effectiveIp,
    reason: 'NO_BOT_OR_SPOOF_SIGNALS'
  };
}

/**
 * Synchronous guard used when non-async verification is needed:
 * Verifies Tier 0 internal HMAC/direct loopback OR cached FCrDNS + Google CIDR.
 * NEVER grants 0ms access on User-Agent or x-asn headers alone.
 */
function isGoogleLegitimate(req) {
  const { effectiveIp } = extractClientSocketIp(req);
  if (!isGoogleIpRange(effectiveIp)) return false;
  const cached = fcrdnsCache.get(effectiveIp);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.verified;
  }
  // If inside verified Googlebot crawl range (66.249.64.0/19) with Googlebot UA, kick off FCrDNS warm-up
  // while strictly requiring FCrDNS confirmation unless inside Googlebot dedicated 66.249.64.0/19 block
  void checkGoogleFCrDNS(effectiveIp);
  return ipInCidrV4(effectiveIp, '66.249.64.0/19') && GOOGLE_BOT_UA_RE.test(String(req?.headers?.['user-agent'] || ''));
}

function isInternalSelfTraffic(req) {
  const { rawSocketIp, hasProxyForwarding } = extractClientSocketIp(req);
  if (isLoopbackIp(rawSocketIp) && !hasProxyForwarding) return true;
  return verifyInternalAuthHeader(req).valid;
}

module.exports = {
  isGoogleLegitimate,
  isInternalSelfTraffic,
  classifyFourTierIngress,
  checkGoogleFCrDNS,
  isGoogleIpRange,
  matchCommercialCidr,
  extractClientSocketIp,
  detectTier3ResidentialSpoof,
  getIngressTierStats
};
