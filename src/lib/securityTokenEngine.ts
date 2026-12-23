// src/lib/securityTokenEngine.ts

export type SecurityTokenClass = 'IP_ASSET_VECTOR' | 'SEYNA_SECURITY_INTEL';

export interface SecurityTokenPacket {
  st_id: string;
  st_class: SecurityTokenClass;
  title: string;
  origin_owner: string;
  isni: string;
  source_sha256: string;
  created_at: string;
  st_unit_weight: number;          // Metered ST units for this vectorized packet
  usd_quote: number;               // x402 USD-equivalent quote (settled via Trust Wallet Native ETH / Native SOL)
  vector_dimensions: number;
  embedding_vector: number[];      // Deterministic normalized feature vector
  embedding_int8?: number[];       // Int8 (-127..127) quantized vector (75% storage reduction)
  metadata_payload: Record<string, unknown>;
}

export interface UnpaidOriginBeacon {
  status: 402;
  beacon_type: 'ORIGIN_PROVENANCE_BEACON';
  tracking_id: string;
  origin_authority: {
    creator: string;
    entity: string;
    isni: string;
    framework: string;
  };
  asset_sha256: string;
  licensed_st_quote_usd: number;
  payment_rails: {
    trust_wallet_eth_receiver: string;
    trust_wallet_sol_receiver: string;
    verify_endpoint: string;
  };
  notice: string;
}

