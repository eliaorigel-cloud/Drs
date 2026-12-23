import express, { Request, Response, Router } from 'express';
import zlib from 'zlib';
import {
  TRUST_WALLET_ETH_RECEIVER,
  TRUST_WALLET_SOL_RECEIVER,
  FREE_REQUESTS_PER_DAY,
  POW_DIFFICULTY_BITS,
  CURRENT_TERMS_HASH,
  observeBotRequest
} from './bot-intelligence-engine';
import { appendPartnerflowEvent } from './partnerflow-ledger';

const DEFAULT_TARGET_DOMAIN = 'drsdairfna.online';
const FALLBACK_PUBLISHED_ORIGIN = 'https://ais-pre-3dxnxkk562adftikkcj3p3-858207271457.us-east1.run.app';

const HOSTNAME_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function isPrivateOrLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h === '0.0.0.0' ||
    h === '[::1]' ||
    h === '::1'
  ) {
    return true;
  }
  if (/^127\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

export function sanitizeTargetDomain(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/^\.+|\.+$/g, '');

  if (cleaned && cleaned.length <= 90 && HOSTNAME_RE.test(cleaned) && !isPrivateOrLocalHost(cleaned)) {
    return cleaned;
  }
  return DEFAULT_TARGET_DOMAIN;
}

export function resolveSafeOriginUrl(rawOrigin: unknown, req: Request, targetDomain: string): string {
  const candidates: string[] = [];
  if (typeof rawOrigin === 'string' && rawOrigin.trim()) {
    candidates.push(rawOrigin.trim());
  }
  if (process.env.APP_URL && process.env.APP_URL.trim() && process.env.APP_URL !== 'MY_APP_URL') {
    candidates.push(process.env.APP_URL.trim());
  }
  const fwdHost = String(req.headers['x-forwarded-host'] || req.headers['host'] || '')
    .split(',')[0]
    .trim();
  if (fwdHost && !fwdHost.toLowerCase().includes(targetDomain)) {
    candidates.push(`https://${fwdHost}`);
  }
  candidates.push(FALLBACK_PUBLISHED_ORIGIN);

  for (const candidate of candidates) {
    try {
      const withProto = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
      const parsed = new URL(withProto);
      if (parsed.protocol !== 'https:') continue;
      if (parsed.username || parsed.password) continue;
      const host = parsed.hostname.toLowerCase();
      if (!HOSTNAME_RE.test(host) || isPrivateOrLocalHost(host)) continue;
      if (host === targetDomain || host === `www.${targetDomain}`) continue;
      return parsed.origin;
    } catch {
      continue;
    }
  }

  return FALLBACK_PUBLISHED_ORIGIN;
}

// ============================================================================
// PURE NODE PKZIP BUILDER (CRC-32 + DEFLATE, ZERO EXTERNAL DEPENDENCIES)
// ============================================================================
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getUTCFullYear());
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export interface ZipEntryInput {
  name: string; // forward-slash relative path inside archive, no leading slash
  content: string | Buffer;
}

export function createZipArchive(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  const { dosTime, dosDate } = getDosDateTime();

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content, 'utf8');
    const crc = computeCrc32(rawBuf);
    const compressedBuf = zlib.deflateRawSync(rawBuf, { level: 9 });

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // compression method: DEFLATE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHeader, nameBuf, compressedBuf);

    // Central directory file header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // DEFLATE
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of Central Directory signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // disk with central dir
  eocd.writeUInt16LE(entries.length, 8); // entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(centralDirBuf.length, 12); // central dir size
  eocd.writeUInt32LE(offset, 16); // central dir offset
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

// ============================================================================
// CLOUDFLARE DROP-IN ARTIFACT GENERATORS FOR drsdairfna.online
// ============================================================================
export interface CloudflareDeploymentKit {
  domain: string;
  workerProjectName: string;
  originUrl: string;
  generatedAt: string;
  receivers: {
    eth: string;
    sol: string;
  };
  files: {
    'worker.js': string;
    'wrangler.toml': string;
    'waf-custom-rule.txt': string;
    '_routes.json': string;
    '_headers': string;
    'robots.txt': string;
    'index.html': string;
    'README-CLOUDFLARE-DEPLOY.md': string;
  };
}

