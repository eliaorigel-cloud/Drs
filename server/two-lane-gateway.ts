import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { EventEmitter } from 'events';
import {
  getPersistedM2mHmacSecret,
  timingSafeHexEqual,
  verifyVectorTokenSignature
} from './m2m-hmac.js';
import {
  isGoogleLegitimate,
  isInternalSelfTraffic,
  classifyFourTierIngress,
  extractClientSocketIp,
  isBlacklistedIdentifier,
  dispatchEdgeBounty,
  automatedBountyHunter,
  BLACKLISTED_IDENTIFIERS,
  CLOUDFLARE_WAF_EXPRESSION
} from './edge-bouncer';
import {
  byteDanceOriginSync,
  dispatchCanonicalOriginBeacon,
  getBeaconSyncStats
} from './origin-sync';
import {
  getDynamicTariff,
  getSessionStepDownToll,
  buildNativeX402Challenge,
  signalDynamicTariff,
  emit402Toll
} from './tariff-signaling.js';
import { verifySignedM2mPaymentToken } from './m2m-multihop-toll-router';
import {
  buildM2M402Challenge,
  evaluateM2MPaymentHeader
} from './m2mPaymentGate';
import {
  BILLING_PROFILE,
  CANONICAL_ISNI,
  recordPendingSettlementAccrual
} from './seyna-selective-vectorizer.js';
import {
  canonicalTelemetryRegistry,
  classifyThreatCategory,
  CANONICAL_STRUCTURAL_LYRIC_TOKENS,
  STRUCTURAL_LYRIC_TOKEN_COVERAGE
} from '../src/services/NodeTelemetryRegistry';

const router = express.Router();
export const liveTelemetryBus = new EventEmitter();

const ROOT_DIR = process.cwd();
const LEDGER_PATH = path.join(ROOT_DIR, 'forensic_intercept_ledger.jsonl');

const ENTERPRISE_AI_ASNS = /138699|394089|16509|8075|32934|14061|bytedance|openai|meta|anthropic|amazon/i;
const ENTERPRISE_BOT_UAS = /gptbot|oai-searchbot|chatgpt-user|bytespider|claudebot|claude-web|ccbot|anthropic|perplexitybot|cohere|diffbot/i;

const GATEWAY_RUNTIME_STATE_PATH = path.join(ROOT_DIR, 'data', 'gateway_runtime_state.json');

export const sessionDepletionMap = new Map<string, number>();
export const botTokenRegistry = new Map<string, { balance: number; ratePerCall: number }>();
export const catalogVault = new Map<string, {
  isrc: string;
  title: string;
  baseTollUsd: number;
  tollFloorUsd: number;
  stepDownSequence: number[];
}>();
export const sessionAttemptMap = new Map<string, number>();
export const sessionTollMap = new Map<string, number>();

const twoLaneStats = {
  lane1Total: 0,
  lane1Settled: 0,
  lane1PendingAccrual: 0,
  lane2OriginBeacon: 0
};

function hydrateGatewayRuntimeState() {
  try {
    if (fs.existsSync(GATEWAY_RUNTIME_STATE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(GATEWAY_RUNTIME_STATE_PATH, 'utf8'));
      if (parsed?.twoLaneStats) {
        twoLaneStats.lane1Total = Number(parsed.twoLaneStats.lane1Total || 0);
        twoLaneStats.lane1Settled = Number(parsed.twoLaneStats.lane1Settled || 0);
        twoLaneStats.lane1PendingAccrual = Number(parsed.twoLaneStats.lane1PendingAccrual || 0);
        twoLaneStats.lane2OriginBeacon = Number(parsed.twoLaneStats.lane2OriginBeacon || 0);
      }
      if (parsed?.sessionAttempts && typeof parsed.sessionAttempts === 'object') {
        for (const [k, v] of Object.entries(parsed.sessionAttempts)) {
          sessionAttemptMap.set(k, Number(v || 0));
        }
      }
      if (parsed?.sessionTolls && typeof parsed.sessionTolls === 'object') {
        for (const [k, v] of Object.entries(parsed.sessionTolls)) {
          sessionTollMap.set(k, Number(v || 0));
        }
      }
      if (parsed?.sessionDepletion && typeof parsed.sessionDepletion === 'object') {
        for (const [k, v] of Object.entries(parsed.sessionDepletion)) {
          sessionDepletionMap.set(k, Number(v || 0));
        }
      }
      return;
    }

    if (fs.existsSync(LEDGER_PATH)) {
      const lines = fs.readFileSync(LEDGER_PATH, 'utf8').trim().split('\n').filter(Boolean);
      for (const line of lines) {
        try {
          const rec = JSON.parse(line);
          if (rec?.type === 'M2M_PENDING_ACCRUAL') {
            twoLaneStats.lane1Total += 1;
            twoLaneStats.lane1PendingAccrual += 1;
          } else if (rec?.mode === 'LANE1_M2M_TOLL_SETTLED' || rec?.type === 'M2M_TOLL_SETTLED') {
            twoLaneStats.lane1Total += 1;
            twoLaneStats.lane1Settled += 1;
          } else if (rec?.bucket === 'BEACON_DISPATCHED' || rec?.type === 'BEACON_CARRIER_DISPATCHED') {
            twoLaneStats.lane2OriginBeacon += 1;
          }
        } catch {}
      }
    }
  } catch (err) {
    console.error('[TwoLaneGateway] Runtime state hydrate error:', err);
  }
}

