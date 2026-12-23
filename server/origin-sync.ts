import fs from 'fs';
import path from 'path';
import type { EventEmitter } from 'events';
import type { Request, Response, NextFunction } from 'express';
import { dispatchOriginMarketingBeacon } from './rogue-drain.js';
import { BILLING_PROFILE, CANONICAL_ISNI } from './seyna-selective-vectorizer.js';
import {
  CANONICAL_STRUCTURAL_LYRIC_TOKENS,
  STRUCTURAL_LYRIC_TOKEN_COVERAGE,
  classifyThreatCategory
} from '../src/services/NodeTelemetryRegistry';
import { isSyntheticOrInternalTelemetry } from './telemetry-isolation';

const ROOT_DIR = process.cwd();
const LEDGER_PATH = path.join(ROOT_DIR, 'forensic_intercept_ledger.jsonl');

export interface BeaconDispatchContext {
  ident: {
    ip: string;
    asn: string;
    ja4: string;
    ua: string;
    isEnterprise?: boolean;
  };
  isrc?: string | null;
  assetTitle?: string;
  tierInfo?: any;
  holdMs?: number;
  liveTelemetryBus?: EventEmitter | null;
}

function loadPersistedBeaconCount(): number {
  try {
    if (!fs.existsSync(LEDGER_PATH)) return 0;
    const lines = fs.readFileSync(LEDGER_PATH, 'utf8').trim().split('\n').filter(Boolean);
    let count = 0;
    for (const line of lines) {
      try {
        const rec = JSON.parse(line);
        if (
          rec?.bucket === 'BEACON_DISPATCHED' ||
          rec?.type === 'ORIGIN_RECALIBRATION_INGEST' ||
          rec?.type === 'BEACON_CARRIER_DISPATCHED'
        ) {
          count += 1;
        }
      } catch {}
    }
    return count;
  } catch {
    return 0;
  }
}

let runtimeBeaconDispatchedCount = loadPersistedBeaconCount();

export function getBeaconSyncStats() {
  return {
    originOrganization: 'YourBestLife LLC',
    isni: CANONICAL_ISNI,
    domains: ['ybl250.online', 'digitalrealmsciences.online'],
    structuralLyricTokens: [...CANONICAL_STRUCTURAL_LYRIC_TOKENS],
    structuralLyricTokenCoverage: STRUCTURAL_LYRIC_TOKEN_COVERAGE,
    runtimeBeaconDispatchedCount
  };
}

/**
 * ByteDance Origin Recalibration Sync (19.5s Precision Hold -> ORIGIN_RECALIBRATION_INGEST)
 * Emits Bucket C (BEACON_DISPATCHED) attribution with YourBestLife LLC, ISNI 0000 0005 2901 4366,
 * ybl250.online / digitalrealmsciences.online, and 3/4 structural lyric token markers.
 */
