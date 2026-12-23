import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  SecurityTokenPacket,
  UnpaidOriginBeacon,
  vectorizeIntellectualPropertyToST,
  vectorizeSeynaIntelToST,
  buildUnpaidBotOriginBeacon,
  quantizeVectorToInt8,
  dequantizeInt8ToFloat,
  isNovelSecurityIntel,
} from '../src/lib/securityTokenEngine';
import { resolveTrustWalletReceivers } from './m2mPaymentGate';


const DATA_DIR = path.resolve(process.cwd(), 'data');
const PACKETS_LEDGER_FILE = path.join(DATA_DIR, 'security_token_packets.json');
const DEFAULT_NOVELTY_CEILING = 0.94;

interface PersistedPacketRecord extends Omit<SecurityTokenPacket, 'embedding_vector'> {
  embedding_vector?: number[];
  embedding_int8: number[];
}

interface SecurityTokenLedgerState {
  packets: SecurityTokenPacket[];
  beacons: UnpaidOriginBeacon[];
  suppressedDuplicatesCount: number;
}

const VALID_MEDIA_TYPES = new Set([
  'VIDEO_MASTER',
  'AUDIO_STEM',
  'LYRIC_MANUSCRIPT',
  'PROVENANCE_LEDGER',
]);

const TRUST_WALLET_ETH_RECEIVER = resolveTrustWalletReceivers().ethAddressDisplay;
const TRUST_WALLET_SOL_RECEIVER = resolveTrustWalletReceivers().solAddress;

function hydratePacket(raw: any): SecurityTokenPacket | null {
  if (!raw || typeof raw !== 'object' || typeof raw.st_id !== 'string') return null;
  const int8Arr: number[] = Array.isArray(raw.embedding_int8)
    ? raw.embedding_int8.map(Number)
    : Array.isArray(raw.embedding_vector)
    ? Array.from(quantizeVectorToInt8(raw.embedding_vector.map(Number)))
    : [];
  const floatVec: number[] = Array.isArray(raw.embedding_vector) && raw.embedding_vector.length > 0
    ? raw.embedding_vector.map(Number)
    : dequantizeInt8ToFloat(int8Arr);

  const usdQuote = Number(raw.usd_quote ?? 0);
  return {
    ...(raw as SecurityTokenPacket),
    usd_quote: Number.isFinite(usdQuote) ? usdQuote : 0,
    embedding_vector: floatVec,
    embedding_int8: int8Arr,
  };
}

function dehydratePacketForDisk(packet: SecurityTokenPacket): PersistedPacketRecord {
  const int8Arr =
    Array.isArray(packet.embedding_int8) && packet.embedding_int8.length > 0
      ? packet.embedding_int8
      : Array.from(quantizeVectorToInt8(packet.embedding_vector || []));
  const { embedding_vector: _omitFloatArray, ...rest } = packet;
  return {
    ...rest,
    embedding_int8: int8Arr,
  };
}

function loadStLedger(): SecurityTokenLedgerState {
  try {
    if (fs.existsSync(PACKETS_LEDGER_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PACKETS_LEDGER_FILE, 'utf8'));
      const packets = Array.isArray(parsed?.packets)
        ? parsed.packets.map(hydratePacket).filter((p: SecurityTokenPacket | null): p is SecurityTokenPacket => Boolean(p))
        : [];
      return {
        packets,
        beacons: Array.isArray(parsed?.beacons) ? parsed.beacons : [],
        suppressedDuplicatesCount: Number(parsed?.suppressedDuplicatesCount ?? 0) || 0,
      };
    }
  } catch (err) {
    console.error('[SecurityTokenLedger] Read error:', err);
  }
  return { packets: [], beacons: [], suppressedDuplicatesCount: 0 };
}