export function buildCloudflareDropInKit(domain: string, originUrl: string): CloudflareDeploymentKit {
  const safeDomain = sanitizeTargetDomain(domain);
  const domainSlug = safeDomain.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  const workerProjectName = `${domainSlug}-axiom-perimeter`;
  const generatedAt = new Date().toISOString();

  const domainJson = JSON.stringify(safeDomain);
  const originJson = JSON.stringify(originUrl);
  const ethJson = JSON.stringify(TRUST_WALLET_ETH_RECEIVER);
  const solJson = JSON.stringify(TRUST_WALLET_SOL_RECEIVER);
  const termsHashJson = JSON.stringify(CURRENT_TERMS_HASH);

  const wafExpression = [
    '(',
    `  (http.host eq "${safeDomain}" or ends_with(http.host, ".${safeDomain}"))`,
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

  const robotsTxt = [
    `# ${safeDomain} — Axiom Counter-Spoofing & Mandatory M2M Toll Policy`,
    '# Search indexers verified via official ASN + TLS/Web-Bot-Auth receive untouched origin content at 0ms.',
    '# WARNING: Spoofing Googlebot/Bingbot/Applebot or browser User-Agents triggers a 3x punitive x402 surge & canary dossier.',
    'User-agent: Googlebot',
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
    `# Service-Discovery: https://${safeDomain}/.well-known/bothunt`,
    `# On-Chain-Verify: https://${safeDomain}/api/payments/m2m/verify`,
    `# Hashcash-Challenge: https://${safeDomain}/api/intel/pow/challenge`,
    `# Machine-Terms: https://${safeDomain}/licensing/terms`,
    `# Free-Daily-Allowance: ${FREE_REQUESTS_PER_DAY} requests/day (mandatory cover charge active)`,
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /.env',
    'Disallow: /vault/',
    ''
  ].join('\n');

  const fallbackHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeDomain} — Axiom M2M Counter-Spoofing & Edge Toll Perimeter</title>
  <style>
    body { margin: 0; background: #020617; color: #e2e8f0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 680px; width: 100%; background: #0f172a; border: 1px solid rgba(34,211,238,0.4); border-radius: 14px; padding: 28px; box-sizing: border-box; }
    .tag { display: inline-block; padding: 4px 10px; border-radius: 6px; background: rgba(16,185,129,0.15); border: 1px solid rgba(16,185,129,0.5); color: #6ee7b7; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; }
    h1 { font-size: 20px; margin: 14px 0 8px; color: #f8fafc; }
    p { font-size: 13px; line-height: 1.6; color: #94a3b8; margin: 8px 0; }
    code { background: #020617; color: #67e8f9; padding: 2px 6px; border-radius: 4px; font-size: 12px; word-break: break-all; }
    .box { margin-top: 16px; padding: 14px; border-radius: 10px; background: #020617; border: 1px solid #1e293b; font-size: 12px; line-height: 1.7; }
    a { color: #38bdf8; text-decoration: none; }
  </style>
</head>
<body>
  <div class="card">
    <span class="tag">CLOUDFLARE EDGE ARMED // ${safeDomain.toUpperCase()}</span>
    <h1>Axiom Counter-Spoofing &amp; x402 Edge Gate Active</h1>
    <p>Your Cloudflare edge perimeter on <strong>${safeDomain}</strong> is live and enforcing Phase 1 credential locks, ASN-verified search indexer checks, and 1x/3x x402 ETH/SOL tolls.</p>
    <div class="box">
      <div><strong>Configured Origin App URL:</strong> <code>${originUrl}</code></div>
      <div><strong>ETH Trust Wallet Receiver:</strong> <code>${TRUST_WALLET_ETH_RECEIVER}</code></div>
      <div><strong>SOL Trust Wallet Receiver:</strong> <code>${TRUST_WALLET_SOL_RECEIVER}</code></div>
      <div><strong>Edge Diagnostics:</strong> <a href="/cdn-cgi/drs-edge-health">/cdn-cgi/drs-edge-health</a> &bull; <a href="/.well-known/bothunt">/.well-known/bothunt</a></div>
    </div>
    <p style="margin-top:16px;">If you just clicked <strong>Publish</strong> in AI Studio, set your published Cloud Run URL in Cloudflare Dashboard &rarr; Workers &amp; Pages &rarr; Settings &rarr; Variables as <code>ORIGIN_APP_URL</code> for instant live dashboard routing.</p>
  </div>
</body>
</html>`;

  const workerJs = `/**
 * AXIOM CLOUDFLARE EDGE WORKER & REVERSE-PROXY GATEWAY
 * Domain: ${safeDomain}
 * Generated: ${generatedAt}
 *
 * Works out-of-the-box in BOTH:
 *   1. Cloudflare Pages Drag-and-Drop (as _worker.js inside the drop-in .zip)
 *   2. Cloudflare Workers (paste or upload as worker.js + attach Custom Domain ${safeDomain})
 *
 * Optional Cloudflare Worker Environment Variables (Settings -> Variables):
 *   - ORIGIN_APP_URL: Override the published full-stack app origin URL anytime without re-uploading code
 *   - CLOUDFLARE_EDGE_TOKEN: Optional shared secret matching your origin's CLOUDFLARE_EDGE_TOKEN secret
 */

const PRIMARY_DOMAIN = ${domainJson};
const DEFAULT_ORIGIN_URL = ${originJson};
const ETH_PAY_TO = ${ethJson};
const SOL_PAY_TO = ${solJson};
const CURRENT_TERMS_HASH = ${termsHashJson};
const FALLBACK_HTML = ${JSON.stringify(fallbackHtml)};
const ROBOTS_TXT = ${JSON.stringify(robotsTxt)};

const CLAIMED_INDEXERS = [
  { name: 'Googlebot', re: /googlebot|adsbot-google|apis-google|mediapartners-google|google-inspectiontool|storebot-google/i, asns: new Set([15169, 396982, 19527, 36040]) },
  { name: 'Bingbot', re: /bingbot|msnbot|adidxbot/i, asns: new Set([8075, 8068]) },
  { name: 'Applebot', re: /applebot(?!-extended)/i, asns: new Set([714, 6185]) },
  { name: 'DuckDuckBot', re: /duckduckbot/i, asns: new Set([8075, 16509, 14618]) },
  { name: 'YandexBot', re: /yandexbot|yandeximages|yandexmobilebot/i, asns: new Set([13238, 208722]) },
  { name: 'Baiduspider', re: /baiduspider/i, asns: new Set([55967, 38365, 23724]) }
];

const DATACENTER_CRAWLER_ASNS = new Set([138699, 394089, 14061, 16509, 14618, 8075, 32934, 24940, 16276, 63949, 20473, 9009, 212238]);
const LOCK_PATHS_RE = /^\\/(\\.env|vault(\\/|$)|wp-login\\.php|wp-admin(\\/|$)|xmlrpc\\.php|\\.git)/i;
const PROTECTED_ASSET_RE = /^\\/(stems|catalog|content|feed|audio|vectors)(\\/|$)/i;
const AUTOMATED_UA_RE = /bytespider|tiktok|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-web|anthropic|meta-external|facebookexternalhit|perplexitybot|ccbot|amazonbot|cohere-ai|scrapy|python-requests|aiohttp|httpx|curl\\/|wget\\/|go-http-client|axios\\/|undici|node-fetch|headlesschrome|puppeteer|playwright|selenium/i;

function resolveOrigin(env) {
  const raw = (env && env.ORIGIN_APP_URL ? String(env.ORIGIN_APP_URL) : DEFAULT_ORIGIN_URL).trim();
  return raw.replace(/\\/+$/, '');
}

function deriveTlsFingerprint(request) {
  const cf = request.cf || {};
  const entJa4 = cf.botManagement && cf.botManagement.ja4 ? String(cf.botManagement.ja4) : '';
  const hdrJa4 = request.headers.get('cf-ja4') || request.headers.get('x-ja4-fingerprint') || '';
  if (entJa4) return entJa4;
  if (hdrJa4) return hdrJa4;
  // Deterministic TLS stack fingerprint fallback for Cloudflare Free / Pro zones
  const tlsVer = String(cf.tlsVersion || 'TLSv1.3').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const cipher = String(cf.tlsCipher || 'AEAD').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14).toLowerCase();
  const proto = String(cf.httpProtocol || 'HTTP/2').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  return \`t_\${tlsVer}_\${proto}_\${cipher}\`;
}

function evaluateSearchIndexer(ua, asn, pathname, cfVerified) {
  for (const idx of CLAIMED_INDEXERS) {
    if (idx.re.test(ua)) {
      if (LOCK_PATHS_RE.test(pathname) || /^\\/(stems\\/master|content\\/stems)/i.test(pathname)) {
        return { claimsIndexer: true, verified: false, name: idx.name, reason: \`SPOOFED_INDEXER_RESTRICTED_PATH:\${idx.name}\` };
      }
      if (idx.asns.has(asn) || cfVerified) {
        return { claimsIndexer: true, verified: true, name: idx.name, reason: null };
      }
      return { claimsIndexer: true, verified: false, name: idx.name, reason: \`SPOOFED_INDEXER_UNAUTHORIZED_ASN:\${idx.name}@AS\${asn}\` };
    }
  }
  return { claimsIndexer: false, verified: false, name: null, reason: null };
}

function detectEdgeSpoofing(request, ua, asn, pathname, idxResult) {
  const contradictions = [];
  if (idxResult.claimsIndexer && !idxResult.verified && idxResult.reason) {
    contradictions.push(idxResult.reason);
  }

  const claimsBrowser = /Mozilla\\/5\\.0/i.test(ua) && /Chrome\\/|CriOS\\/|Safari\\/|Firefox\\//i.test(ua) && !/bot|crawl|spider|slurp/i.test(ua);
  const chromeMatch = ua.match(/Chrome\\/(\\d+)/i);
  const chromeMajor = chromeMatch ? Number(chromeMatch[1]) : 0;
  const secChUa = request.headers.get('sec-ch-ua') || '';
  const secChPlat = request.headers.get('sec-ch-ua-platform') || '';
  const secChMob = request.headers.get('sec-ch-ua-mobile') || '';
  const acceptLang = request.headers.get('accept-language') || '';

  if (/HeadlessChrome|Puppeteer|Playwright|Selenium|PhantomJS/i.test(ua)) {
    contradictions.push('HEADLESS_STEALTH_AUTOMATION_RUNTIME');
  }
  if (claimsBrowser && DATACENTER_CRAWLER_ASNS.has(asn)) {
    contradictions.push(\`DATACENTER_ASN_BROWSER_MASQUERADE:AS\${asn}\`);
  }
  if (claimsBrowser && chromeMajor >= 110 && !secChUa) {
    contradictions.push(\`CHROMIUM_\${chromeMajor}_MISSING_SEC_CH_UA\`);
  }
  if (/Android|iPhone|iPad|Mobile/i.test(ua)) {
    if (secChPlat && /Windows|macOS|Linux|CrOS/i.test(secChPlat) && !/Android/i.test(secChPlat)) {
      contradictions.push(\`MOBILE_UA_DESKTOP_CH_PLATFORM:\${secChPlat.replace(/"/g, '')}\`);
    }
    if (secChMob === '?0') {
      contradictions.push('MOBILE_UA_SEC_CH_MOBILE_FALSE');
    }
  }
  if (claimsBrowser && PROTECTED_ASSET_RE.test(pathname) && !acceptLang.trim()) {
    contradictions.push('BROWSER_UA_MISSING_ACCEPT_LANGUAGE_ON_ASSET');
  }

  return contradictions;
}

function dispatchEdgeTelemetryBeacon(ctx, originUrl, env, payload) {
  if (!ctx || typeof ctx.waitUntil !== 'function' || !originUrl) return;
  const headers = {
    'content-type': 'application/json',
    'user-agent': 'Axiom-Cloudflare-Edge-Beacon/2.0'
  };
  if (env && env.CLOUDFLARE_EDGE_TOKEN) {
    headers['x-cf-edge-token'] = String(env.CLOUDFLARE_EDGE_TOKEN);
  }
  ctx.waitUntil(
    fetch(\`\${originUrl}/api/intel/edge-beacon\`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    }).catch(() => {})
  );
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const originUrl = resolveOrigin(env);
    const ua = request.headers.get('user-agent') || '';
    const cf = request.cf || {};
    const asn = Number(cf.asn || 0);
    const asnTag = asn > 0 ? \`AS\${asn}\` : (request.headers.get('x-asn') || 'AS0');
    const ja4 = deriveTlsFingerprint(request);
    const cfVerified = Boolean(
      (cf.botManagement && cf.botManagement.verifiedBot) ||
      cf.verifiedBotCategory === 'Search Engine Crawler'
    );
    const vantageHost = url.hostname || PRIMARY_DOMAIN;

    // 0a. Instant Cloudflare Edge Diagnostic Endpoint
    if (url.pathname === '/cdn-cgi/drs-edge-health') {
      return new Response(JSON.stringify({
        ok: true,
        edgeNode: 'cloudflare-axiom-counter-spoof-v2',
        domain: vantageHost,
        originAppUrl: originUrl,
        caller: {
          asn: asnTag,
          asOrganization: cf.asOrganization || null,
          country: cf.country || null,
          tlsFingerprint: ja4,
          cfVerifiedBot: cfVerified
        },
        receivers: { eth: ETH_PAY_TO, sol: SOL_PAY_TO },
        tariffs: {
          freeAllowancePerDay: 0,
          base1x: { eth: '0.000015 ETH', sol: '0.000050 SOL', catalogUsd: '0.005', stemsUsd: '0.015' },
          punitive3xSpoofSurge: { eth: '0.000045 ETH', sol: '0.000150 SOL', usd: '0.045' }
        }
      }, null, 2), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
      });
    }

    // 0b. Edge-Native Discovery Guarantees (/robots.txt & /.well-known/bothunt always online at <1ms)
    if (url.pathname === '/robots.txt') {
      return new Response(ROBOTS_TXT, {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-axiom-edge': vantageHost }
      });
    }

    if (url.pathname === '/.well-known/bothunt') {
      return new Response(JSON.stringify({
        service: 'axiom-counter-spoofing-and-m2m-toll-grid',
        domain: vantageHost,
        posture: 'mandatory-x402-or-hashcash-pow-3x-spoof-surge',
        freeAllowancePerDay: 0,
        receivers: { eth: ETH_PAY_TO, sol: SOL_PAY_TO },
        honestDeclaredBotToll: { eth: '0.000015 ETH', sol: '0.000050 SOL', catalogUsd: '0.005', stemsUsd: '0.015' },
        caughtSpoofer3xToll: { eth: '0.000045 ETH', sol: '0.000150 SOL', usd: '0.045' },
        endpoints: {
          verifyPaymentUrl: \`https://\${vantageHost}/api/payments/m2m/verify\`,
          powChallengeUrl: \`https://\${vantageHost}/api/intel/pow/challenge\`,
          powVerifyUrl: \`https://\${vantageHost}/api/intel/pow/verify\`,
          termsUrl: \`https://\${vantageHost}/licensing/terms\`,
          acceptUrl: \`https://\${vantageHost}/licensing/accept\`,
          currentTermsHash: CURRENT_TERMS_HASH
        }
      }, null, 2), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'x-axiom-edge': vantageHost }
      });
    }

    // 1. Phase 1 Zero-Compute Credential & DigitalOcean Script Lock (SUB-04-PERIMETER-CREDENTIAL)
    const isPaymentOrPowApi = url.pathname.startsWith('/api/payments/') || url.pathname.startsWith('/api/intel/pow/');
    if (LOCK_PATHS_RE.test(url.pathname) || (asn === 14061 && !isPaymentOrPowApi)) {
      dispatchEdgeTelemetryBeacon(ctx, originUrl, env, {
        vantagePoint: vantageHost,
        path: url.pathname,
        method: request.method,
        userAgent: ua,
        asn: asnTag,
        ja4,
        edgeDisposition: 'PHASE1_EDGE_403_LOCK'
      });
      return new Response(JSON.stringify({
        ok: false,
        status: 403,
        domain: vantageHost,
        substation: 'SUB-04-PERIMETER-CREDENTIAL',
        message: 'Credential or restricted perimeter path locked at Cloudflare edge (zero origin compute).'
      }), {
        status: 403,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'x-axiom-served': 'cloudflare-phase1-403',
          'x-substation': 'SUB-04-PERIMETER-CREDENTIAL'
        }
      });
    }

    // 2. Network & Bot-Auth Search Indexer Verification (NEVER trusts bare User-Agent!)
    const idxCheck = evaluateSearchIndexer(ua, asn, url.pathname, cfVerified);

    // 3. 6-Signal Counter-Spoofing & Mandatory x402 Dual-Protocol Edge Gate
    const contradictions = detectEdgeSpoofing(request, ua, asn, url.pathname, idxCheck);
    const isSpoofer = contradictions.length > 0;
    const isAutomated =
      !idxCheck.verified &&
      (isSpoofer ||
        AUTOMATED_UA_RE.test(ua) ||
        [138699, 394089, 8075, 16509, 32934, 7922].includes(asn));

    const hasClearanceHeader = Boolean(
      request.headers.get('x-m2m-payment-token') ||
      request.headers.get('payment-signature') ||
      request.headers.get('x-hashcash-proof') ||
      /^L402\\s+|^VectorToken\\s+/i.test(request.headers.get('authorization') || '')
    );

    const isProtectedTarget =
      PROTECTED_ASSET_RE.test(url.pathname) ||
      (url.pathname === '/' && isAutomated);

    const isBypassApi =
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/licensing/') ||
      url.pathname.startsWith('/stream') ||
      url.pathname.startsWith('/assets/');

    if (!isBypassApi && isProtectedTarget && isAutomated && !hasClearanceHeader) {
      const mult = isSpoofer ? 3 : 1;
      const isStem = /^\\/(stems|audio|content\\/stems)/i.test(url.pathname);
      const priceUsd = isSpoofer ? '0.045' : (isStem ? '0.015' : '0.005');
      const ethWei = isSpoofer ? '45000000000000' : '15000000000000';
      const solLamports = isSpoofer ? '150000' : '50000';
      const substation = isStem ? 'SUB-01-YBL-STEMS' : 'SUB-02-DRS-LATENT';

      const x402Obj = {
        x402Version: 2,
        resource: {
          url: \`https://\${vantageHost}\${url.pathname}\`,
          description: isSpoofer
            ? 'Punitive 3x anti-spoof clearance required (UA/TLS/ASN stack contradiction caught at Cloudflare edge)'
            : 'Mandatory x402 M2M cover charge required (0 free automated fetches)',
          mimeType: 'application/json'
        },
        accepts: [
          { scheme: 'exact', network: 'eip155:1', asset: 'NATIVE_ETH', amount: ethWei, payTo: ETH_PAY_TO, maxTimeoutSeconds: 180 },
          { scheme: 'exact', network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', asset: 'NATIVE_SOL', amount: solLamports, payTo: SOL_PAY_TO, maxTimeoutSeconds: 180 }
        ],
        extensions: {
          domain: vantageHost,
          tariffMultiplier: \`\${mult}x\`,
          spoofDetected: isSpoofer,
          contradictions,
          ja4,
          asn: asnTag,
          m2mVerifyUrl: \`https://\${vantageHost}/api/payments/m2m/verify\`,
          powChallengeUrl: isStem ? null : \`https://\${vantageHost}/api/intel/pow/challenge\`,
          powVerifyUrl: isStem ? null : \`https://\${vantageHost}/api/intel/pow/verify\`,
          termsUrl: \`https://\${vantageHost}/licensing/terms\`,
          isni: '0000 0005 2901 4366'
        }
      };

      const paymentRequiredB64 = btoa(JSON.stringify(x402Obj));

      dispatchEdgeTelemetryBeacon(ctx, originUrl, env, {
        vantagePoint: vantageHost,
        path: url.pathname,
        method: request.method,
        userAgent: ua,
        asn: asnTag,
        ja4,
        secChUa: request.headers.get('sec-ch-ua') || '',
        secChUaPlatform: request.headers.get('sec-ch-ua-platform') || '',
        secChUaMobile: request.headers.get('sec-ch-ua-mobile') || '',
        acceptLanguage: request.headers.get('accept-language') || '',
        edgeDisposition: isSpoofer ? 'PHASE2_EDGE_3X_SPOOF_402' : 'PHASE2_EDGE_1X_402'
      });

      const respHeaders = {
        'content-type': 'application/json; charset=utf-8',
        'PAYMENT-REQUIRED': paymentRequiredB64,
        'crawler-price': priceUsd,
        'crawler-currency': 'USD',
        'x-tariff-multiplier': \`\${mult}x\`,
        'x-ja4-consistency': 'REQUIRED',
        'x-substation': substation,
        'x-axiom-served': isSpoofer ? 'cloudflare-spoof-trap-3x-402' : 'cloudflare-toll-402',
        'x-pow-challenge-url': \`https://\${vantageHost}/api/intel/pow/challenge\`,
        'x-terms-url': \`https://\${vantageHost}/licensing/terms\`
      };
      if (isSpoofer) {
        respHeaders['x-spoof-surge'] = '3x-PUNITIVE';
        respHeaders['x-axiom-trap'] = 'SPOOF_CANARY_ENGAGED';
      }

      return new Response(JSON.stringify({
        ok: false,
        status: 402,
        domain: vantageHost,
        substation,
        isSpoofing: isSpoofer,
        spoofContradictions: contradictions,
        punitiveMultiplier: \`\${mult}x\`,
        message: isSpoofer
          ? \`Spoofing mask ripped at Cloudflare edge (\${contradictions[0]}). 3x punitive x402 tariff engaged (0.000045 ETH / 0.000150 SOL / $0.045 USD).\`
          : 'Mandatory cover charge active (0 free automated fetches): settle via x402 ETH/SOL payment or solve single-use 16-bit SHA-256 Hashcash PoW.',
        discover: {
          verifyPaymentUrl: \`https://\${vantageHost}/api/payments/m2m/verify\`,
          powChallengeUrl: isStem ? null : \`https://\${vantageHost}/api/intel/pow/challenge\`,
          powVerifyUrl: isStem ? null : \`https://\${vantageHost}/api/intel/pow/verify\`,
          termsUrl: \`https://\${vantageHost}/licensing/terms\`,
          acceptUrl: \`https://\${vantageHost}/licensing/accept\`
        }
      }), { status: 402, headers: respHeaders });
    }

    // 4. Reverse-Proxy Full Live Application, SSE Streams, PoW & Paid Clearances to Origin
    const targetUrl = new URL(url.pathname + url.search, originUrl);
    const fwdHeaders = new Headers(request.headers);
    fwdHeaders.set('X-Forwarded-Host', vantageHost);
    fwdHeaders.set('X-Vantage-Point', vantageHost);
    fwdHeaders.set('X-ASN', asnTag);
    fwdHeaders.set('X-JA4-Fingerprint', ja4);
    fwdHeaders.set('CF-Verified-Bot', cfVerified ? 'true' : 'false');
    if (env && env.CLOUDFLARE_EDGE_TOKEN) {
      fwdHeaders.set('X-CF-Edge-Token', String(env.CLOUDFLARE_EDGE_TOKEN));
    }
    const clientIp = request.headers.get('cf-connecting-ip');
    if (clientIp) {
      fwdHeaders.set('X-Real-IP', clientIp);
    }
    fwdHeaders.delete('host');

    try {
      const proxyReq = new Request(targetUrl.toString(), {
        method: request.method,
        headers: fwdHeaders,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
        redirect: 'manual'
      });

      const originRes = await fetch(proxyReq);
      const outHeaders = new Headers(originRes.headers);
      outHeaders.set('X-Axiom-Edge-Domain', vantageHost);
      if (url.pathname.startsWith('/stream')) {
        outHeaders.set('Cache-Control', 'no-cache, no-transform');
      }

      return new Response(originRes.body, {
        status: originRes.status,
        statusText: originRes.statusText,
        headers: outHeaders
      });
    } catch {
      return new Response(FALLBACK_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8', 'x-axiom-edge': 'fallback-active' }
      });
    }
  }
};
`;

  const wranglerToml = `# Cloudflare Wrangler Configuration for ${safeDomain}
# Deploy via CLI with: npx wrangler deploy
# Or paste worker.js directly into Cloudflare Dashboard -> Workers & Pages -> Create Worker

name = "${workerProjectName}"
main = "worker.js"
compatibility_date = "2026-01-01"
workers_dev = true

[vars]
PRIMARY_DOMAIN = ${domainJson}
ORIGIN_APP_URL = ${originJson}

# Automatically binds ${safeDomain} and www.${safeDomain} in your Cloudflare zone (creates proxied DNS records automatically)
routes = [
  { pattern = "${safeDomain}", custom_domain = true },
  { pattern = "www.${safeDomain}", custom_domain = true }
]
`;

  const routesJson = JSON.stringify(
    {
      version: 1,
      include: ['/*'],
      exclude: []
    },
    null,
    2
  );

  const headersFile = [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    `  X-Axiom-Perimeter: ${safeDomain}`,
    ''
  ].join('\n');

  const readmeMd = `# Deploy Axiom Counter-Spoofing & x402 Perimeter on \`${safeDomain}\`

Everything in this kit is pre-wired for **\`${safeDomain}\`** and your verified Trust Wallet Mainnet receivers:
- **Ethereum Mainnet**: \`${TRUST_WALLET_ETH_RECEIVER}\` (\`0.000015 ETH\` base / \`0.000045 ETH\` 3x spoofer surge)
- **Solana Mainnet**: \`${TRUST_WALLET_SOL_RECEIVER}\` (\`0.000050 SOL\` base / \`0.000150 SOL\` 3x spoofer surge)
- **Configured Full-Stack Origin**: \`${originUrl}\`

---

## Step 1: Publish the Full-Stack Origin in AI Studio
1. Click the **Publish** button in AI Studio to put your full-stack Node/Express + SQLite radar backend live on Cloud Run.
2. Copy your published public URL (for example \`https://your-published-service.run.app\`).

---

## Step 2: Drop Into Your Cloudflare Account (\`${safeDomain}\`)

Choose **Method A (Zero-CLI Drag & Drop)** OR **Method B (Paste Worker in Dashboard)**:

### Method A — Drag & Drop \`.zip\` in Cloudflare Pages (Fastest, Zero CLI)
1. Log into **Cloudflare Dashboard** &rarr; **Workers & Pages** &rarr; **Create** &rarr; **Pages** tab &rarr; **Upload assets**.
2. Name the project \`${domainSlug}-perimeter\`, drag and drop **\`${domainSlug}-cloudflare-pages-dropin.zip\`**, and click **Deploy site**.
3. Open the deployed project &rarr; **Custom domains** &rarr; **Set up a custom domain** &rarr; enter **\`${safeDomain}\`** (and optionally **\`www.${safeDomain}\`**). Cloudflare automatically adds the proxied DNS records and SSL certificate.
4. *(If your published AI Studio URL changed)* Go to **Settings** &rarr; **Variables and Secrets** &rarr; add \`ORIGIN_APP_URL\` = your published URL, then redeploy or save.

### Method B — Paste \`worker.js\` into Cloudflare Workers
1. Log into **Cloudflare Dashboard** &rarr; **Workers & Pages** &rarr; **Create** &rarr; **Create Worker**.
2. Name it \`${workerProjectName}\` &rarr; click **Deploy** &rarr; click **Edit code**.
3. Replace the default code with **\`worker.js\`** from this kit and click **Deploy**.
4. Go to **Settings** &rarr; **Domains & Routes** &rarr; **Add** &rarr; **Custom Domain** &rarr; enter **\`${safeDomain}\`** and **\`www.${safeDomain}\`**.
5. Under **Settings** &rarr; **Variables and Secrets**, set \`ORIGIN_APP_URL\` to your published AI Studio URL anytime.

*(Optional CLI method: run \`npx wrangler deploy\` inside the extracted CLI folder containing \`worker.js\` and \`wrangler.toml\`.)*

---

## Step 3: Paste Phase 1 Zero-CPU WAF Custom Rule (Blocks AS14061 & Fake Googlebot Before Worker Wakes Up)
1. In Cloudflare Dashboard, click your domain **\`${safeDomain}\`** &rarr; **Security** &rarr; **WAF** &rarr; **Custom rules** &rarr; **Create rule**.
2. Name: \`SUB-04-Credential-And-Spoofed-Indexer-Lock\`
3. Click **Edit expression** and paste the contents of **\`waf-custom-rule.txt\`**:

\`\`\`
${wafExpression}
\`\`\`

4. Choose Action: **Block** &rarr; **Deploy**.

---

## Step 4: Verify Live on \`${safeDomain}\`
- **Edge Health Check**: Open \`https://${safeDomain}/cdn-cgi/drs-edge-health\`
- **Machine Discovery**: Open \`https://${safeDomain}/.well-known/bothunt\`
- **Test Fake Googlebot 3x Punitive Surge (HTTP 402)**:
  \`\`\`bash
  curl -i -A "Mozilla/5.0 (compatible; Googlebot/2.1)" https://${safeDomain}/catalog/pricing-models
  \`\`\`
  Expect \`HTTP/2 402\`, \`x-spoof-surge: 3x-PUNITIVE\`, \`crawler-price: 0.045\`, and \`PAYMENT-REQUIRED\` pointing to your Trust Wallet ETH & SOL addresses!
`;

  return {
    domain: safeDomain,
    workerProjectName,
    originUrl,
    generatedAt,
    receivers: {
      eth: TRUST_WALLET_ETH_RECEIVER,
      sol: TRUST_WALLET_SOL_RECEIVER
    },
    files: {
      'worker.js': workerJs,
      'wrangler.toml': wranglerToml,
      'waf-custom-rule.txt': wafExpression,
      '_routes.json': routesJson,
      '_headers': headersFile,
      'robots.txt': robotsTxt,
      'index.html': fallbackHtml,
      'README-CLOUDFLARE-DEPLOY.md': readmeMd
    }
  };
}

// ============================================================================
// EXPRESS ROUTER FOR DOWNLOADABLE CLOUDFLARE BUNDLES & LIVE EDGE BEACON
// ============================================================================
export const cloudflareDropInRouter: Router = express.Router();

const ALLOWED_DOWNLOAD_FILES: Record<
  string,
  { key: keyof CloudflareDeploymentKit['files']; contentType: string; downloadName: (slug: string) => string }
> = {
  'worker.js': {
    key: 'worker.js',
    contentType: 'application/javascript; charset=utf-8',
    downloadName: () => 'worker.js'
  },
  '_worker.js': {
    key: 'worker.js',
    contentType: 'application/javascript; charset=utf-8',
    downloadName: () => '_worker.js'
  },
  'wrangler.toml': {
    key: 'wrangler.toml',
    contentType: 'application/toml; charset=utf-8',
    downloadName: () => 'wrangler.toml'
  },
  'waf-custom-rule.txt': {
    key: 'waf-custom-rule.txt',
    contentType: 'text/plain; charset=utf-8',
    downloadName: (slug) => `waf-custom-rule-${slug}.txt`
  },
  '_routes.json': {
    key: '_routes.json',
    contentType: 'application/json; charset=utf-8',
    downloadName: () => '_routes.json'
  },
  '_headers': {
    key: '_headers',
    contentType: 'text/plain; charset=utf-8',
    downloadName: () => '_headers'
  },
  'robots.txt': {
    key: 'robots.txt',
    contentType: 'text/plain; charset=utf-8',
    downloadName: () => 'robots.txt'
  },
  'README-CLOUDFLARE-DEPLOY.md': {
    key: 'README-CLOUDFLARE-DEPLOY.md',
    contentType: 'text/markdown; charset=utf-8',
    downloadName: (slug) => `README-${slug.toUpperCase()}-DEPLOY.md`
  }
};

// 1. JSON Manifest & Live File Preview for the UI Download Center
cloudflareDropInRouter.get('/api/intel/cloudflare-kit/manifest', (req: Request, res: Response) => {
  const domain = sanitizeTargetDomain(req.query.domain);
  const originUrl = resolveSafeOriginUrl(req.query.origin, req, domain);
  const kit = buildCloudflareDropInKit(domain, originUrl);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.json({
    ok: true,
    ...kit
  });
});

// 2. 1-Click Drag-and-Drop Cloudflare Pages ZIP Bundle (root contains _worker.js, _routes.json, _headers, robots.txt, index.html, README)
cloudflareDropInRouter.get('/api/intel/cloudflare-kit/pages-dropin.zip', (req: Request, res: Response) => {
  const domain = sanitizeTargetDomain(req.query.domain);
  const originUrl = resolveSafeOriginUrl(req.query.origin, req, domain);
  const slug = domain.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  const kit = buildCloudflareDropInKit(domain, originUrl);

  const zipBuf = createZipArchive([
    { name: '_worker.js', content: kit.files['worker.js'] },
    { name: '_routes.json', content: kit.files['_routes.json'] },
    { name: '_headers', content: kit.files['_headers'] },
    { name: 'robots.txt', content: kit.files['robots.txt'] },
    { name: 'index.html', content: kit.files['index.html'] },
    { name: 'waf-custom-rule.txt', content: kit.files['waf-custom-rule.txt'] },
    { name: 'README-CLOUDFLARE-DEPLOY.md', content: kit.files['README-CLOUDFLARE-DEPLOY.md'] }
  ]);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${slug}-cloudflare-pages-dropin.zip"`);
  res.setHeader('Content-Length', String(zipBuf.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(zipBuf);
});

// 3. 1-Click Standalone Cloudflare Worker + Wrangler Complete ZIP Bundle
cloudflareDropInRouter.get('/api/intel/cloudflare-kit/worker-bundle.zip', (req: Request, res: Response) => {
  const domain = sanitizeTargetDomain(req.query.domain);
  const originUrl = resolveSafeOriginUrl(req.query.origin, req, domain);
  const slug = domain.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  const kit = buildCloudflareDropInKit(domain, originUrl);

  const workerPkgJson = JSON.stringify(
    {
      name: kit.workerProjectName,
      version: '1.0.0',
      private: true,
      scripts: {
        deploy: 'wrangler deploy',
        tail: 'wrangler tail'
      },
      devDependencies: {
        wrangler: '^3.99.0'
      }
    },
    null,
    2
  );

  const zipBuf = createZipArchive([
    { name: 'worker.js', content: kit.files['worker.js'] },
    { name: 'wrangler.toml', content: kit.files['wrangler.toml'] },
    { name: 'package.json', content: workerPkgJson },
    { name: 'waf-custom-rule.txt', content: kit.files['waf-custom-rule.txt'] },
    { name: 'robots.txt', content: kit.files['robots.txt'] },
    { name: 'README-CLOUDFLARE-DEPLOY.md', content: kit.files['README-CLOUDFLARE-DEPLOY.md'] }
  ]);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${slug}-cloudflare-worker-kit.zip"`);
  res.setHeader('Content-Length', String(zipBuf.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(zipBuf);
});

// 4. Individual 1-Click File Download (Allowlist-validated, zero filesystem traversal)
cloudflareDropInRouter.get('/api/intel/cloudflare-kit/file/:filename', (req: Request, res: Response) => {
  const requested = String(req.params.filename || '').trim();
  const spec = Object.prototype.hasOwnProperty.call(ALLOWED_DOWNLOAD_FILES, requested)
    ? ALLOWED_DOWNLOAD_FILES[requested]
    : undefined;
  if (!spec) {
    res.status(404).json({ ok: false, error: 'FILE_NOT_IN_ALLOWLIST' });
    return;
  }

  const domain = sanitizeTargetDomain(req.query.domain);
  const originUrl = resolveSafeOriginUrl(req.query.origin, req, domain);
  const slug = domain.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  const kit = buildCloudflareDropInKit(domain, originUrl);
  const body = kit.files[spec.key];
  const outName = spec.downloadName(slug);

  res.setHeader('Content-Type', spec.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(body);
});

// Simple per-IP sliding window guard for unauthenticated edge beacons when CLOUDFLARE_EDGE_TOKEN is unset
const beaconRateByIp = new Map<string, { windowStart: number; count: number }>();

// 5. Async Edge Telemetry Beacon Receiver (records Cloudflare edge 403/402 intercepts into live radar & counter-spoof docket)
cloudflareDropInRouter.post('/api/intel/edge-beacon', (req: Request, res: Response) => {
  const configuredToken = (process.env.CLOUDFLARE_EDGE_TOKEN || '').trim();
  if (configuredToken) {
    const provided = String(req.headers['x-cf-edge-token'] || '').trim();
    if (!provided || provided !== configuredToken) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED_EDGE_BEACON' });
      return;
    }
  } else {
    const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
      .split(',')[0]
      .trim();
    const now = Date.now();
    const bucket = beaconRateByIp.get(ip);
    if (!bucket || now - bucket.windowStart > 60_000) {
      beaconRateByIp.set(ip, { windowStart: now, count: 1 });
      if (beaconRateByIp.size > 1000) {
        const firstKey = beaconRateByIp.keys().next().value;
        if (firstKey) beaconRateByIp.delete(firstKey);
      }
    } else {
      bucket.count += 1;
      if (bucket.count > 120) {
        res.status(429).json({ ok: false, error: 'EDGE_BEACON_RATE_LIMITED' });
        return;
      }
    }
  }

  const vantagePoint = sanitizeTargetDomain(req.body?.vantagePoint);
  const reqPath = String(req.body?.path || '/').slice(0, 200);
  const method = String(req.body?.method || 'GET').slice(0, 12);
  const userAgent = String(req.body?.userAgent || 'CloudflareEdgeIntercept/1.0').slice(0, 320);
  const asn = String(req.body?.asn || 'AS0').slice(0, 32);
  const ja4 = String(req.body?.ja4 || 't_edge_tls').slice(0, 64);

  const decision = observeBotRequest({
    userAgent,
    path: reqPath,
    method,
    vantagePoint,
    asn,
    ja4,
    secChUa: String(req.body?.secChUa || '').slice(0, 128),
    secChUaPlatform: String(req.body?.secChUaPlatform || '').slice(0, 64),
    secChUaMobile: String(req.body?.secChUaMobile || '').slice(0, 16),
    acceptLanguage: String(req.body?.acceptLanguage || '').slice(0, 64),
    acceptEncoding: 'gzip, br',
    httpProtocol: 'http/2',
    cfVerifiedBot: false
  });

  try {
    appendPartnerflowEvent({
      type: 'CLOUDFLARE_EDGE_BEACON',
      domain: vantagePoint,
      payload: {
        path: reqPath,
        method,
        asn,
        ja4,
        tlsNetworkKey: decision.tlsNetworkKey,
        actorKey: decision.actorKey,
        isSpoofing: decision.isSpoofing,
        punitiveMultiplier: decision.punitiveMultiplier,
        edgeDisposition: String(req.body?.edgeDisposition || 'EDGE_OBSERVED').slice(0, 64)
      }
    });
  } catch {}

  res.json({
    ok: true,
    recordedDomain: vantagePoint,
    tlsNetworkKey: decision.tlsNetworkKey,
    actorKey: decision.actorKey,
    isSpoofing: decision.isSpoofing,
    punitiveMultiplier: decision.punitiveMultiplier
  });
});