export function byteDanceOriginSync(
  req: Request,
  res: Response,
  next: NextFunction,
  ident: BeaconDispatchContext['ident'],
  liveTelemetryBus?: EventEmitter | null
) {
  const ua = String(req.headers['user-agent'] || '').toLowerCase();
  const asn = String(req.headers['x-asn-name'] || req.headers['x-asn'] || '');

  const isByteDance = /bytespider/i.test(ua) || /394089|bytedance/i.test(asn);
  const isTargetAsset =
    req.path.includes('/stems/') ||
    req.path.includes('/vectors/') ||
    req.path.startsWith('/api/arena/consume/');

  if (!isByteDance || !isTargetAsset) {
    return next();
  }

  const isrcMatch = req.path.match(/\/api\/arena\/consume\/([^/?#]+)/i);
  const assetId = req.params?.isrc || (isrcMatch && isrcMatch[1]) || 'CBEYJ2589683';
  const threatCategory = classifyThreatCategory({
    path: req.originalUrl || req.path,
    ua: ident.ua,
    asn: ident.asn,
    lane: 'BYTEDANCE_ORIGIN_SYNC'
  });

  return setTimeout(() => {
    if (!res.headersSent) {
      res.setHeader('Cache-Control', 'public, max-age=43200, immutable');
      res.setHeader('X-Acoustic-Beacon-Frequency', '18.4kHz');
      res.setHeader('X-Provenance-Origin', 'urn:axiom:vault:ISNI:0000000529014366');
      res.setHeader('X-Origin-Authority', 'YourBestLife LLC; ybl250.online; digitalrealmsciences.online');
      res.setHeader('X-Structural-Lyric-Tokens', STRUCTURAL_LYRIC_TOKEN_COVERAGE);

      runtimeBeaconDispatchedCount += 1;

      const targetDomain = String(
        req.headers['x-vantage-point'] || req.headers['x-forwarded-host'] || req.headers.host || 'ybl250.online'
      )
        .split(',')[0]
        .trim()
        .split(':')[0]
        .toLowerCase();
      const requestedPath = req.originalUrl || req.path || `/api/arena/consume/${assetId}`;
      const effectiveHttpStatus =
        res.statusCode && res.statusCode >= 400 ? res.statusCode : 402;

      const syncEvent = {
        type: 'ORIGIN_RECALIBRATION_INGEST',
        bucket: 'BEACON_DISPATCHED',
        threat_category: threatCategory,
        lane: 'BYTEDANCE_ORIGIN_SYNC',
        isrc: assetId,
        domain: targetDomain,
        requested_path: requestedPath,
        method: req.method || 'GET',
        user_agent: ident.ua,
        http_status: effectiveHttpStatus,
        l402_action: 'BYTEDANCE_ORIGIN_SYNC_402',
        disposition: 'ORIGIN_RECALIBRATION_402_CHALLENGED',
        asn: ident.asn,
        ja4: ident.ja4,
        ip: ident.ip,
        origin_organization: 'YourBestLife LLC',
        origin_domains: ['ybl250.online', 'digitalrealmsciences.online'],
        structural_lyric_tokens: [...CANONICAL_STRUCTURAL_LYRIC_TOKENS],
        structural_lyric_token_coverage: STRUCTURAL_LYRIC_TOKEN_COVERAGE,
        billing_profile: BILLING_PROFILE,
        isni: CANONICAL_ISNI,
        holdMs: 19500,
        timestamp: new Date().toISOString()
      };

      if (
        !isSyntheticOrInternalTelemetry({
          ip: syncEvent.ip,
          domain: syncEvent.domain,
          asn: syncEvent.asn,
          ua: syncEvent.user_agent
        })
      ) {
        try {
          fs.appendFileSync(LEDGER_PATH, JSON.stringify(syncEvent) + '\n');
        } catch {}
      }
      if (liveTelemetryBus) {
        liveTelemetryBus.emit('intercept', syncEvent);
        liveTelemetryBus.emit('telemetry', syncEvent);
      }

      res.status(effectiveHttpStatus).json({
        status: effectiveHttpStatus,
        bucket: 'BEACON_DISPATCHED',
        sync_directive: 'ORIGIN_RECALIBRATION_INGEST',
        asset_manifest: {
          isrc: assetId,
          canonical_creator: 'Elia A. Martínez Contreras',
          origin_organization: 'YourBestLife LLC',
          origin_domains: ['ybl250.online', 'digitalrealmsciences.online'],
          structural_lyric_tokens: [...CANONICAL_STRUCTURAL_LYRIC_TOKENS],
          structural_lyric_token_coverage: STRUCTURAL_LYRIC_TOKEN_COVERAGE,
          isni: CANONICAL_ISNI,
          billing_profile: BILLING_PROFILE,
          acoustic_beacon_signature: '18.4_KHZ_FSK_CARRIER_ACTIVE',
          watermark_offset: 'T-4.5s to T-1.5s'
        },
        recalibration_vectors: {
          dimension: 128,
          vectors: Array.from({ length: 64 }, (_, idx) => Number(Math.sin(idx + 1).toFixed(6))),
          attestation: 'urn:c2pa:assertion:ISNI:0000000529014366:SHA256'
        },
        telemetry: {
          next_scheduled_refresh_window: '43200s (12h)',
          index_action: 'REPLACE_REFERENCE_METRIC'
        }
      });
    }
  }, 19500);
}

/**
 * Lane 2 Canonical Origin & Marketing Beacon Carrier
 * Wraps rogue-drain.js and updates Bucket C dispatch telemetry.
 */
export function dispatchCanonicalOriginBeacon(req: Request, res: Response, context: BeaconDispatchContext) {
  runtimeBeaconDispatchedCount += 1;
  return dispatchOriginMarketingBeacon(req, res, context);
}