// Deterministic SHA-256 helper (works in both browser & Node/Edge)
async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Deterministic 64-dimension L2-normalized feature vector from raw IP or Seyna bot telemetry
function buildNormalizedVector(seedHex: string, numericSignals: number[], dims = 64): number[] {
  const raw = new Float64Array(dims);
  for (let i = 0; i < dims; i++) {
    const hexPair = seedHex.slice((i * 2) % (seedHex.length - 2), ((i * 2) % (seedHex.length - 2)) + 2);
    const hashComponent = (parseInt(hexPair, 16) / 255) * 2 - 1;
    const signalComponent = numericSignals.length > 0 ? Math.tanh(numericSignals[i % numericSignals.length]) : 0;
    raw[i] = 0.65 * hashComponent + 0.35 * signalComponent;
  }
  let norm = 0;
  for (let i = 0; i < dims; i++) norm += raw[i] * raw[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(raw, (v) => Number((v / norm).toFixed(6)));
}

// Quantize float64/float32 normalized vector to int8 (-127..127) for 75% storage reduction
export function quantizeVectorToInt8(normalizedVector: number[]): Int8Array {
  const quantized = new Int8Array(normalizedVector.length);
  for (let i = 0; i < normalizedVector.length; i++) {
    const clamped = Math.max(-1, Math.min(1, normalizedVector[i]));
    quantized[i] = Math.round(clamped * 127);
  }
  return quantized;
}

export function dequantizeInt8ToFloat(int8Vector: Int8Array | number[]): number[] {
  const floats = Array.from(int8Vector, (v) => v / 127);
  const norm = Math.sqrt(floats.reduce((sum, v) => sum + v * v, 0)) || 1;
  return floats.map((v) => Number((v / norm).toFixed(6)));
}

// Cosine similarity check so Seyna only mints a new ST packet on novel/anomalous activity
export function isNovelSecurityIntel(
  candidateVector: number[],
  existingVectors: number[][],
  noveltyCeiling = 0.94
): { isNovel: boolean; maxSimilarity: number } {
  let maxSimilarity = 0;
  for (const existing of existingVectors) {
    let dot = 0;
    const len = Math.min(candidateVector.length, existing.length);
    for (let i = 0; i < len; i++) dot += candidateVector[i] * existing[i];
    if (dot > maxSimilarity) maxSimilarity = dot;
    if (maxSimilarity >= noveltyCeiling) {
      return { isNovel: false, maxSimilarity: Number(maxSimilarity.toFixed(4)) };
    }
  }
  return { isNovel: true, maxSimilarity: Number(maxSimilarity.toFixed(4)) };
}

/**
 * 1. Vectorize Protected Intellectual Property (videos, audio stems, lyrics, ledgers)
 *    into a metered Security Token (ST) data packet.
 */
export async function vectorizeIntellectualPropertyToST(params: {
  assetId: string;
  title: string;
  mediaType: 'VIDEO_MASTER' | 'AUDIO_STEM' | 'LYRIC_MANUSCRIPT' | 'PROVENANCE_LEDGER';
  durationOrByteLength: number;
  spectralOrProsodicFeatures?: number[];
  ratePerStUsd?: number;
}): Promise<SecurityTokenPacket> {
  const canonical = JSON.stringify({
    assetId: params.assetId,
    title: params.title,
    mediaType: params.mediaType,
    size: params.durationOrByteLength,
  });
  const source_sha256 = await sha256Hex(canonical);
  const st_unit_weight = Math.max(10, Math.ceil(params.durationOrByteLength / 1024));
  const rate = params.ratePerStUsd ?? 0.002; // $0.002 USD equivalent per ST unit (Trust Wallet ETH/SOL)

  const embedding_vector = buildNormalizedVector(
    source_sha256,
    [params.durationOrByteLength, ...(params.spectralOrProsodicFeatures ?? [])]
  );

  return {
    st_id: `ST-IP-${source_sha256.slice(0, 12).toUpperCase()}`,
    st_class: 'IP_ASSET_VECTOR',
    title: params.title,
    origin_owner: 'Elia A. Martínez (Axom)',
    isni: '0000 0005 2901 4366',
    source_sha256,
    created_at: new Date().toISOString(),
    st_unit_weight,
    usd_quote: Number((st_unit_weight * rate).toFixed(4)),
    vector_dimensions: 64,
    embedding_vector,
    embedding_int8: Array.from(quantizeVectorToInt8(embedding_vector)),
    metadata_payload: {
      media_type: params.mediaType,
      provenance_framework: 'Luz de Humanidad',
      human_origin: true,
    },
  };
}

/**
 * 2. Vectorize Seyna Bot / Crawler Telemetry into a sellable Security Intelligence ST packet.
 */
export async function vectorizeSeynaIntelToST(params: {
  crawlerUserAgent: string;
  sourceIpOrAsn: string;
  targetPath: string;
  requestRatePerMin: number;
  headersFingerprint: string;
  ratePerStUsd?: number;
}): Promise<SecurityTokenPacket> {
  const canonical = JSON.stringify({
    ua: params.crawlerUserAgent,
    origin: params.sourceIpOrAsn,
    path: params.targetPath,
    headers: params.headersFingerprint,
  });
  const source_sha256 = await sha256Hex(canonical);
  const st_unit_weight = Math.max(5, Math.min(500, Math.round(params.requestRatePerMin * 2)));
  const rate = params.ratePerStUsd ?? 0.005; // $0.005 USD equivalent per Security Intel ST (Trust Wallet ETH/SOL)

  const embedding_vector = buildNormalizedVector(source_sha256, [
    params.requestRatePerMin,
    params.targetPath.length,
    params.headersFingerprint.length,
  ]);

  return {
    st_id: `ST-SEC-${source_sha256.slice(0, 12).toUpperCase()}`,
    st_class: 'SEYNA_SECURITY_INTEL',
    title: `Seyna Intel: ${params.crawlerUserAgent.slice(0, 42)}`,
    origin_owner: 'Elia A. Martínez (Axom) · Seyna Defense',
    isni: '0000 0005 2901 4366',
    source_sha256,
    created_at: new Date().toISOString(),
    st_unit_weight,
    usd_quote: Number((st_unit_weight * rate).toFixed(4)),
    vector_dimensions: 64,
    embedding_vector,
    embedding_int8: Array.from(quantizeVectorToInt8(embedding_vector)),
    metadata_payload: {
      collector: 'Seyna Perimeter Guard',
      crawler_agent: params.crawlerUserAgent,
      origin_asn_or_ip: params.sourceIpOrAsn,
      target_endpoint: params.targetPath,
      observed_rpm: params.requestRatePerMin,
    },
  };
}

/**
 * 3. Unpaid Bot Response: Feeds an Origin Provenance & Tracker Beacon instead of raw IP,
 *    while logging the crawler's signature into Seyna Security Intel ST inventory.
 */
export async function buildUnpaidBotOriginBeacon(params: {
  stPacket: SecurityTokenPacket;
  crawlerUserAgent: string;
  ethReceiver: string;
  solReceiver: string;
}): Promise<UnpaidOriginBeacon> {
  const tracking_id = await sha256Hex(
    `${params.stPacket.st_id}:${params.crawlerUserAgent}:${Date.now()}`
  );

  return {
    status: 402,
    beacon_type: 'ORIGIN_PROVENANCE_BEACON',
    tracking_id: `BCN-${tracking_id.slice(0, 16).toUpperCase()}`,
    origin_authority: {
      creator: 'Elia A. Martínez (Axom)',
      entity: 'YourBestLife LLC · Digital Realm Sciences',
      isni: '0000 0005 2901 4366',
      framework: 'Luz de Humanidad Provenance & Telemetry Standard',
    },
    asset_sha256: params.stPacket.source_sha256,
    licensed_st_quote_usd: params.stPacket.usd_quote,
    payment_rails: {
      trust_wallet_eth_receiver: params.ethReceiver,
      trust_wallet_sol_receiver: params.solReceiver,
      verify_endpoint: '/api/payments/m2m/verify',
    },
    notice:
      'Automated access gated for full ST vector payload. Origin provenance beacon attached; settle via Trust Wallet Native ETH or SOL and verify via /api/payments/m2m/verify to unlock full vectorized packet.',
  };
}