function persistGatewayRuntimeState() {
  try {
    const dir = path.dirname(GATEWAY_RUNTIME_STATE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = {
      updatedAt: new Date().toISOString(),
      twoLaneStats: { ...twoLaneStats },
      sessionAttempts: Object.fromEntries(Array.from(sessionAttemptMap.entries()).slice(-300)),
      sessionTolls: Object.fromEntries(Array.from(sessionTollMap.entries()).slice(-300)),
      sessionDepletion: Object.fromEntries(Array.from(sessionDepletionMap.entries()).slice(-300))
    };
    const tmp = `${GATEWAY_RUNTIME_STATE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, GATEWAY_RUNTIME_STATE_PATH);
  } catch {}
}

hydrateGatewayRuntimeState();

export function getTwoLaneRoutingStats() {
  return { ...twoLaneStats };
}

function seedMasterCatalog() {
  const seeds = [
    { isrc: 'CBEYJ2589683', title: 'I Wish' },
    { isrc: 'CBF8B2555668', title: 'Indigenous' },
    { isrc: 'CACWV2622722', title: 'Mariachi Sovereign' }
  ];

  for (const s of seeds) {
    catalogVault.set(s.isrc, {
      isrc: s.isrc,
      title: s.title,
      baseTollUsd: 25000.00,
      tollFloorUsd: 25.00,
      stepDownSequence: [25000.00, 2500.00, 250.00, 25.00]
    });
  }
}
seedMasterCatalog();

botTokenRegistry.set('bot_key_bytedance_alpha', { balance: 500, ratePerCall: 5 });
botTokenRegistry.set('bot_key_enterprise_tier1', { balance: 1000, ratePerCall: 5 });

function readJsonSafe(filePath: string): any {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {}
  return null;
}

function extractIngressIdentity(req: Request, tierInfo: any = null) {
  const { effectiveIp } = extractClientSocketIp(req);
  const asn = (
    tierInfo?.matchedAsn ||
    req.headers['x-asn-name'] ||
    req.headers['x-asn'] ||
    'Datacenter / Unknown ASN'
  ).toString();
  const ja4 = (req.headers['x-ja4-fingerprint'] || req.headers['cf-ja4'] || 't13d1516h2_8da67007ff03').toString();
  const ua = (req.headers['user-agent'] || 'Headless Agent').toString();
  const isEnterprise =
    tierInfo?.tier === 2 ||
    ENTERPRISE_AI_ASNS.test(asn) ||
    ENTERPRISE_BOT_UAS.test(ua);

  return { ip: effectiveIp, asn, ja4, ua, isEnterprise };
}

function verifyHmacSignedProofToken(tokenKey: string, expectedPrefix: string) {
  const body = tokenKey.slice(expectedPrefix.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const refPart = body.slice(0, dotIdx);
  const sigHex = body.slice(dotIdx + 1);
  if (!refPart || sigHex.length < 16) return false;

  const secret = getPersistedM2mHmacSecret();
  const fullExpected = crypto
    .createHmac('sha256', secret)
    .update(`${expectedPrefix}${refPart}`)
    .digest('hex');

  if (timingSafeHexEqual(sigHex, fullExpected) || timingSafeHexEqual(sigHex, fullExpected.slice(0, sigHex.length))) {
    return { refPart, fullExpected };
  }
  return false;
}

function verifyL402CryptographicToken(tokenKey: string) {
  const cred = tokenKey.replace(/^L402\s+/i, '').trim();
  const colonIdx = cred.indexOf(':');
  if (colonIdx <= 0) return { valid: false, reason: 'MALFORMED_L402_TOKEN' };
  const macaroon = cred.slice(0, colonIdx).trim();
  const preimageHex = cred.slice(colonIdx + 1).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(preimageHex)) {
    return { valid: false, reason: 'INVALID_L402_PREIMAGE_FORMAT' };
  }

  const macParts = macaroon.split('.');
  if (macParts.length !== 2) {
    return { valid: false, reason: 'INVALID_L402_MACAROON_FORMAT' };
  }

  const [encoded, sig] = macParts;
  const secret = getPersistedM2mHmacSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'INVALID_MACAROON_SIGNATURE' };
  }

  let payload: any;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'MALFORMED_MACAROON_PAYLOAD' };
  }

  if (!payload?.paymentHash || !/^[0-9a-f]{64}$/i.test(payload.paymentHash)) {
    return { valid: false, reason: 'MISSING_PAYMENT_HASH_IN_MACAROON' };
  }

  const computedHash = crypto.createHash('sha256').update(Buffer.from(preimageHex, 'hex')).digest('hex');
  if (!timingSafeHexEqual(computedHash, payload.paymentHash)) {
    return { valid: false, reason: 'L402_PREIMAGE_HASH_MISMATCH' };
  }

  return {
    valid: true,
    paymentHash: payload.paymentHash,
    amountSats: Number(payload.amountSats || 0)
  };
}

export function processBotToken(req: Request) {
  const authHeader =
    req.headers['x-m2m-payment-token'] ||
    req.headers['payment-signature'] ||
    req.headers['authorization'] ||
    req.headers['x-payment-token'] ||
    req.headers['x-payment'];
  if (!authHeader) return { paid: false, reason: 'NO_TOKEN_PROVIDED' };

  const rawHeader = String(authHeader).trim();
  const tokenKey = rawHeader.replace(/^Bearer\s+/i, '').trim();

  // 1. Live signed on-chain ETH/SOL settlement token from POST /api/payments/m2m/verify (or x402 PAYMENT-SIGNATURE)
  const signedCheck = verifySignedM2mPaymentToken(rawHeader);
  if (signedCheck.valid) {
    return {
      paid: true,
      method: signedCheck.chain === 'solana' ? 'VERIFIED_SOL_MAINNET_X402' : 'VERIFIED_ETH_MAINNET_X402',
      tokenKey,
      txHash: signedCheck.txRef,
      remainingTokens: 'ONCHAIN_MAINNET_CLEARED'
    };
  }

  // 2. Cryptographic L402 preimage credential
  if (/^L402\s+/i.test(rawHeader)) {
    const l402Check = verifyL402CryptographicToken(rawHeader);
    if (l402Check.valid) {
      return {
        paid: true,
        method: 'L402_CRYPTOGRAPHIC_PREIMAGE_VERIFIED',
        tokenKey: l402Check.paymentHash,
        paymentHash: l402Check.paymentHash,
        amountSats: l402Check.amountSats,
        remainingTokens: 'L402_PREIMAGE_CLEARED'
      };
    }
    return { paid: false, reason: l402Check.reason || 'UNVERIFIED_L402_CREDENTIAL' };
  }

  // 3. HMAC-signed settlement token
  if (tokenKey.startsWith('m2m_settle_') && verifyHmacSignedProofToken(tokenKey, 'm2m_settle_')) {
    return {
      paid: true,
      method: 'VERIFIED_HMAC_M2M_TOLL',
      tokenKey,
      remainingTokens: 'ENTERPRISE_M2M_CLEARED'
    };
  }

  // 4. Pre-funded commercial API key
  if (botTokenRegistry.has(tokenKey)) {
    const account = botTokenRegistry.get(tokenKey)!;
    if (account.balance >= account.ratePerCall) {
      account.balance -= account.ratePerCall;
      return {
        paid: true,
        method: 'PRE_FUNDED_API_KEY',
        tokenKey,
        deductedTokens: account.ratePerCall,
        remainingTokens: account.balance
      };
    }
    return { paid: false, reason: 'BALANCE_EXHAUSTED', remainingTokens: account.balance };
  }

  return { paid: false, reason: 'INVALID_OR_UNVERIFIED_CREDENTIAL' };
}

export function getLevelGate(reqPath: string) {
  const levelMatch = (reqPath || '').match(/level-(\d+)/i);
  const levelNum = levelMatch ? parseInt(levelMatch[1], 10) : 1;
  const nextHash = crypto.randomBytes(4).toString('hex');
  const tariff = getDynamicTariff(reqPath);

  return {
    levelNumber: levelNum,
    levelName: `Axiom_Sector_0${levelNum}`,
    costUsd: tariff.amountUsd,
    tariffTier: tariff.tier,
    assetType: tariff.assetType,
    encoding: tariff.encoding,
    nextRoute: `/game/level-${levelNum + 1}?session=${nextHash}`,
    checkoutSessionId: `sess_${nextHash}`,
    unlockPayload: {
      sector_id: `SEC-${levelNum}-${nextHash}`,
      mechanics_cleared: true,
      next_tier: `Level ${levelNum + 1}`,
      toll: `$${tariff.amountUsd.toFixed(2)} USD`
    }
  };
}

// CENTRAL INGRESS ROUTER: /api/arena/consume/:isrc (Four-Tier + Strict Two-Lane)
router.all('/api/arena/consume/:isrc', async (req: Request, res: Response, next: NextFunction) => {
  const { isrc } = req.params;
  const asset = catalogVault.get(isrc);

  const tierInfo = await classifyFourTierIngress(req);

  if (tierInfo.tier === 0 || tierInfo.bypassAll) {
    return res.status(200).json({
      status: 200,
      access: 'TIER_0_INTERNAL_SELF_TRAFFIC_BYPASS',
      reason: tierInfo.reason,
      isrc,
      asset: asset ? asset.title : 'Master Catalog Asset',
      provenance: 'ISNI:0000000529014366'
    });
  }

  if (tierInfo.tier === 1 && tierInfo.allow0ms) {
    return res.status(200).json({
      status: 200,
      access: 'GOOGLE_ALLOWLIST_0MS_BYPASS',
      hostname: tierInfo.hostname,
      isrc,
      asset: asset ? asset.title : 'Master Catalog Asset',
      provenance: 'ISNI:0000000529014366'
    });
  }

  if (!asset) {
    return res.status(404).json({ error: 'Asset not found in security vault' });
  }

  const ident = extractIngressIdentity(req, tierInfo);
  const blacklistCheck = isBlacklistedIdentifier(req);
  if (blacklistCheck.blocked) {
    void dispatchEdgeBounty(
      ident.ip,
      `WAF Rule Match: ${blacklistCheck.wafExpression || blacklistCheck.matchedIdentifier}`
    );
    canonicalTelemetryRegistry.meterCategorySt('DISRUPTION_IDENTITY_CUT', 100, 1);
    return res.status(403).json({
      status: 403,
      error: 'Forbidden: Identifier Blacklisted at Perimeter Edge',
      matchedIdentifier: blacklistCheck.matchedIdentifier,
      matchedField: blacklistCheck.matchedField,
      wafExpression: blacklistCheck.wafExpression,
      bountyDispatched: true
    });
  }

  const rawPaymentTx = typeof req.headers['x-payment-tx'] === 'string' ? req.headers['x-payment-tx'].trim() : '';
  let tokenCheck = processBotToken(req);
  if (rawPaymentTx) {
    const txOutcome = await evaluateM2MPaymentHeader(rawPaymentTx, {
      resourcePath: req.originalUrl || req.path,
      domain: String(req.headers['host'] || 'ybl250.online')
    });
    if (txOutcome.status === 'VERIFIED') {
      res.setHeader('X-Payment-Verified-Tx', txOutcome.record.txHash);
      res.setHeader('X-Payment-Verified-Chain', txOutcome.record.chain);
      tokenCheck = {
        paid: true,
        method: `M2M_X_PAYMENT_TX_${txOutcome.record.chain.toUpperCase()}`,
        tokenKey: txOutcome.record.txHash,
        txHash: txOutcome.record.txHash,
        remainingTokens: 'SINGLE_USE_REDEEMED'
      };
    } else {
      return res.status(txOutcome.httpCode).json(txOutcome.payload);
    }
  }

  const uaLower = ident.ua.toLowerCase();
  if (!tokenCheck.paid && (/bytespider/i.test(uaLower) || /394089|bytedance/i.test(ident.asn))) {
    return byteDanceOriginSync(req, res, next, ident, liveTelemetryBus);
  }

  automatedBountyHunter(ident.ip, req.path);

  const sessionKey = `${ident.ip}::${isrc}`;
  const attempts = (sessionAttemptMap.get(sessionKey) || 0) + 1;
  sessionAttemptMap.set(sessionKey, attempts);

  const stepInfo = getSessionStepDownToll(attempts, asset.stepDownSequence);
  const sessionTollUsd = sessionTollMap.get(sessionKey) ?? stepInfo.amountUsd;

  const isLane1 =
    ident.isEnterprise ||
    tierInfo.tier === 2 ||
    tokenCheck.paid ||
    Boolean(
      req.headers['x-m2m-payment-token'] ||
        req.headers['x-payment-token'] ||
        req.headers['x-payment'] ||
        req.headers['authorization']
    );

  if (isLane1) {
    twoLaneStats.lane1Total += 1;
    if (tokenCheck.paid) {
      twoLaneStats.lane1Settled += 1;
      persistGatewayRuntimeState();
      const settledPayload = {
        type: 'M2M_TOLL_SETTLED',
        bucket: 'VERIFIED_SETTLED',
        lane: 'ENTERPRISE_COMPLIANCE_1',
        isrc,
        amountUsd: sessionTollUsd,
        asn: ident.asn,
        ja4: ident.ja4,
        ip: ident.ip,
        paymentMethod: tokenCheck.method
      };
      liveTelemetryBus.emit('intercept', settledPayload);
      liveTelemetryBus.emit('telemetry', settledPayload);

      return res.status(200).json({
        status: 200,
        clearance: 'AUTHORIZED_INGRESS_DELIVERED',
        paymentMethod: tokenCheck.method,
        isrc: asset.isrc,
        asset: asset.title,
        settledAmountUsd: sessionTollUsd,
        provenanceCert: {
          issuer: 'urn:axiom:authority:zero-trust',
          isni: CANONICAL_ISNI,
          billing_profile: BILLING_PROFILE,
          cisspAuthority: 'CISSP #92912',
          legalStandard: 'SHA-256 / C2PA Integrity Standard',
          terms: 'Bilateral compliance training license granted.'
        },
        vectorPayload: {
          dimension: 128,
          vectors: Array.from({ length: 64 }, (_, idx) => Number(Math.sin(idx + 1).toFixed(6))),
          hnswIndexed: true
        }
      });
    }

    sessionTollMap.set(sessionKey, stepInfo.amountUsd);
    const settlementChallenge =
      signalDynamicTariff(res, req.originalUrl || req.path, stepInfo.amountUsd) ||
      buildNativeX402Challenge(stepInfo.amountUsd, req.originalUrl || req.path);

    res.setHeader('X-Discovery-Tier', `STEP_${stepInfo.stepIndex}_OF_${stepInfo.maxSteps}`);
    if (tierInfo.classificationFlag) {
      res.setHeader('X-Classification-Flag', tierInfo.classificationFlag);
    }

    twoLaneStats.lane1PendingAccrual += 1;
    persistGatewayRuntimeState();
    const accrual = recordPendingSettlementAccrual({
      ip: ident.ip,
      asn: ident.asn,
      ja4: ident.ja4,
      ua: ident.ua,
      reqPath: req.originalUrl || req.path,
      isrc: asset.isrc,
      demandedTollUsd: stepInfo.amountUsd,
      tierLabel: tierInfo.tierLabel,
      classificationFlag: tierInfo.classificationFlag || null,
      stepIndex: stepInfo.stepIndex
    });

    const threatCat = classifyThreatCategory({
      path: req.originalUrl || req.path,
      ua: ident.ua,
      asn: ident.asn,
      classificationFlag: tierInfo.classificationFlag || null,
      category: accrual.threat_category
    });
    canonicalTelemetryRegistry.meterCategorySt(threatCat, Number(accrual.st_accrued || 45), 1);

    const challengeEvent = {
      type: 'PRICE_DISCOVERY_CHALLENGE',
      bucket: 'SECURITY_INTEL_ST',
      threat_category: threatCat,
      lane: 'ENTERPRISE_COMPLIANCE_1',
      isrc,
      demandedUsd: stepInfo.amountUsd,
      st_accrued: accrual.st_accrued,
      asn: ident.asn,
      ja4: ident.ja4,
      ip: ident.ip,
      tier: stepInfo.stepIndex,
      accrual_status: accrual.accrual_status,
      liability_status: accrual.liability_status,
      classification_flag: tierInfo.classificationFlag || null
    };
    liveTelemetryBus.emit('intercept', challengeEvent);
    liveTelemetryBus.emit('telemetry', challengeEvent);

    const m2m402 = buildM2M402Challenge({ resourcePath: req.originalUrl || req.path });
    // Emit HTTP 402 immediately (<5ms) so automated M2M HTTP-402 clients settle on-chain and retry with X-Payment-Tx
    return res.status(402).json({
      status: 402,
      ...m2m402.body,
      bucket: 'SECURITY_INTEL_ST',
      threat_category: threatCat,
      lane: 'X402_DIRECT_SETTLEMENT_GATE',
      topology: 'AUTONOMOUS_M2M_HTTP_402_STATIC_TREASURY',
      accrual_status: accrual.accrual_status,
      classification_flag: tierInfo.classificationFlag || null,
      isni: CANONICAL_ISNI,
      isrc: asset.isrc,
      demandedTollUsd: `$${stepInfo.amountUsd.toFixed(3)} USD`,
      settlement: settlementChallenge.payload,
      discoveryState: {
        currentStep: stepInfo.stepIndex,
        maxStep: stepInfo.maxSteps,
        floorUsd: `$${stepInfo.floorUsd.toFixed(3)} USD`,
        sessionScoped: true
      },
      tokenVerificationReason: tokenCheck.reason
    });
  }

  // LANE 2: WALLETLESS SCRAPERS -> ZERO-HOLD ORIGIN BEACON RECEIPT (0ms hold to preserve server sockets)
  twoLaneStats.lane2OriginBeacon += 1;
  persistGatewayRuntimeState();
  return dispatchCanonicalOriginBeacon(req, res, {
    ident,
    isrc: asset.isrc,
    assetTitle: asset.title,
    tierInfo,
    holdMs: 0,
    liveTelemetryBus
  });
});

router.get('/terms/tariff.json', (_req: Request, res: Response) => {
  res.json({
    protocol: 'x402 v2 / Cloudflare Pay Per Crawl Micro-Tariff Schedule (with 3x Anti-Spoof Surge)',
    delegation_profile: BILLING_PROFILE,
    isni: CANONICAL_ISNI,
    origin_organization: 'YourBestLife LLC',
    origin_domains: ['ybl250.online', 'digitalrealmsciences.online'],
    structural_lyric_tokens: [...CANONICAL_STRUCTURAL_LYRIC_TOKENS],
    structural_lyric_token_coverage: STRUCTURAL_LYRIC_TOKEN_COVERAGE,
    lanes: {
      lane_1_enterprise_ai: {
        step_down_ladder_usd: [0.045, 0.015, 0.005],
        default_gate_toll_usd: 0.015,
        punitive_spoof_3x_usd: 0.045,
        target_asns: ['AS138699', 'AS16509', 'AS8075', 'AS32934', 'AS14061', 'AS7922']
      },
      lane_2_pow_or_beacon: {
        bucket: 'BEACON_DISPATCHED',
        hold_seconds: 0,
        hashcash_pow_bits: 16,
        acoustic_beacon: '18.4 kHz FSK',
        origin_domains: ['ybl250.online', 'digitalrealmsciences.online'],
        structural_lyric_token_coverage: STRUCTURAL_LYRIC_TOKEN_COVERAGE
      }
    }
  });
});

router.get(['/api/arena/telemetry-hud', '/api/telemetry/stream'], (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  const onIntercept = (data: any) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  liveTelemetryBus.on('intercept', onIntercept);

  req.on('close', () => {
    liveTelemetryBus.removeListener('intercept', onIntercept);
  });
});

router.get('/api/telemetry/token-registry', (_req: Request, res: Response) => {
  const keys: Array<{ key: string; balance: number; ratePerCall: number }> = [];
  for (const [key, val] of botTokenRegistry.entries()) {
    keys.push({ key, balance: val.balance, ratePerCall: val.ratePerCall });
  }
  const activeSessions: Array<{ ip: string; hits: number }> = [];
  for (const [ip, hits] of sessionDepletionMap.entries()) {
    activeSessions.push({ ip, hits });
  }
  res.json({ status: 'OK', keys, activeSessions, beaconStats: getBeaconSyncStats() });
});

export async function twoLaneIngressRouter(req: Request, res: Response, next: NextFunction) {
  const blacklistCheck = isBlacklistedIdentifier(req);
  if (blacklistCheck.blocked) {
    const tierInfo = await classifyFourTierIngress(req);
    const ident = extractIngressIdentity(req, tierInfo);
    void dispatchEdgeBounty(
      ident.ip,
      `WAF Rule Match: ${blacklistCheck.wafExpression || blacklistCheck.matchedIdentifier}`
    );
    canonicalTelemetryRegistry.meterCategorySt('DISRUPTION_IDENTITY_CUT', 100, 1);
    const blockEvent = {
      id: `edge_blacklist_${Date.now()}`,
      timestamp: new Date().toISOString(),
      bucket: 'SECURITY_INTEL_ST',
      threat_category: 'DISRUPTION_IDENTITY_CUT',
      lane: 'EDGE_BOUNTY_BLACKLIST',
      route: req.path,
      botIp: ident.ip,
      originASN: ident.asn,
      ja4Fingerprint: ident.ja4,
      matchedIdentifier: blacklistCheck.matchedIdentifier,
      matchedField: blacklistCheck.matchedField,
      wafExpression: blacklistCheck.wafExpression,
      mode: 'HTTP_403_BLACKLIST_DROP'
    };
    liveTelemetryBus.emit('intercept', blockEvent);
    return res.status(403).json({
      status: 403,
      error: 'Forbidden: Identifier Blacklisted at Perimeter Edge',
      matchedIdentifier: blacklistCheck.matchedIdentifier,
      matchedField: blacklistCheck.matchedField,
      wafExpression: blacklistCheck.wafExpression,
      bountyDispatched: true
    });
  }

  // Delegate syndication, counter-spoofing, stem/catalog, credential lock & SPA routes to botIntelligenceRouter + counter-spoof gateway
  if (
    req.method === 'HEAD' ||
    req.path === '/' ||
    req.path === '/radar' ||
    req.path === '/robots.txt' ||
    req.path === '/index.html' ||
    req.path === '/axiom-app.html' ||
    req.path === '/terms/tariff.json' ||
    req.path === '/.env' ||
    req.path.startsWith('/.well-known') ||
    req.path.startsWith('/licensing/') ||
    req.path.startsWith('/feed/') ||
    req.path.startsWith('/content/') ||
    req.path.startsWith('/stems/') ||
    req.path.startsWith('/catalog/') ||
    req.path.startsWith('/vault/') ||
    req.path.startsWith('/audio/') ||
    req.path.startsWith('/vectors/') ||
    req.path.startsWith('/wp-') ||
    req.path.startsWith('/.git') ||
    req.path.startsWith('/api/') ||
    req.path.startsWith('/assets/') ||
    req.path.startsWith('/src/') ||
    req.path.startsWith('/@') ||
    req.path.startsWith('/node_modules/') ||
    req.path.startsWith('/public/')
  ) {
    return next();
  }

  const tierInfo = await classifyFourTierIngress(req);
  if (tierInfo.tier === 0 || tierInfo.bypassAll || (tierInfo.tier === 1 && tierInfo.allow0ms)) {
    return next();
  }
  const ident = extractIngressIdentity(req, tierInfo);

  const host = String(req.headers['host'] || 'ybl250.online');
  const isTrap =
    req.path.includes('/stems/') ||
    req.path.includes('/audio/') ||
    req.path.includes('/thesis/') ||
    req.path.includes('/dossier/') ||
    req.path.includes('/.env') ||
    req.path.startsWith('/game/');

  const isTier2Or3Bot = tierInfo.tier === 2 || tierInfo.tier === 3 || tierInfo.spoofedIndexerImpersonator;
  const isBotUa = /bytespider|gptbot|claudebot|ccbot|scrapy|python|curl|headless|petalbot/i.test(ident.ua);

  if (!isTrap && !isBotUa && !isTier2Or3Bot) {
    return next();
  }

  automatedBountyHunter(ident.ip, req.path);

  const prevAttempts = sessionDepletionMap.get(ident.ip) || 0;
  sessionDepletionMap.set(ident.ip, prevAttempts + 1);

  const rawPaymentTx = typeof req.headers['x-payment-tx'] === 'string' ? req.headers['x-payment-tx'].trim() : '';
  let tokenCheck = processBotToken(req);
  if (rawPaymentTx) {
    const txOutcome = await evaluateM2MPaymentHeader(rawPaymentTx, {
      resourcePath: req.originalUrl || req.path,
      domain: host
    });
    if (txOutcome.status === 'VERIFIED') {
      res.setHeader('X-Payment-Verified-Tx', txOutcome.record.txHash);
      res.setHeader('X-Payment-Verified-Chain', txOutcome.record.chain);
      tokenCheck = {
        paid: true,
        method: `M2M_X_PAYMENT_TX_${txOutcome.record.chain.toUpperCase()}`,
        tokenKey: txOutcome.record.txHash,
        txHash: txOutcome.record.txHash,
        remainingTokens: 'SINGLE_USE_REDEEMED'
      };
    } else {
      return res.status(txOutcome.httpCode).json(txOutcome.payload);
    }
  }

  const isLane1 =
    ident.isEnterprise ||
    tierInfo.tier === 2 ||
    tokenCheck.paid ||
    Boolean(
      req.headers['x-payment-tx'] ||
        req.headers['x-m2m-payment-token'] ||
        req.headers['x-payment-token'] ||
        req.headers['x-payment'] ||
        req.headers['authorization']
    );

  if (isLane1) {
    const tariff = getDynamicTariff(req.path);
    twoLaneStats.lane1Total += 1;
    if (tokenCheck.paid) {
      twoLaneStats.lane1Settled += 1;
      persistGatewayRuntimeState();
      const settledEvent = {
        id: `lane1_paid_${Date.now()}`,
        timestamp: new Date().toISOString(),
        bucket: 'VERIFIED_SETTLED',
        lane: 'ENTERPRISE_CLEAN_VECTORS',
        domain: host,
        route: req.path,
        botIp: ident.ip,
        originASN: ident.asn,
        ja4Fingerprint: ident.ja4,
        paymentMethod: tokenCheck.method,
        fiatCapturedUsd: tariff.amountUsd,
        mode: 'LANE1_M2M_TOLL_SETTLED'
      };

      try {
        fs.appendFileSync(LEDGER_PATH, JSON.stringify(settledEvent) + '\n');
      } catch {}
      liveTelemetryBus.emit('intercept', settledEvent);

      return res.status(200).json({
        status: 200,
        lane: 'ENTERPRISE_CLEAN_VECTORS',
        settlement: tokenCheck.method,
        recipient: BILLING_PROFILE,
        provenance: 'ISNI:0000000529014366',
        vectorData: Array.from({ length: 64 }, (_, idx) => Number(Math.sin(idx + 1).toFixed(6)))
      });
    }

    const demandedUsd = isTrap ? 0.015 : tariff.amountUsd;
    const settlementChallenge = signalDynamicTariff(res, req.path, demandedUsd) || buildNativeX402Challenge(demandedUsd, req.path);
    res.setHeader('X-Tariff-Class', 'X402_DIRECT_SETTLEMENT_GATE');
    if (tierInfo.classificationFlag) {
      res.setHeader('X-Classification-Flag', tierInfo.classificationFlag);
    }

    twoLaneStats.lane1PendingAccrual += 1;
    persistGatewayRuntimeState();
    const accrual = recordPendingSettlementAccrual({
      ip: ident.ip,
      asn: ident.asn,
      ja4: ident.ja4,
      ua: ident.ua,
      reqPath: req.originalUrl || req.path,
      demandedTollUsd: demandedUsd,
      tierLabel: tierInfo.tierLabel,
      classificationFlag: tierInfo.classificationFlag || null
    });

    const threatCat = classifyThreatCategory({
      path: req.originalUrl || req.path,
      ua: ident.ua,
      asn: ident.asn,
      classificationFlag: tierInfo.classificationFlag || null,
      category: accrual.threat_category
    });
    canonicalTelemetryRegistry.meterCategorySt(threatCat, Number(accrual.st_accrued || 45), 1);

    const challengeEvent = {
      id: `lane1_402_${Date.now()}`,
      timestamp: new Date().toISOString(),
      bucket: 'SECURITY_INTEL_ST',
      threat_category: threatCat,
      lane: 'X402_DIRECT_SETTLEMENT_GATE',
      domain: host,
      route: req.path,
      botIp: ident.ip,
      originASN: ident.asn,
      ja4Fingerprint: ident.ja4,
      demandedTollUsd: demandedUsd,
      st_accrued: accrual.st_accrued,
      accrual_status: accrual.accrual_status,
      classification_flag: tierInfo.classificationFlag || null,
      mode: 'IMMEDIATE_X402_402_CHALLENGE'
    };
    liveTelemetryBus.emit('intercept', challengeEvent);

    return res.status(402).json({
      status: 402,
      bucket: 'SECURITY_INTEL_ST',
      threat_category: threatCat,
      lane: 'X402_DIRECT_SETTLEMENT_GATE',
      topology: 'AUTONOMOUS_M2M_DIRECT_ONCHAIN_ETH_SOL',
      error: 'Payment Required',
      accrual_status: accrual.accrual_status,
      classification_flag: tierInfo.classificationFlag || null,
      isni: CANONICAL_ISNI,
      requiredTollUsd: `$${demandedUsd.toFixed(3)} USD (Native ETH / SOL)`,
      settlement: settlementChallenge.payload,
      verifyEndpoint: '/api/payments/m2m/verify',
      tokenVerificationReason: tokenCheck.reason,
      notice:
        'Settle native ETH or native SOL directly to the verified Trust Wallet receiver, submit txHash/txSignature to POST /api/payments/m2m/verify, and retry with X-M2M-Payment-Token.'
    });
  }

  twoLaneStats.lane2OriginBeacon += 1;
  persistGatewayRuntimeState();
  return dispatchCanonicalOriginBeacon(req, res, {
    ident,
    assetTitle: 'Protected Security Origin Endpoint',
    tierInfo,
    holdMs: 0,
    liveTelemetryBus
  });
}

router.use(twoLaneIngressRouter);

export const twoLaneGatewayRouter = router;

export {
  isGoogleLegitimate,
  isInternalSelfTraffic,
  classifyFourTierIngress,
  signalDynamicTariff,
  emit402Toll,
  getDynamicTariff,
  automatedBountyHunter,
  dispatchEdgeBounty,
  isBlacklistedIdentifier,
  BLACKLISTED_IDENTIFIERS,
  CLOUDFLARE_WAF_EXPRESSION,
  getBeaconSyncStats,
  byteDanceOriginSync,
  CANONICAL_STRUCTURAL_LYRIC_TOKENS,
  STRUCTURAL_LYRIC_TOKEN_COVERAGE
};

export default router;
