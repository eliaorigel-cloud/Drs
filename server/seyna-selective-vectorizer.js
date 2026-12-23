const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const FORENSIC_LEDGER_PATH = path.join(ROOT_DIR, 'forensic_intercept_ledger.jsonl');
const JAIL_STATE_PATH = path.join(ROOT_DIR, 'data', 'm2m_audit_state.json');

const BILLING_PROFILE = '1892-3295-4972';
const CANONICAL_ISNI = '0000 0005 2901 4366';

// Lightweight novelty gate cache of recent 64-D quantized vectors in memory
const recentIntelVectors = [];
const NOVELTY_CEILING = 0.94;

function build64DimVector(seedInput, numericSignals = []) {
  const hashHex = crypto.createHash('sha256').update(String(seedInput)).digest('hex');
  const dims = 64;
  const raw = new Float64Array(dims);
  for (let i = 0; i < dims; i++) {
    const hexPair = hashHex.slice((i * 2) % (hashHex.length - 2), ((i * 2) % (hashHex.length - 2)) + 2);
    const hashComp = (parseInt(hexPair, 16) / 255) * 2 - 1;
    const sigComp = numericSignals.length > 0 ? Math.tanh(Number(numericSignals[i % numericSignals.length]) || 0) : 0;
    raw[i] = 0.65 * hashComp + 0.35 * sigComp;
  }
  let norm = 0;
  for (let i = 0; i < dims; i++) norm += raw[i] * raw[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(raw, (v) => Number((v / norm).toFixed(6)));
}

function quantizeInt8(vec) {
  return vec.map((v) => Math.round(Math.max(-1, Math.min(1, v)) * 127));
}

function checkNovelty(vec) {
  let maxSimilarity = 0;
  for (const prev of recentIntelVectors) {
    let dot = 0;
    for (let i = 0; i < Math.min(vec.length, prev.length); i++) {
      dot += vec[i] * prev[i];
    }
    if (dot > maxSimilarity) maxSimilarity = dot;
    if (maxSimilarity >= NOVELTY_CEILING) {
      return { isNovel: false, maxSimilarity: Number(maxSimilarity.toFixed(4)) };
    }
  }
  return { isNovel: true, maxSimilarity: Number(maxSimilarity.toFixed(4)) };
}

function appendForensicRecord(record) {
  try {
    fs.appendFileSync(FORENSIC_LEDGER_PATH, JSON.stringify(record) + '\n', 'utf8');
  } catch (err) {
    console.error('[SeynaSelectiveVectorizer] Ledger append error:', err && err.message ? err.message : err);
  }
}

function upsertContainmentCell(cellPayload) {
  try {
    const dataDir = path.dirname(JAIL_STATE_PATH);
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    let state = { jailCells: [], sweeps: [], v1Dispatches: [], lndSettlements: [] };
    if (fs.existsSync(JAIL_STATE_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(JAIL_STATE_PATH, 'utf8'));
        state = {
          jailCells: Array.isArray(parsed.jailCells) ? parsed.jailCells : [],
          sweeps: Array.isArray(parsed.sweeps) ? parsed.sweeps : [],
          v1Dispatches: Array.isArray(parsed.v1Dispatches) ? parsed.v1Dispatches : [],
          lndSettlements: Array.isArray(parsed.lndSettlements) ? parsed.lndSettlements : []
        };
      } catch {}
    }

    const existingIdx = state.jailCells.findIndex((c) => c.ip === cellPayload.ip);
    if (existingIdx !== -1) {
      const existing = state.jailCells[existingIdx];
      state.jailCells[existingIdx] = {
        ...existing,
        hitCount: Number(existing.hitCount || 1) + 1,
        bailRequiredSt: Number(existing.bailRequiredSt || 0) + Number(cellPayload.bailRequiredSt || 45),
        lastSeenAt: cellPayload.containedAt,
        userAgent: cellPayload.userAgent,
        classificationFlag: cellPayload.classificationFlag || existing.classificationFlag,
        status: existing.status === 'RELEASED_VERIFIED' ? 'CONTAINED_M2M_402' : existing.status
      };
    } else {
      state.jailCells.unshift(cellPayload);
      state.jailCells = state.jailCells.slice(0, 200);
    }

    const tmp = `${JAIL_STATE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, JAIL_STATE_PATH);
  } catch (err) {
    console.error('[SeynaSelectiveVectorizer] Jail upsert error:', err && err.message ? err.message : err);
  }
}

const CATEGORY_BENCHMARK_RATES_PER_MIN = {
  DISRUPTION_IDENTITY_CUT: 300.0,
  UMBILICAL_CORDS: 125.5,
  TRACKING_VECTORS: 85.0,
  TRACKING_WORKERS: 45.0
};

function classifyRecordThreatCategory({ reqPath = '', ua = '', asn = '', classificationFlag = '' }) {
  const combined = `${reqPath} ${ua} ${asn} ${classificationFlag || ''}`.toLowerCase();
  if (
    combined.includes('spoof') ||
    combined.includes('blacklist') ||
    combined.includes('laovejanegra886') ||
    combined.includes('.env') ||
    combined.includes('wp-admin') ||
    combined.includes('impersonator')
  ) {
    return 'DISRUPTION_IDENTITY_CUT';
  }
  if (
    combined.includes('/stems/') ||
    combined.includes('/audio/') ||
    combined.includes('umbilical') ||
    combined.includes('bytespider') ||
    combined.includes('394089') ||
    combined.includes('138699')
  ) {
    return 'UMBILICAL_CORDS';
  }
  if (
    combined.includes('/vectors/') ||
    combined.includes('/api/arena/consume') ||
    combined.includes('gptbot') ||
    combined.includes('claudebot') ||
    combined.includes('anthropic') ||
    combined.includes('openai')
  ) {
    return 'TRACKING_VECTORS';
  }
  return 'TRACKING_WORKERS';
}

/**
 * Records an unpaid Lane 1 / high-value probe as a vectorized pending settlement accrual
 * without crediting settled USD balances.
 */
function recordPendingSettlementAccrual(params = {}) {
  const {
    ip = '0.0.0.0',
    asn = 'UNKNOWN_ASN',
    ja4 = 'unknown_ja4',
    ua = 'AutonomousAgent/1.0',
    reqPath = '/',
    isrc = null,
    demandedTollUsd = 2500.0,
    tierLabel = 'TIER_2_CLASSIFIED_COMMERCIAL_AI_ASN',
    classificationFlag = null,
    stepIndex = 1
  } = params;

  const nowIso = new Date().toISOString();
  const vectorSeed = `${ip}|${asn}|${ja4}|${reqPath}|${ua}`;
  const vec = build64DimVector(vectorSeed, [demandedTollUsd, stepIndex, ua.length]);
  const novelty = checkNovelty(vec);
  if (novelty.isNovel) {
    recentIntelVectors.unshift(vec);
    if (recentIntelVectors.length > 100) recentIntelVectors.pop();
  }

  const stEquivalent = Math.max(45, Math.round(Number(demandedTollUsd) * 20));
  const threatCategory = classifyRecordThreatCategory({ reqPath, ua, asn, classificationFlag });
  const burnPerMinUsd = CATEGORY_BENCHMARK_RATES_PER_MIN[threatCategory] || 45.0;
  const burnPerHourUsd = Number((burnPerMinUsd * 60).toFixed(2));
  const vectorId = `VEC-${crypto.createHash('sha256').update(`${vectorSeed}:${nowIso}`).digest('hex').slice(0, 12).toUpperCase()}`;
  const cellId = `CELL-${crypto.createHash('md5').update(ip).digest('hex').slice(0, 8).toUpperCase()}`;

  const ledgerRecord = {
    event_id: `accrual_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: nowIso,
    type: 'M2M_PENDING_ACCRUAL',
    bucket: 'SECURITY_INTEL_ST',
    threat_category: threatCategory,
    lane: 'LANE_1_ENTERPRISE_COMPLIANCE',
    accrual_status: 'VECTOR_LOCKED_PENDING_SETTLEMENT',
    liability_status: 'LIABILITY_ACCRUED_UNPAID',
    billing_profile: BILLING_PROFILE,
    isni: CANONICAL_ISNI,
    client_ip: ip,
    origin_asn: asn,
    fingerprint_ja4: ja4,
    user_agent: ua,
    requested_path: reqPath,
    isrc,
    tier: tierLabel,
    classification_flag: classificationFlag || (novelty.isNovel ? 'NOVEL_THREAT_VECTOR' : 'RECURRING_THREAT_VECTOR'),
    http_status: 402,
    demanded_toll_usd: Number(demandedTollUsd),
    st_accrued: stEquivalent,
    scanner_burn_benchmark: {
      bucket: 'SCANNER_BURN_BENCHMARK',
      per_min_usd: burnPerMinUsd,
      per_hr_usd: burnPerHourUsd,
      is_cash: false
    },
    novelty,
    vector_id: vectorId,
    embedding_int8_preview: quantizeInt8(vec).slice(0, 12)
  };

  appendForensicRecord(ledgerRecord);
  upsertContainmentCell({
    cellId,
    ip,
    userAgent: ua,
    asn,
    hitCount: 1,
    bailRequiredSt: Math.min(stEquivalent, 500),
    status: 'CONTAINED_M2M_402',
    classificationFlag: ledgerRecord.classification_flag,
    billingProfile: BILLING_PROFILE,
    isni: CANONICAL_ISNI,
    containedAt: nowIso,
    lastSeenAt: nowIso
  });

  return ledgerRecord;
}

module.exports = {
  BILLING_PROFILE,
  CANONICAL_ISNI,
  recordPendingSettlementAccrual,
  build64DimVector,
  quantizeInt8,
  checkNovelty
};
