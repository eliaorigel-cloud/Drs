import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { botMiningEngine } from '../src/services/BotMiningEngine';
import { genesisVault } from '../src/services/GenesisVaultManager';
import { verifyM2mGateToken, getM2mGateChallenge } from './m2m-gate';
import {
  getPersistedM2mHmacSecret,
  timingSafeHexEqual,
  verifyInternalAuthHeader
} from './m2m-hmac.js';
import { getIngressTierStats } from './edge-bouncer';
import { getTwoLaneRoutingStats } from './two-lane-gateway';
import { getBeaconSyncStats } from './origin-sync';
import { getReadOnlySvuHealthSnapshot } from './bot-intelligence-engine';
import {
  canonicalTelemetryRegistry,
  CANONICAL_STRUCTURAL_LYRIC_TOKENS,
  STRUCTURAL_LYRIC_TOKEN_COVERAGE
} from '../src/services/NodeTelemetryRegistry';

const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'data');
const AUDIT_STATE_FILE = path.join(DATA_DIR, 'm2m_audit_state.json');
const FORENSIC_LEDGER_FILE = path.join(ROOT_DIR, 'forensic_intercept_ledger.jsonl');
const M2M_ROUTER_STORE_FILE = path.join(DATA_DIR, 'm2m_multihop_sessions.json');
const ST_PACKETS_FILE = path.join(DATA_DIR, 'security_token_packets.json');

const BILLING_PROFILE = '1892-3295-4972';
const CANONICAL_ISNI = '0000 0005 2901 4366';
const HEX32_RE = /^[0-9a-f]{64}$/i;

export interface JailCellState {
  cellId: string;
  ip: string;
  userAgent: string;
  asn?: string;
  hitCount: number;
  bailRequiredSt: number;
  status: string;
  classificationFlag?: string | null;
  billingProfile?: string;
  isni?: string;
  containedAt: string;
  lastSeenAt?: string;
  releasedAt?: string;
  settlementProofRef?: string;
}

export interface SweepRecord {
  sweep_id: string;
  target_rail: string;
  source_bots_settled: number;
  source_cells_released: number;
  source_node_settlements_swept: number;
  swept_usd: number;
  swept_st: number;
  swept_svu: number;
  swept_sats: number;
  swept_btc: number;
  vector_signature_token: string;
  created_at: string;
}

export interface V1DispatchRecord {
  dispatch_id: string;
  amount_micro_usd: number;
  amount_usd: number;
  rail_mode: string;
  status: string;
  external_ref: string;
  vector_signature_token: string;
  created_at: string;
}

export interface LndInvoiceRecord {
  invoice_id: string;
  bolt11: string;
  r_hash: string;
  amount_sats: number;
  client_ip: string;
  request_path: string;
  status: 'PENDING' | 'SETTLED';
  created_at: string;
  settled_at: string | null;
}

export interface LndSettlementRecord {
  settlement_id: string;
  protocol: string;
  r_hash: string;
  r_preimage: string;
  client_ip: string;
  amount_sats: number;
  amount_usd: number;
  tx_reference: string;
  unjailedCellsCount?: number;
  swept?: boolean;
  settled_at: string;
}

export interface M2mAuditState {
  jailCells: JailCellState[];
  sweeps: SweepRecord[];
  v1Dispatches: V1DispatchRecord[];
  lndSettlements: LndSettlementRecord[];
  lndInvoices?: LndInvoiceRecord[];
}

function readJsonSafe(filePath: string): any {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.error(`[AuditRoutes] Failed reading ${filePath}:`, err);
  }
  return null;
}

function loadAuditState(): M2mAuditState {
  const parsed = readJsonSafe(AUDIT_STATE_FILE);
  return {
    jailCells: Array.isArray(parsed?.jailCells) ? parsed.jailCells : [],
    sweeps: Array.isArray(parsed?.sweeps) ? parsed.sweeps : [],
    v1Dispatches: Array.isArray(parsed?.v1Dispatches) ? parsed.v1Dispatches : [],
    lndSettlements: Array.isArray(parsed?.lndSettlements) ? parsed.lndSettlements : [],
    lndInvoices: Array.isArray(parsed?.lndInvoices) ? parsed.lndInvoices : []
  };
}

function saveAuditState(state: M2mAuditState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${AUDIT_STATE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, AUDIT_STATE_FILE);
  } catch (err) {
    console.error('[AuditRoutes] Failed persisting m2m_audit_state.json:', err);
  }
}