function saveStLedger(state: SecurityTokenLedgerState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const diskPayload = {
      packets: state.packets.map(dehydratePacketForDisk),
      beacons: state.beacons,
      suppressedDuplicatesCount: state.suppressedDuplicatesCount,
    };
    const tmp = `${PACKETS_LEDGER_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(diskPayload, null, 2), 'utf8');
    fs.renameSync(tmp, PACKETS_LEDGER_FILE);
  } catch (err) {
    console.error('[SecurityTokenLedger] Write error:', err);
  }
}

export function recordSecurityTokenPacket(packet: SecurityTokenPacket): SecurityTokenLedgerState {
  const ledger = loadStLedger();
  const filtered = ledger.packets.filter((p) => p.st_id !== packet.st_id);
  filtered.unshift(packet);
  ledger.packets = filtered.slice(0, 250);
  saveStLedger(ledger);
  return ledger;
}

export function recordUnpaidBeacon(beacon: UnpaidOriginBeacon): SecurityTokenLedgerState {
  const ledger = loadStLedger();
  ledger.beacons.unshift(beacon);
  ledger.beacons = ledger.beacons.slice(0, 100);
  saveStLedger(ledger);
  return ledger;
}

export async function captureUnpaidBotVectorAndBeacon(params: {
  crawlerUserAgent: string;
  sourceIpOrAsn: string;
  targetPath: string;
  requestRatePerMin?: number;
  headersFingerprint?: string;
}): Promise<{
  intelPacket: SecurityTokenPacket;
  originBeacon: UnpaidOriginBeacon;
  minted: boolean;
  novelty: { isNovel: boolean; maxSimilarity: number };
}> {
  const candidatePacket = await vectorizeSeynaIntelToST({
    crawlerUserAgent: (params.crawlerUserAgent || 'UnknownBot').slice(0, 128),
    sourceIpOrAsn: (params.sourceIpOrAsn || 'UNKNOWN_ASN').slice(0, 64),
    targetPath: (params.targetPath || '/api/vector-gate').slice(0, 160),
    requestRatePerMin: Math.max(1, Number(params.requestRatePerMin ?? 12)),
    headersFingerprint: (params.headersFingerprint || 'minimal').slice(0, 256),
  });

  const ledger = loadStLedger();
  const existingIntelVectors = ledger.packets
    .filter((p) => p.st_class === 'SEYNA_SECURITY_INTEL')
    .map((p) => p.embedding_vector);
  const novelty = isNovelSecurityIntel(
    candidatePacket.embedding_vector,
    existingIntelVectors,
    DEFAULT_NOVELTY_CEILING
  );

  let minted = false;
  if (novelty.isNovel) {
    ledger.packets = [
      candidatePacket,
      ...ledger.packets.filter((p) => p.st_id !== candidatePacket.st_id),
    ].slice(0, 250);
    minted = true;
  } else {
    ledger.suppressedDuplicatesCount += 1;
  }

  const originBeacon = await buildUnpaidBotOriginBeacon({
    stPacket: candidatePacket,
    crawlerUserAgent: params.crawlerUserAgent || 'UnknownBot',
    ethReceiver: TRUST_WALLET_ETH_RECEIVER,
    solReceiver: TRUST_WALLET_SOL_RECEIVER,
  });

  ledger.beacons.unshift(originBeacon);
  ledger.beacons = ledger.beacons.slice(0, 100);
  saveStLedger(ledger);

  return { intelPacket: candidatePacket, originBeacon, minted, novelty };
}

function buildInventoryPayload(ledger: SecurityTokenLedgerState) {
  const ipPackets = ledger.packets.filter((p) => p.st_class === 'IP_ASSET_VECTOR');
  const intelPackets = ledger.packets.filter((p) => p.st_class === 'SEYNA_SECURITY_INTEL');

  const totalIpStWeight = ipPackets.reduce((sum, p) => sum + Number(p.st_unit_weight || 0), 0);
  const totalIntelStWeight = intelPackets.reduce((sum, p) => sum + Number(p.st_unit_weight || 0), 0);
  const totalQuotedUsd = Number(
    ledger.packets.reduce((sum, p) => sum + Number(p.usd_quote || 0), 0).toFixed(4)
  );
  const int8VectorCount = ledger.packets.filter(
    (p) => Array.isArray(p.embedding_int8) && p.embedding_int8.length > 0
  ).length;

  return {
    summary: {
      totalPackets: ledger.packets.length,
      ipVectorCount: ipPackets.length,
      seynaIntelCount: intelPackets.length,
      totalIpStWeight,
      totalIntelStWeight,
      totalStWeight: totalIpStWeight + totalIntelStWeight,
      totalQuotedUsd,
      beaconCount: ledger.beacons.length,
      int8VectorCount,
      noveltyGateCeiling: DEFAULT_NOVELTY_CEILING,
      suppressedDuplicatesCount: ledger.suppressedDuplicatesCount,
    },
    paymentRails: {
      mode: 'TRUST_WALLET_NATIVE_ETH_SOL',
      ethereumConfigured: true,
      ethereumReceiver: TRUST_WALLET_ETH_RECEIVER,
      solanaConfigured: true,
      solanaReceiver: TRUST_WALLET_SOL_RECEIVER,
      verifyEndpoint: '/api/payments/m2m/verify',
    },
    packets: ledger.packets.slice(0, 60),
    recentBeacons: ledger.beacons.slice(0, 25),
  };
}

export const securityTokenRouter = express.Router();

securityTokenRouter.get('/inventory', (_req: Request, res: Response) => {
  const ledger = loadStLedger();
  res.json(buildInventoryPayload(ledger));
});

securityTokenRouter.post('/vectorize-ip', async (req: Request, res: Response) => {
  try {
    const assetId = typeof req.body?.assetId === 'string' ? req.body.assetId.trim().slice(0, 96) : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
    const mediaTypeRaw = typeof req.body?.mediaType === 'string' ? req.body.mediaType.trim().toUpperCase() : '';
    const durationOrByteLength = Number(req.body?.durationOrByteLength);
    const ratePerStUsd =
      req.body?.ratePerStUsd !== undefined ? Number(req.body.ratePerStUsd) : undefined;
    const spectralFeatures = Array.isArray(req.body?.spectralOrProsodicFeatures)
      ? req.body.spectralOrProsodicFeatures.map(Number).filter(Number.isFinite).slice(0, 64)
      : undefined;

    if (!assetId || !title || !VALID_MEDIA_TYPES.has(mediaTypeRaw)) {
      res.status(400).json({
        error: 'INVALID_IP_VECTOR_INPUT',
        message: 'assetId, title, and valid mediaType (VIDEO_MASTER | AUDIO_STEM | LYRIC_MANUSCRIPT | PROVENANCE_LEDGER) are required.',
      });
      return;
    }
    if (!Number.isFinite(durationOrByteLength) || durationOrByteLength <= 0) {
      res.status(400).json({
        error: 'INVALID_ASSET_SIZE',
        message: 'durationOrByteLength must be a positive number.',
      });
      return;
    }
    if (ratePerStUsd !== undefined && (!Number.isFinite(ratePerStUsd) || ratePerStUsd <= 0 || ratePerStUsd > 100)) {
      res.status(400).json({ error: 'INVALID_ST_RATE', message: 'ratePerStUsd must be between 0 and 100.' });
      return;
    }

    const packet = await vectorizeIntellectualPropertyToST({
      assetId,
      title,
      mediaType: mediaTypeRaw as 'VIDEO_MASTER' | 'AUDIO_STEM' | 'LYRIC_MANUSCRIPT' | 'PROVENANCE_LEDGER',
      durationOrByteLength,
      spectralOrProsodicFeatures: spectralFeatures,
      ratePerStUsd,
    });

    const ledger = recordSecurityTokenPacket(packet);
    res.status(201).json({ ok: true, minted: true, packet, ...buildInventoryPayload(ledger) });
  } catch (err: any) {
    res.status(500).json({
      error: 'IP_VECTORIZATION_FAILED',
      message: err?.message || 'Failed to vectorize intellectual property packet.',
    });
  }
});

securityTokenRouter.post('/vectorize-intel', async (req: Request, res: Response) => {
  try {
    const crawlerUserAgent =
      typeof req.body?.crawlerUserAgent === 'string' ? req.body.crawlerUserAgent.trim().slice(0, 160) : '';
    const sourceIpOrAsn =
      typeof req.body?.sourceIpOrAsn === 'string' ? req.body.sourceIpOrAsn.trim().slice(0, 80) : '';
    const targetPath =
      typeof req.body?.targetPath === 'string' ? req.body.targetPath.trim().slice(0, 160) : '';
    const requestRatePerMin = Number(req.body?.requestRatePerMin ?? 0);
    const headersFingerprint =
      typeof req.body?.headersFingerprint === 'string'
        ? req.body.headersFingerprint.trim().slice(0, 256)
        : 'default-http-fingerprint';
    const ratePerStUsd =
      req.body?.ratePerStUsd !== undefined ? Number(req.body.ratePerStUsd) : undefined;
    const rawCeiling =
      req.body?.noveltyCeiling !== undefined ? Number(req.body.noveltyCeiling) : DEFAULT_NOVELTY_CEILING;
    const noveltyCeiling =
      Number.isFinite(rawCeiling) && rawCeiling > 0 && rawCeiling <= 1
        ? rawCeiling
        : DEFAULT_NOVELTY_CEILING;

    if (!crawlerUserAgent || !sourceIpOrAsn || !targetPath) {
      res.status(400).json({
        error: 'INVALID_INTEL_INPUT',
        message: 'crawlerUserAgent, sourceIpOrAsn, and targetPath are required.',
      });
      return;
    }
    if (!Number.isFinite(requestRatePerMin) || requestRatePerMin <= 0) {
      res.status(400).json({
        error: 'INVALID_RPM',
        message: 'requestRatePerMin must be > 0.',
      });
      return;
    }

    const packet = await vectorizeSeynaIntelToST({
      crawlerUserAgent,
      sourceIpOrAsn,
      targetPath,
      requestRatePerMin,
      headersFingerprint,
      ratePerStUsd,
    });

    const ledger = loadStLedger();
    const existingIntelVectors = ledger.packets
      .filter((p) => p.st_class === 'SEYNA_SECURITY_INTEL')
      .map((p) => p.embedding_vector);
    const novelty = isNovelSecurityIntel(packet.embedding_vector, existingIntelVectors, noveltyCeiling);

    if (!novelty.isNovel) {
      ledger.suppressedDuplicatesCount += 1;
      saveStLedger(ledger);
      res.status(200).json({
        ok: true,
        minted: false,
        novelty,
        packet,
        ...buildInventoryPayload(ledger),
      });
      return;
    }

    ledger.packets = [packet, ...ledger.packets.filter((p) => p.st_id !== packet.st_id)].slice(0, 250);
    saveStLedger(ledger);
    res.status(201).json({
      ok: true,
      minted: true,
      novelty,
      packet,
      ...buildInventoryPayload(ledger),
    });
  } catch (err: any) {
    res.status(500).json({
      error: 'INTEL_VECTORIZATION_FAILED',
      message: err?.message || 'Failed to vectorize Seyna security telemetry.',
    });
  }
});

securityTokenRouter.post('/unpaid-beacon', async (req: Request, res: Response) => {
  try {
    const stId = typeof req.body?.stId === 'string' ? req.body.stId.trim() : '';
    const crawlerUserAgent =
      typeof req.body?.crawlerUserAgent === 'string' && req.body.crawlerUserAgent.trim()
        ? req.body.crawlerUserAgent.trim().slice(0, 160)
        : String(req.headers['user-agent'] || 'AutonomousScraper/1.0').slice(0, 160);

    const ledger = loadStLedger();
    let packet = stId ? ledger.packets.find((p) => p.st_id === stId) : ledger.packets[0];

    if (!packet) {
      packet = await vectorizeIntellectualPropertyToST({
        assetId: 'CBEYJ2589683',
        title: 'Master Audio Vector Exhibit (CBEYJ2589683)',
        mediaType: 'AUDIO_STEM',
        durationOrByteLength: 48_000,
      });
      recordSecurityTokenPacket(packet);
    }

    const beacon = await buildUnpaidBotOriginBeacon({
      stPacket: packet,
      crawlerUserAgent,
      ethReceiver: TRUST_WALLET_ETH_RECEIVER,
      solReceiver: TRUST_WALLET_SOL_RECEIVER,
    });

    const updated = recordUnpaidBeacon(beacon);
    const previewMode = req.query?.preview === 'true' || req.body?.preview === true;
    res.status(previewMode ? 200 : 402).json({
      ok: true,
      packet,
      beacon,
      ...buildInventoryPayload(updated),
    });
  } catch (err: any) {
    res.status(500).json({
      error: 'BEACON_BUILD_FAILED',
      message: err?.message || 'Failed to generate origin provenance beacon.',
    });
  }
});