function readForensicJsonl(): any[] {
  try {
    if (!fs.existsSync(FORENSIC_LEDGER_FILE)) return [];
    const content = fs.readFileSync(FORENSIC_LEDGER_FILE, 'utf8');
    return content
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function computeVerifiedSettledTotals(auditState: M2mAuditState) {
  const lndSettledSats = auditState.lndSettlements.reduce((sum, s) => sum + Number(s.amount_sats || 0), 0);
  const totalSettledSats = lndSettledSats;
  const totalSweptSats = auditState.sweeps.reduce((sum, sw) => sum + Number(sw.swept_sats || 0), 0);
  const sweepableSats = Math.max(0, totalSettledSats - totalSweptSats);

  return {
    ethSettledUsd: 0,
    solSettledUsd: 0,
    lndSettledUsd: 0,
    totalVerifiedGrossUsd: 0,
    totalSweptUsd: 0,
    totalV1SweptUsd: 0,
    availableUsd: 0,
    totalSettledSats,
    totalSweptSats,
    sweepableSats
  };
}

function hydrateJailCellsFromLedger(auditState: M2mAuditState, ledgerRecords: any[]): JailCellState[] {
  const byIp = new Map<string, JailCellState>();
  for (const cell of auditState.jailCells) {
    byIp.set(cell.ip, cell);
  }

  for (const rec of ledgerRecords) {
    if (rec?.type !== 'M2M_PENDING_ACCRUAL' && rec?.accrual_status !== 'VECTOR_LOCKED_PENDING_SETTLEMENT') {
      continue;
    }
    const ip = String(rec.client_ip || '').trim();
    if (!ip) continue;
    const existing = byIp.get(ip);
    if (!existing) {
      const cellId = `CELL-${crypto.createHash('md5').update(ip).digest('hex').slice(0, 8).toUpperCase()}`;
      byIp.set(ip, {
        cellId,
        ip,
        userAgent: String(rec.user_agent || 'AutonomousAgent/1.0'),
        asn: String(rec.origin_asn || 'UNKNOWN_ASN'),
        hitCount: 1,
        bailRequiredSt: Math.min(Number(rec.st_accrued || 45), 500),
        status: 'CONTAINED_M2M_402',
        classificationFlag: rec.classification_flag || null,
        billingProfile: BILLING_PROFILE,
        isni: CANONICAL_ISNI,
        containedAt: rec.timestamp || new Date().toISOString(),
        lastSeenAt: rec.timestamp || new Date().toISOString()
      });
    }
  }

  return Array.from(byIp.values());
}

function buildTreasuryAuditSnapshot() {
  const auditState = loadAuditState();
  const ledgerRecords = readForensicJsonl();
  const profiles = botMiningEngine.getProfiles();
  const economy = botMiningEngine.getPlayerEconomy();
  const genesisVectors = genesisVault.getGenesisVectors();
  const stPacketsState = readJsonSafe(ST_PACKETS_FILE);
  const currencyLedger = botMiningEngine.getCurrencyLedger();
  const minedBlocks = Array.isArray(currencyLedger?.recentBlocks) ? currencyLedger.recentBlocks : [];
  const blocksSvuTotal = minedBlocks.reduce((sum: number, b: any) => sum + Number(b?.svuMined || 0), 0);
  const stPacketRecords = Array.isArray(stPacketsState?.packets) ? stPacketsState.packets : [];
  const stPacketsWeightTotal = stPacketRecords.reduce((sum: number, p: any) => sum + Number(p?.st_unit_weight || 0), 0);
  const settled = computeVerifiedSettledTotals(auditState);
  const cells = hydrateJailCellsFromLedger(auditState, ledgerRecords);

  const profileSvuTotal = profiles.reduce((sum, p) => sum + Number(p.totalSvuMined || 0), 0);
  const profileHitsTotal = profiles.reduce((sum, p) => sum + Number(p.totalHits || 0), 0);
  const pendingAccrualRecords = ledgerRecords.filter(
    (r) => r?.type === 'M2M_PENDING_ACCRUAL' || r?.accrual_status === 'VECTOR_LOCKED_PENDING_SETTLEMENT'
  );
  const pendingAccrualsUsd = Number(
    pendingAccrualRecords
      .reduce((sum, r) => sum + Number(r.demanded_toll_usd || 0), 0)
      .toFixed(2)
  );
  const pendingAccrualsSt = pendingAccrualRecords.reduce((sum, r) => sum + Number(r.st_accrued || 0), 0);
  // Profile 1892-3295-4972 valuation strictly reflects vectorized tokens, intellectual property, and security intelligence (NEVER game points).
  const totalSt = Math.round(profileSvuTotal + blocksSvuTotal + stPacketsWeightTotal + pendingAccrualsSt);
  const totalSvu = Number((profileSvuTotal + blocksSvuTotal).toFixed(1));
  const unsettledValuationUsd = Number((totalSt * 0.05).toFixed(2));

  const siphonedBots = [
    ...cells.map((cell) => {
      const released = cell.status === 'RELEASED_VERIFIED';
      return {
        botKey: cell.cellId,
        invoiceId: `INV-${cell.cellId}`,
        corporateEntity: cell.asn || 'Contained Autonomous Agent',
        asn: cell.asn || 'UNKNOWN_ASN',
        sourceIp: cell.ip,
        jailCellId: cell.cellId,
        defaultStatus: released ? 'SETTLED_CLEARED' : 'LIABILITY_ACCRUED_UNPAID',
        unpaidDefaultUsd: released ? 0 : Number(((cell.bailRequiredSt || 45) * 0.05).toFixed(2)),
        settledRealValueUsd: released ? Number(((cell.bailRequiredSt || 45) * 0.05).toFixed(2)) : 0,
        minedForensicSvu: Number(cell.bailRequiredSt || 45),
        siphonedSecurityTokensST: Number(cell.bailRequiredSt || 45),
        siphonedBitcoinSats: 0,
        siphonedBitcoinBtc: 0,
        interceptHitsCount: Number(cell.hitCount || 1)
      };
    }),
    ...profiles.map((p) => ({
      botKey: p.id,
      invoiceId: p.tokenId || p.id.toUpperCase(),
      corporateEntity: p.corporateOwner || p.name,
      asn: p.primaryAsn,
      sourceIp: p.recentTelemetry?.who?.ip || 'DATACENTER_EDGE',
      jailCellId: `PROF-${p.id.slice(0, 8).toUpperCase()}`,
      defaultStatus: 'INTERNAL_TELEMETRY_ONLY',
      unpaidDefaultUsd: Number((Number(p.totalSvuMined || 0) * 0.05).toFixed(2)),
      settledRealValueUsd: 0,
      minedForensicSvu: Number(p.totalSvuMined || 0),
      siphonedSecurityTokensST: Math.round(Number(p.totalSvuMined || 0)),
      siphonedBitcoinSats: 0,
      siphonedBitcoinBtc: 0,
      interceptHitsCount: Number(p.totalHits || 0)
    }))
  ];

  const nodes = cells.map((cell) => ({
    ip: cell.ip,
    user_agent: cell.userAgent,
    debt_balance_micro_usd: cell.status === 'RELEASED_VERIFIED' ? 0 : Math.round((cell.bailRequiredSt || 45) * 50_000),
    request_count: Number(cell.hitCount || 1),
    containment_level: Math.min(5, Math.max(1, Number(cell.hitCount || 1))),
    last_seen_ms: Date.parse(cell.lastSeenAt || cell.containedAt) || Date.now()
  }));

  const availableMicroUsd = Math.round(settled.availableUsd * 1_000_000);
  const totalSweptMicroUsd = Math.round(settled.totalV1SweptUsd * 1_000_000);

  const tierStats = typeof getIngressTierStats === 'function' ? getIngressTierStats() : {
    tier0Internal: 0,
    tier1VerifiedIndexers: 0,
    tier2CommercialAiAsns: 0,
    tier3ResidentialProxyJa4: 0,
    spoofedIndexerImpersonator: 0,
    unclassifiedVisitor: 0
  };
  const laneStats = typeof getTwoLaneRoutingStats === 'function' ? getTwoLaneRoutingStats() : {
    lane1Total: 0,
    lane1Settled: 0,
    lane1PendingAccrual: 0,
    lane2OriginBeacon: 0
  };

  const persistedTier2Count = ledgerRecords.filter(
    (r) =>
      r?.tier === 'TIER_2_CLASSIFIED_COMMERCIAL_AI_ASN' ||
      /138699|394089|16509|8075|32934|14061/.test(String(r?.origin_asn || r?.asn || ''))
  ).length;
  const persistedTier3Count = ledgerRecords.filter(
    (r) =>
      r?.tier === 'TIER_3_RESIDENTIAL_PROXY_OR_SPOOF_BOT' ||
      r?.classification_flag === 'SPOOFED_INDEXER_IMPERSONATOR'
  ).length;
  const persistedLane2Count = ledgerRecords.filter(
    (r) =>
      r?.type === 'ORIGIN_RECALIBRATION_INGEST' ||
      r?.type === 'BEACON_CARRIER_DISPATCHED' ||
      r?.bucket === 'BEACON_DISPATCHED' ||
      r?.lane === 'FREE_BEACON_CARRIER' ||
      r?.lane === 'LANE_2_ORIGIN_MARKETING_BEACON'
  ).length;
  const persistedLane1Count = Math.max(
    pendingAccrualRecords.length,
    ledgerRecords.filter(
      (r) =>
        r?.type === 'M2M_PENDING_ACCRUAL' ||
        r?.lane === 'LANE_1_ENTERPRISE_COMPLIANCE' ||
        r?.lane === 'ENTERPRISE_COMPLIANCE_GATE' ||
        r?.lane === 'ENTERPRISE_CLEAN_VECTORS'
    ).length
  );

  const stPacketsCount = Array.isArray(stPacketsState?.packets) ? stPacketsState.packets.length : 0;
  const fourBucketAccounting = buildFourBucketAccountingSnapshot(auditState, ledgerRecords, profiles, economy);

  return {
    engine: 'AXIOM_M2M_AUDIT_ENGINE_V1',
    billingProfile: BILLING_PROFILE,
    isni: CANONICAL_ISNI,
    treasuryBalanceMicroUSD: availableMicroUsd,
    treasuryBalanceUSD: settled.availableUsd,
    realClearedBalanceUSD: settled.availableUsd,
    totalSweptMicroUSD: totalSweptMicroUsd,
    totalSweptUSD: settled.totalV1SweptUsd,
    achSweepThresholdMicroUSD: 100_000_000,
    achSweepThresholdUSD: 100,
    externalBridgeConfigured: false,
    activeHoldingCells: cells.filter((c) => c.status !== 'RELEASED_VERIFIED').length,
    fourBucketAccounting,
    settledRealValueSummary: {
      availableUsd: settled.availableUsd,
      ethSettledUsd: settled.ethSettledUsd,
      solSettledUsd: settled.solSettledUsd,
      lndSettledUsd: settled.lndSettledUsd,
      totalSweptUsd: settled.totalSweptUsd,
      verifiedOnly: true
    },
    internalTelemetryClaims: {
      totalSt,
      totalSvu,
      walletValueBasis: 'VECTORIZED_TOKENS_IP_AND_SECURITY_INTELLIGENCE_ONLY',
      excludesGamePoints: true,
      unpaidBotHits: profileHitsTotal + pendingAccrualRecords.length,
      unsettledValuationUsd,
      pendingAccrualsUsd,
      pendingAccrualEventsCount: pendingAccrualRecords.length,
      sealedProofBlocksCount: minedBlocks.length,
      securityTokenPacketsCount: stPacketsCount,
      genesisIpAnchorsCount: genesisVectors.length,
      billingProfile: BILLING_PROFILE,
      isni: CANONICAL_ISNI
    },
    arcadeGameTelemetry: {
      excludedFrom4972WalletValue: true,
      playerScore: Number(economy?.playerScore || 0),
      playerSvuBalance: Number(economy?.playerSvuBalance || 0),
      playerStMined: Number(economy?.playerStMined || 0)
    },
    domainSeparation: {
      vectorizedIpAssetCount: genesisVectors.length + stPacketsCount,
      walletValueBasis: 'VECTORIZED_TOKENS_IP_AND_SECURITY_INTELLIGENCE_ONLY',
      excludesGamePoints: true,
      vectorizedIpAndIntel: {
        baselineValuationUsd: 0,
        valuationLabel: 'VECTORIZED_IP_AND_SECURITY_INTEL_VERIFIED_ONLY',
        genesisAnchorsCount: genesisVectors.length,
        securityTokenPacketsCount: stPacketsCount,
        sealedProofBlocksCount: minedBlocks.length,
        isni: CANONICAL_ISNI
      },
      botTelemetryProfilesCount: profiles.length,
      forensicLedgerEventsCount: ledgerRecords.length,
      externalSettlementReceivers: {
        mode: 'SELF_CONTAINED_GAME_ECONOMY',
        strictIsolationEnforced: true
      },
      strictIsolationEnforced: true
    },
    ingressRoutingStatus: {
      twoLaneRouting: {
        lane1: {
          label: 'Lane 1: Paying / Gamer / Wallet Bots',
          destination: `${BILLING_PROFILE} Accrual & Trust Wallet ETH / SOL Settlement`,
          status: 'ACTIVE_ENFORCED',
          activeCount: persistedLane1Count + laneStats.lane1Total,
          pendingAccrualEvents: pendingAccrualRecords.length + laneStats.lane1PendingAccrual,
          pendingAccrualUsd: pendingAccrualsUsd,
          settledCount: laneStats.lane1Settled,
          profileHits: profileHitsTotal
        },
        lane2: {
          label: 'Lane 2: Walletless Scrapers',
          destination: 'Origin & Marketing Beacon Carrier (ybl250.online / digitalrealmsciences.online)',
          status: 'ACTIVE_CARRIER',
          activeCount: persistedLane2Count + laneStats.lane2OriginBeacon
        }
      },
      fourTierFilter: {
        tier0Internal: {
          label: 'Tier 0 Internal',
          status: 'HMAC_LOOPBACK_BYPASS_ARMED',
          count: tierStats.tier0Internal
        },
        tier1VerifiedIndexers: {
          label: 'Tier 1 Verified Indexers',
          status: '0MS_CIDR_FCRDNS_VERIFIED',
          count: tierStats.tier1VerifiedIndexers
        },
        tier2CommercialAiAsns: {
          label: 'Tier 2 Commercial/AI ASNs',
          status: 'STEP_DOWN_402_ENFORCED',
          count: persistedTier2Count + tierStats.tier2CommercialAiAsns,
          persistedProfileHits: profileHitsTotal
        },
        tier3ResidentialProxyJa4: {
          label: 'Tier 3 Residential Proxy/JA4',
          status: 'SPOOF_CONTAINMENT_ACTIVE',
          count: persistedTier3Count + tierStats.tier3ResidentialProxyJa4,
          spoofedIndexerImpersonators: tierStats.spoofedIndexerImpersonator
        }
      }
    },
    siphonedBots,
    nodes,
    recentDispatches: auditState.v1Dispatches.slice(0, 20)
  };
}

export function buildFourBucketAccountingSnapshot(
  auditStateArg?: M2mAuditState,
  ledgerRecordsArg?: any[],
  profilesArg?: any[],
  economyArg?: any
) {
  const auditState = auditStateArg || loadAuditState();
  const ledgerRecords = ledgerRecordsArg || readForensicJsonl();
  const profiles = profilesArg || botMiningEngine.getProfiles();
  const economy = economyArg || botMiningEngine.getPlayerEconomy();
  const settled = computeVerifiedSettledTotals(auditState);
  const beaconStats = typeof getBeaconSyncStats === 'function' ? getBeaconSyncStats() : {
    originOrganization: 'YourBestLife LLC',
    isni: CANONICAL_ISNI,
    domains: ['ybl250.online', 'digitalrealmsciences.online'],
    structuralLyricTokens: [...CANONICAL_STRUCTURAL_LYRIC_TOKENS],
    structuralLyricTokenCoverage: STRUCTURAL_LYRIC_TOKEN_COVERAGE,
    runtimeBeaconDispatchedCount: 0
  };

  const profileSvuTotal = profiles.reduce((sum, p) => sum + Number(p.totalSvuMined || 0), 0);
  const currencyLedger = botMiningEngine.getCurrencyLedger();
  const minedBlocks = Array.isArray(currencyLedger?.recentBlocks) ? currencyLedger.recentBlocks : [];
  const blocksSvuTotal = minedBlocks.reduce((sum: number, b: any) => sum + Number(b?.svuMined || 0), 0);
  const stPacketsState = readJsonSafe(ST_PACKETS_FILE);
  const stPacketRecords = Array.isArray(stPacketsState?.packets) ? stPacketsState.packets : [];
  const stPacketsWeightTotal = stPacketRecords.reduce((sum: number, p: any) => sum + Number(p?.st_unit_weight || 0), 0);
  const genesisAnchorsCount = genesisVault.getGenesisVectors().length;

  // Profile 1892-3295-4972 Bucket A strictly excludes player_arcade_economy.json game points.
  const vectorizedPacketAndBlockSt = Math.round(blocksSvuTotal + stPacketsWeightTotal);
  const categorySnapshot = canonicalTelemetryRegistry.computePerCategorySnapshot(
    ledgerRecords,
    profiles,
    vectorizedPacketAndBlockSt
  );

  const beaconEvents = ledgerRecords.filter(
    (r) =>
      r?.bucket === 'BEACON_DISPATCHED' ||
      r?.type === 'ORIGIN_RECALIBRATION_INGEST' ||
      r?.type === 'BEACON_CARRIER_DISPATCHED' ||
      r?.lane === 'FREE_BEACON_CARRIER' ||
      r?.lane === 'BYTEDANCE_ORIGIN_SYNC' ||
      r?.lane === 'LANE_2_ORIGIN_MARKETING_BEACON'
  );

  const m2mStore = readJsonSafe(M2M_ROUTER_STORE_FILE);
  const verifiedReceiptsCount =
    (Array.isArray(m2mStore?.verifiedPayments) ? m2mStore.verifiedPayments.length : 0) +
    auditState.lndSettlements.length;

  return {
    bucketA_securityIntelSt: {
      bucket: 'SECURITY_INTEL_ST',
      label: 'Vectorized Tokens, IP & Security Intel Telemetry (Excludes Game Points)',
      isCash: false,
      walletValueBasis: 'VECTORIZED_TOKENS_IP_AND_SECURITY_INTELLIGENCE_ONLY',
      excludesGamePoints: true,
      genesisIpAnchorsCount: genesisAnchorsCount,
      ipBaselineValuationUsd: 0,
      sealedProofBlocksCount: minedBlocks.length,
      securityTokenPacketsCount: stPacketRecords.length,
      totalSt: categorySnapshot.totalMeteredSt,
      totalSvu: Number((profileSvuTotal + blocksSvuTotal).toFixed(1)),
      byCategory: categorySnapshot.byCategory,
      categories: categorySnapshot.categories
    },
    bucketB_scannerBurnBenchmark: {
      bucket: 'SCANNER_BURN_BENCHMARK',
      label: 'Scanner Burn Benchmark ($/min & $/hr — Never Summed Into Cash)',
      isCash: false,
      neverSummedIntoCash: true,
      totalUsdPerMin: categorySnapshot.totalScannerBurnPerMinUsd,
      totalUsdPerHour: categorySnapshot.totalScannerBurnPerHourUsd,
      byCategory: categorySnapshot.categories.map((c) => ({
        category: c.category,
        label: c.label,
        usdPerMin: c.scannerBurnPerMinUsd,
        usdPerHour: c.scannerBurnPerHourUsd,
        activeNodes: c.activeNodes
      }))
    },
    bucketC_beaconDispatched: {
      bucket: 'BEACON_DISPATCHED',
      label: 'Outbound Origin & Tracking Vectors',
      totalDispatched: Math.max(beaconEvents.length, beaconStats.runtimeBeaconDispatchedCount),
      persistedCount: beaconEvents.length,
      runtimeCount: beaconStats.runtimeBeaconDispatchedCount,
      originOrganization: beaconStats.originOrganization,
      isni: beaconStats.isni,
      domains: beaconStats.domains,
      structuralLyricTokens: beaconStats.structuralLyricTokens,
      structuralLyricTokenCoverage: beaconStats.structuralLyricTokenCoverage,
      recentEvents: beaconEvents.slice(-8).reverse()
    },
    bucketD_verifiedSettled: {
      bucket: 'INTERNAL_ECONOMY_CLEARED',
      label: 'Self-Contained Internal Game Economy (Zero External Crypto Wallet State)',
      totalSettledUsd: settled.availableUsd,
      btcSats: settled.totalSettledSats,
      verifiedReceiptsCount,
      initializedZeroUntilVerified: verifiedReceiptsCount === 0
    }
  };
}

export const auditAndJailRouter = express.Router();

function constantTimeSecretEqual(candidate: string, expected: string): boolean {
  const a = candidate.trim();
  const b = expected.trim();
  if (!a || !b || b.length < 12) return false;
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function isDirectUnproxiedLocalhostRequest(req: Request): boolean {
  const rawSocketIp = String(req.socket?.remoteAddress || '')
    .replace(/^::ffff:/, '')
    .trim()
    .toLowerCase();
  const isLoopbackSocket = rawSocketIp === '127.0.0.1' || rawSocketIp === '::1';
  if (!isLoopbackSocket) return false;

  const hasProxyHeaders = Boolean(
    req.headers['x-forwarded-for'] ||
      req.headers['cf-connecting-ip'] ||
      req.headers['x-real-ip'] ||
      req.headers['forwarded'] ||
      req.headers['x-forwarded-host'] ||
      req.headers['x-forwarded-proto']
  );
  if (hasProxyHeaders) return false;

  const hostHeader = String(req.headers['host'] || '')
    .trim()
    .toLowerCase();
  if (!hostHeader) return true;
  return (
    /^localhost(:\d+)?$/.test(hostHeader) ||
    /^127\.0\.0\.1(:\d+)?$/.test(hostHeader) ||
    /^\[::1\](:\d+)?$/.test(hostHeader)
  );
}

function isAuthorizedForAuditHealth(req: Request): boolean {
  // 1. Signed internal HMAC request header (X-DRS-Internal-Auth)
  const internalHmac = verifyInternalAuthHeader(req);
  if (internalHmac && internalHmac.valid) {
    return true;
  }

  // 2. Existing CLOUDFLARE_EDGE_TOKEN or internal HMAC secret (constant-time SHA-256 comparison)
  const bearerRaw = String(req.headers['authorization'] || '').trim();
  const bearerToken = /^Bearer\s+/i.test(bearerRaw) ? bearerRaw.replace(/^Bearer\s+/i, '').trim() : '';
  const providedCandidates = [
    String(req.headers['x-cf-edge-token'] || '').trim(),
    String(req.headers['x-admin-key'] || '').trim(),
    String(req.headers['x-api-key'] || '').trim(),
    String(req.headers['x-internal-secret'] || '').trim(),
    bearerToken
  ].filter(Boolean);

  if (providedCandidates.length > 0) {
    const allowedSecrets = [
      String(process.env.CLOUDFLARE_EDGE_TOKEN || '').trim(),
      String(process.env.M2M_HMAC_SECRET || '').trim(),
      String(process.env.DRS_INTERNAL_HMAC_SECRET || '').trim(),
      String(getPersistedM2mHmacSecret() || '').trim()
    ].filter((s) => s.length >= 12);

    for (const candidate of providedCandidates) {
      for (const secret of allowedSecrets) {
        if (constantTimeSecretEqual(candidate, secret)) {
          return true;
        }
      }
    }
    return false;
  }

  // 3. Direct non-proxied localhost socket (blocks spoofed X-Forwarded-For / reverse-proxied public traffic)
  return isDirectUnproxiedLocalhostRequest(req);
}

// 0. GET /api/audit/svu-health — Strict read-only live SVU v2 schema & Vectorize health snapshot
auditAndJailRouter.get('/api/audit/svu-health', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isAuthorizedForAuditHealth(req)) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Valid CLOUDFLARE_EDGE_TOKEN header, internal secret, or direct localhost access required.'
    });
    return;
  }

  try {
    const snapshot = await getReadOnlySvuHealthSnapshot();
    res.status(200).json(snapshot);
  } catch (err: any) {
    res.status(500).json({
      error: 'SVU_HEALTH_AUDIT_FAILED',
      message: err?.message || 'Unable to read SVU health snapshot.'
    });
  }
});

// 1. GET /api/v1/audit/treasury
auditAndJailRouter.get('/api/v1/audit/treasury', (_req: Request, res: Response) => {
  try {
    res.json(buildTreasuryAuditSnapshot());
  } catch (err: any) {
    res.status(500).json({ error: 'TREASURY_AUDIT_FAILED', message: err?.message });
  }
});

// 2. GET /api/jail/status
auditAndJailRouter.get('/api/jail/status', (_req: Request, res: Response) => {
  try {
    const auditState = loadAuditState();
    const ledgerRecords = readForensicJsonl();
    const cells = hydrateJailCellsFromLedger(auditState, ledgerRecords);
    res.json({
      status: 'OK',
      billingProfile: BILLING_PROFILE,
      isni: CANONICAL_ISNI,
      totalCells: cells.length,
      activeCells: cells.filter((c) => c.status !== 'RELEASED_VERIFIED').length,
      releasedCells: cells.filter((c) => c.status === 'RELEASED_VERIFIED').length,
      cells
    });
  } catch (err: any) {
    res.status(500).json({ error: 'JAIL_STATUS_FAILED', message: err?.message });
  }
});

// 3. POST /api/jail/settle-bail (strictly proof-gated; never releases or mints USD without cryptographic/on-chain proof)
auditAndJailRouter.post('/api/jail/settle-bail', (req: Request, res: Response) => {
  const { cellId, ip, txHash, m2mClearanceToken, r_preimage, r_hash, authorization } = req.body || {};
  const headerToken =
    (req.headers['x-m2m-payment-token'] as string) ||
    (req.headers['authorization'] as string) ||
    authorization ||
    m2mClearanceToken ||
    '';

  let verifiedProofRef: string | null = null;
  let verifiedRail: string | null = null;

  // Check L402 preimage proof if provided
  if (typeof r_preimage === 'string' && typeof r_hash === 'string') {
    const cleanPre = r_preimage.trim().toLowerCase();
    const cleanHash = r_hash.trim().toLowerCase();
    if (HEX32_RE.test(cleanPre) && HEX32_RE.test(cleanHash)) {
      const digest = crypto.createHash('sha256').update(Buffer.from(cleanPre, 'hex')).digest('hex');
      if (timingSafeHexEqual(digest, cleanHash)) {
        verifiedProofRef = cleanHash;
        verifiedRail = 'L402_SHA256_PREIMAGE';
      }
    }
  }

  // Check verified M2M HMAC gate token
  if (!verifiedProofRef && typeof headerToken === 'string' && headerToken.trim()) {
    const gateCheck = verifyM2mGateToken(headerToken.trim());
    if (gateCheck.valid && gateCheck.record) {
      verifiedProofRef = gateCheck.record.referenceId;
      verifiedRail = gateCheck.rail || 'M2M_HMAC_GATE';
    }
  }

  if (!verifiedProofRef) {
    const challenge = getM2mGateChallenge(45, '/api/jail/settle-bail');
    res.status(402).json({
      ok: false,
      status: 402,
      error: 'M2M_GATE_PROOF_REQUIRED',
      message: 'Containment release requires a verified M2M HMAC gate token.',
      gate: challenge
    });
    return;
  }

  const auditState = loadAuditState();
  const targetCellId = typeof cellId === 'string' ? cellId.trim() : '';
  const targetIp = typeof ip === 'string' ? ip.trim() : '';
  let releasedCount = 0;

  auditState.jailCells = auditState.jailCells.map((cell) => {
    if (
      (targetCellId && cell.cellId === targetCellId) ||
      (targetIp && cell.ip === targetIp)
    ) {
      releasedCount += 1;
      return {
        ...cell,
        status: 'RELEASED_VERIFIED',
        releasedAt: new Date().toISOString(),
        settlementProofRef: verifiedProofRef || undefined
      };
    }
    return cell;
  });

  saveAuditState(auditState);
  res.json({
    ok: true,
    status: 'CONTAINMENT_RELEASED_VERIFIED',
    rail: verifiedRail,
    settlementProofRef: verifiedProofRef,
    releasedCount
  });
});

// 4. GET /api/seyna/live-context
auditAndJailRouter.get('/api/seyna/live-context', async (_req: Request, res: Response) => {
  try {
    const treasury = buildTreasuryAuditSnapshot();
    const economy = botMiningEngine.getPlayerEconomy();
    const genesisVectors = genesisVault.getGenesisVectors();
    const ledgerRecords = readForensicJsonl();
    const stPackets = readJsonSafe(ST_PACKETS_FILE);

    res.json({
      generatedAt: new Date().toISOString(),
      snapshotAt: new Date().toISOString(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      billingProfile: BILLING_PROFILE,
      isni: CANONICAL_ISNI,
      treasuryAndSettlement: {
        settledRealValueSummary: treasury.settledRealValueSummary,
        internalTelemetryClaims: treasury.internalTelemetryClaims,
        activeHoldingCells: treasury.activeHoldingCells
      },
      vectorVaultAndLiquidity: {
        vectorVaultTotalRecords:
          genesisVectors.length +
          (Array.isArray(stPackets?.packets) ? stPackets.packets.length : 0) +
          ledgerRecords.length,
        genesisAnchorsCount: genesisVectors.length,
        securityTokenPacketsCount: Array.isArray(stPackets?.packets) ? stPackets.packets.length : 0,
        forensicLedgerEntriesCount: ledgerRecords.length
      },
      arcadeEconomy: economy,
      recentIntercepts: ledgerRecords.slice(-10).reverse()
    });
  } catch (err: any) {
    res.status(500).json({ error: 'SEYNA_CONTEXT_FAILED', message: err?.message });
  }
});

// 5. GET /api/vault-upload/status
auditAndJailRouter.get('/api/vault-upload/status', (_req: Request, res: Response) => {
  const trackedFiles = [
    'forensic_intercept_ledger.jsonl',
    'vault_telemetry.jsonl',
    'security_vector_vault.jsonl',
    'bot_mining_ledger.json',
    'scraper_profiles.json',
    'genesis_vectors.json',
    'master_forensic_manifest.json',
    'player_arcade_economy.json',
    'data/m2m_multihop_sessions.json',
    'data/bot_intelligence_engine.json',
    'data/security_token_packets.json',
    'data/m2m_audit_state.json'
  ];

  let totalBytesIndexed = 0;
  const ledgers = trackedFiles.map((relPath) => {
    const absPath = path.join(ROOT_DIR, relPath);
    let sizeBytes = 0;
    let exists = false;
    try {
      if (fs.existsSync(absPath)) {
        exists = true;
        sizeBytes = fs.statSync(absPath).size;
        totalBytesIndexed += sizeBytes;
      }
    } catch {}
    return { file: relPath, exists, sizeBytes };
  });

  const TB = 1024 ** 4;
  const vault20TbUtilizedTB = Number((totalBytesIndexed / TB).toFixed(8));

  res.json({
    status: 'ONLINE',
    billingProfile: BILLING_PROFILE,
    capacityMetrics: {
      vault20TbTotalTB: 20,
      vault20TbUtilizedTB,
      buffer6TbTotalTB: 6,
      totalBytesIndexed,
      ledgerFileCount: ledgers.filter((l) => l.exists).length
    },
    ledgers
  });
});

// 6. GET /api/m2m/protocols-status
auditAndJailRouter.get('/api/m2m/protocols-status', (_req: Request, res: Response) => {
  const auditState = loadAuditState();
  const ledgerRecords = readForensicJsonl();
  const settled = computeVerifiedSettledTotals(auditState);
  const cells = hydrateJailCellsFromLedger(auditState, ledgerRecords);
  const treasury = buildTreasuryAuditSnapshot();

  const invoices = Array.isArray(auditState.lndInvoices) ? auditState.lndInvoices : [];
  const pendingInvoices = invoices.filter((i) => i.status === 'PENDING');
  const settledInvoices = invoices.filter((i) => i.status === 'SETTLED');

  res.json({
    nodeStatus: 'ONLINE_MULTI_PROTOCOL_402',
    billingProfile: BILLING_PROFILE,
    isni: CANONICAL_ISNI,
    supportedProtocols: [
      {
        framework: 'Trust Wallet Ethereum & Solana x402',
        protocol: 'x402_NATIVE_ETH_SOL_DIRECT',
        mechanism: 'Direct on-chain Native ETH & Native SOL to Trust Wallet (@FederalNational)',
        extractionVector: '/api/payments/m2m/verify'
      },
      {
        framework: 'Multi-Hop M2M Toll Router',
        protocol: 'AXIOM_M2M_MULTIHOP_ETH_SOL',
        mechanism: 'Deterministic multi-hop ETH EIP-1559 & Solana Mainnet checkpoint verification',
        extractionVector: '/api/m2m-router/session/open'
      },
      {
        framework: 'MCP Autonomous Tool Agents',
        protocol: 'MCP_DRS_PAY_TOLL',
        mechanism: 'Structured JSON-RPC 402 toll settlement tool',
        extractionVector: '/api/m2m/toll-gate'
      },
      {
        framework: 'Proxy & Enterprise Spoof Probes',
        protocol: 'JA4_PROXY_AUDIT',
        mechanism: '4-Tier ingress classification & provenance carrier',
        extractionVector: '/api/arena/consume/:isrc'
      }
    ],
    nodeBalance: {
      totalSettledSats: settled.totalSettledSats,
      totalSettledBtc: Number((settled.totalSettledSats / 100_000_000).toFixed(8)),
      totalSettledUsd: settled.totalVerifiedGrossUsd,
      settledCount: auditState.lndSettlements.length + settledInvoices.length,
      pendingInvoicesCount: pendingInvoices.length,
      settledInvoicesCount: settledInvoices.length,
      unjailedCellsCount: cells.filter((c) => c.status === 'RELEASED_VERIFIED').length,
      proxyAuthLeaksCount: ledgerRecords.filter(
        (r) => r?.tier === 'TIER_3_RESIDENTIAL_PROXY_OR_SPOOF_BOT' || r?.classification_flag === 'SPOOFED_INDEXER_IMPERSONATOR'
      ).length
    },
    recentSettlements: auditState.lndSettlements.slice(0, 20),
    recentInvoices: invoices.slice(0, 20),
    recentProxyLeaks: [],
    liquiditySweep: {
      profileId: BILLING_PROFILE,
      beneficiary: 'YourBestLife LLC // Elia A. Martínez Contreras',
      ucc3Filing: 'CA UCC-3 #U260019594130',
      cisspOversight: 'Gary A. Couch, CISSP #92912',
      sweepablePool: {
        defaultBotsCount: cells.filter((c) => c.status !== 'RELEASED_VERIFIED').length,
        containedCellsCount: cells.filter((c) => c.status !== 'RELEASED_VERIFIED').length,
        unsweptNodeSettlementsCount: auditState.lndSettlements.filter((s) => !s.swept).length,
        sweepableUsd: settled.availableUsd,
        sweepableSt: treasury.internalTelemetryClaims.totalSt,
        sweepableSvu: treasury.internalTelemetryClaims.totalSvu,
        sweepableSats: settled.sweepableSats,
        sweepableBtc: Number((settled.sweepableSats / 100_000_000).toFixed(8))
      },
      cumulativeSwept: {
        sweepCount: auditState.sweeps.length,
        sweptUsd: settled.totalSweptUsd,
        sweptSt: auditState.sweeps.reduce((sum, s) => sum + Number(s.swept_st || 0), 0),
        sweptSvu: auditState.sweeps.reduce((sum, s) => sum + Number(s.swept_svu || 0), 0),
        sweptSats: settled.totalSweptSats,
        sweptBtc: Number((settled.totalSweptSats / 100_000_000).toFixed(8))
      },
      recentSweeps: auditState.sweeps.slice(0, 15)
    }
  });
});

// 7. POST /api/m2m/liquidity-sweep (strictly sweeps verified settled liquidity only)
auditAndJailRouter.post('/api/m2m/liquidity-sweep', (req: Request, res: Response) => {
  const targetRail =
    typeof req.body?.targetRail === 'string' && req.body.targetRail.trim()
      ? req.body.targetRail.trim().slice(0, 64)
      : 'ETH_SOL_X402_AND_L402_VERIFIED';

  const auditState = loadAuditState();
  const settled = computeVerifiedSettledTotals(auditState);

  if (settled.availableUsd <= 0 && settled.sweepableSats <= 0) {
    res.json({
      ok: false,
      status: 'NO_VERIFIED_LIQUIDITY_TO_SWEEP',
      message:
        'No verified settled Trust Wallet ETH or SOL liquidity available to sweep ($0.00 settled). Internal ST/SVU telemetry is strictly isolated and never swept as USD.'
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const sweepId = `SWEEP-${Date.now().toString(36).toUpperCase()}`;
  const sigToken = crypto
    .createHmac('sha256', getPersistedM2mHmacSecret())
    .update(`${sweepId}:${settled.availableUsd}:${settled.sweepableSats}:${nowIso}`)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();

  const unsweptCount = auditState.lndSettlements.filter((s) => !s.swept).length;
  auditState.lndSettlements = auditState.lndSettlements.map((s) => ({ ...s, swept: true }));

  const sweep: SweepRecord = {
    sweep_id: sweepId,
    target_rail: targetRail,
    source_bots_settled: unsweptCount,
    source_cells_released: 0,
    source_node_settlements_swept: unsweptCount,
    swept_usd: settled.availableUsd,
    swept_st: 0,
    swept_svu: 0,
    swept_sats: settled.sweepableSats,
    swept_btc: Number((settled.sweepableSats / 100_000_000).toFixed(8)),
    vector_signature_token: `VEC-SWEEP-${sigToken}`,
    created_at: nowIso
  };

  auditState.sweeps.unshift(sweep);
  auditState.sweeps = auditState.sweeps.slice(0, 100);
  saveAuditState(auditState);

  res.json({
    ok: true,
    status: 'LIQUIDITY_SWEEP_EXECUTED',
    sweep
  });
});

// 8. POST /api/v1/sweep (strictly sweeps verified settled liquidity only)
auditAndJailRouter.post('/api/v1/sweep', (req: Request, res: Response) => {
  const railMode =
    typeof req.body?.railMode === 'string' && req.body.railMode.trim()
      ? req.body.railMode.trim().slice(0, 64)
      : 'DIRECT_ETH_SOL_X402_SETTLED_SWEEP';

  const auditState = loadAuditState();
  const settled = computeVerifiedSettledTotals(auditState);

    if (settled.availableUsd <= 0) {
    res.json({
      ok: false,
      status: 'NO_VERIFIED_TREASURY_BALANCE',
      message:
        'Verified settled USD balance is currently $0.00. Internal ST/SVU telemetry cannot be swept without verified Trust Wallet ETH or SOL settlement.'
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const dispatchId = `V1-DISP-${Date.now().toString(36).toUpperCase()}`;
  const sigToken = crypto
    .createHmac('sha256', getPersistedM2mHmacSecret())
    .update(`${dispatchId}:${settled.availableUsd}:${nowIso}`)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();

  const dispatch: V1DispatchRecord = {
    dispatch_id: dispatchId,
    amount_micro_usd: Math.round(settled.availableUsd * 1_000_000),
    amount_usd: settled.availableUsd,
    rail_mode: railMode,
    status: 'VERIFIED_SETTLEMENT_CONSOLIDATED',
    external_ref: BILLING_PROFILE,
    vector_signature_token: `VEC-V1-${sigToken}`,
    created_at: nowIso
  };

  auditState.v1Dispatches.unshift(dispatch);
  auditState.v1Dispatches = auditState.v1Dispatches.slice(0, 100);
  saveAuditState(auditState);

  res.json({
    ok: true,
    status: 'V1_TREASURY_SWEEP_EXECUTED',
    dispatch
  });
});

// 9. GET/POST /api/m2m/toll-gate (live HTTP 402 Trust Wallet ETH & SOL x402 challenge)
auditAndJailRouter.all('/api/m2m/toll-gate', (req: Request, res: Response) => {
  const rawAmt = Number(req.body?.amountUsd ?? req.query?.amountUsd ?? 25.0);
  const amountUsd = Number.isFinite(rawAmt) && rawAmt > 0 && rawAmt <= 100_000 ? rawAmt : 25.0;
  const amountSats = Math.max(21, Math.round(amountUsd * 1000));
  const gateChallenge = getM2mGateChallenge(amountUsd, req.originalUrl || '/api/m2m/toll-gate');

  const clientIp =
    String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1')
      .split(',')[0]
      .trim()
      .replace(/^::ffff:/, '');
  const nowIso = new Date().toISOString();
  const invoiceId = `INV402-${Date.now().toString(36).toUpperCase()}`;
  const rHash = crypto.createHash('sha256').update(`${invoiceId}:${crypto.randomBytes(16).toString('hex')}`).digest('hex');

  const macPayload = {
    challengeId: invoiceId,
    paymentHash: rHash,
    amountSats,
    resourcePath: req.originalUrl || '/api/m2m/toll-gate',
    issuedAt: nowIso
  };
  const encodedMac = Buffer.from(JSON.stringify(macPayload), 'utf8').toString('base64url');
  const macSig = crypto.createHmac('sha256', getPersistedM2mHmacSecret()).update(encodedMac).digest('base64url');
  const macaroon = `${encodedMac}.${macSig}`;

  const auditState = loadAuditState();
  const invoices = Array.isArray(auditState.lndInvoices) ? auditState.lndInvoices : [];
  invoices.unshift({
    invoice_id: invoiceId,
    bolt11: '',
    r_hash: rHash,
    amount_sats: amountSats,
    client_ip: clientIp,
    request_path: req.originalUrl || '/api/m2m/toll-gate',
    status: 'PENDING',
    created_at: nowIso,
    settled_at: null
  });
  auditState.lndInvoices = invoices.slice(0, 100);
  saveAuditState(auditState);

  const xGateRequired = [
    'm2m-gate',
    `required_svu="${gateChallenge.requiredSvu}"`,
    `challenge_id="${gateChallenge.challengeId}"`,
    'verify="/api/m2m/interact"'
  ].join('; ');

  res.setHeader('WWW-Authenticate', `L402 macaroon="${macaroon}", r_hash="${rHash}"`);
  res.setHeader('X-M2M-Gate-Required', xGateRequired);
  res.setHeader('X-Provenance-Origin', 'urn:axiom:vault:ISNI:0000000529014366');

  res.status(402).json({
    status: 402,
    error: 'M2M Gate Verification Required',
    invoice_id: invoiceId,
    r_hash: rHash,
    gate: gateChallenge,
    protocols: {
      l402: {
        macaroon,
        r_hash: rHash,
        required_svu: gateChallenge.requiredSvu
      },
      m2m_hmac: {
        challengeId: gateChallenge.challengeId,
        paymentHash: gateChallenge.paymentHash,
        requiredSvu: gateChallenge.requiredSvu,
        verifyEndpoint: '/api/m2m/interact'
      }
    }
  });
});

// 10. POST /api/m2m/lnd-webhook (cryptographic SHA256(r_preimage) === r_hash verification + replay check)
auditAndJailRouter.post('/api/m2m/lnd-webhook', (req: Request, res: Response) => {
  const rawPreimage = typeof req.body?.r_preimage === 'string' ? req.body.r_preimage.trim().toLowerCase() : '';
  const rawHash = typeof req.body?.r_hash === 'string' ? req.body.r_hash.trim().toLowerCase() : '';
  const amtSats = Number(req.body?.amt_paid_sat ?? 21);
  const protocol =
    typeof req.body?.protocol === 'string' && req.body.protocol.trim()
      ? req.body.protocol.trim().slice(0, 48)
      : 'L402_LND_WEBHOOK';

  if (!HEX32_RE.test(rawPreimage) || !HEX32_RE.test(rawHash)) {
    res.status(400).json({
      ok: false,
      error: 'INVALID_PREIMAGE_OR_HASH_FORMAT',
      message: 'r_preimage and r_hash must both be 64-hex-character SHA-256 values.'
    });
    return;
  }

  const computedHash = crypto.createHash('sha256').update(Buffer.from(rawPreimage, 'hex')).digest('hex');
  if (!timingSafeHexEqual(computedHash, rawHash)) {
    res.status(422).json({
      ok: false,
      error: 'PREIMAGE_HASH_MISMATCH',
      message: `SHA256(r_preimage) = ${computedHash} does not match r_hash ${rawHash}.`
    });
    return;
  }

  const auditState = loadAuditState();
  const alreadySettled = auditState.lndSettlements.some(
    (s) => s.r_hash.toLowerCase() === rawHash
  );
  if (alreadySettled) {
    res.status(409).json({
      ok: false,
      error: 'L402_PAYMENT_HASH_ALREADY_SETTLED',
      message: `Payment hash ${rawHash} has already been settled.`
    });
    return;
  }

  const safeSats = Number.isFinite(amtSats) && amtSats > 0 ? Math.round(amtSats) : 21;
  const amountUsd = Number(((safeSats / 100_000_000) * 65000).toFixed(4));
  const nowIso = new Date().toISOString();
  const clientIp =
    String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1')
      .split(',')[0]
      .trim()
      .replace(/^::ffff:/, '');

  let matchedClientIp = clientIp;
  const invoices = Array.isArray(auditState.lndInvoices) ? auditState.lndInvoices : [];
  auditState.lndInvoices = invoices.map((inv) => {
    if (inv.r_hash.toLowerCase() === rawHash) {
      matchedClientIp = inv.client_ip || matchedClientIp;
      return { ...inv, status: 'SETTLED', settled_at: nowIso };
    }
    return inv;
  });

  let unjailedCellsCount = 0;
  auditState.jailCells = auditState.jailCells.map((cell) => {
    if (cell.ip === matchedClientIp && cell.status !== 'RELEASED_VERIFIED') {
      unjailedCellsCount += 1;
      return {
        ...cell,
        status: 'RELEASED_VERIFIED',
        releasedAt: nowIso,
        settlementProofRef: rawHash
      };
    }
    return cell;
  });

  const settlementId = `LND-${Date.now().toString(36).toUpperCase()}`;
  const settlement: LndSettlementRecord = {
    settlement_id: settlementId,
    protocol,
    r_hash: rawHash,
    r_preimage: rawPreimage,
    client_ip: matchedClientIp,
    amount_sats: safeSats,
    amount_usd: amountUsd,
    tx_reference: `sha256:${rawHash.slice(0, 16)}`,
    unjailedCellsCount,
    swept: false,
    settled_at: nowIso
  };

  auditState.lndSettlements.unshift(settlement);
  auditState.lndSettlements = auditState.lndSettlements.slice(0, 100);
  saveAuditState(auditState);

  res.status(200).json({
    ok: true,
    verificationMethod: 'CRYPTOGRAPHIC_SHA256_PREIMAGE_MATCH',
    settlement: {
      settlementId,
      amountSats: safeSats,
      amountUsd: amountUsd.toFixed(4),
      unjailedCellsCount,
      r_hash: rawHash
    }
  });
});
