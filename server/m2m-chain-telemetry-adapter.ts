import express, { Request, Response } from 'express';
import crypto from 'crypto';

/**
 * M2M DISCOVERY & GAS-BUDGET TELEMETRY ADAPTER (READ-ONLY)
 *
 * Analyzes M2M bot gas budgets, priority-fee bidding patterns, and target contract/program
 * endpoints across:
 *   - Ethereum: bigquery-public-data.goog_blockchain_ethereum_mainnet_us
 *   - Solana:   bigquery-public-data.crypto_solana_mainnet_us
 *
 * Strict Guardrails:
 *   1. Mandatory block_timestamp partition pruning on every BigQuery SQL query (1–6 hour default window).
 *   2. Explicit column lists only (never SELECT *).
 *   3. Ethereum hex addresses always wrapped in LOWER(); Solana Base58 addresses/program IDs NEVER wrapped in LOWER().
 *   4. Zero personal wallet recovery or portfolio tracking clutter.
 */

export const ETH_BIGQUERY_DATASET = 'bigquery-public-data.goog_blockchain_ethereum_mainnet_us';
export const SOL_BIGQUERY_DATASET = 'bigquery-public-data.crypto_solana_mainnet_us';

const BIGQUERY_API_HOST = 'https://bigquery.googleapis.com';
const ETH_PUBLIC_HEAD_RPC = 'https://ethereum-rpc.publicnode.com';
const SOL_PUBLIC_HEAD_RPC = 'https://api.mainnet-beta.solana.com';

export const ALLOWLISTED_M2M_HANDOFF_DOMAINS = [
  'ybl250.online',
  'digitalrealmsciences.online',
  'yourbestlife250.com',
  'drsdairfna.online',
  'federalnationalassets.com'
] as const;

export interface RawChainM2mSignal {
  chain: 'ethereum' | 'solana';
  sourceMode: 'BIGQUERY_READONLY' | 'PUBLIC_HEAD_TELEMETRY';
  executionType: 'CONTRACT_TO_CONTRACT_TRACE' | 'PROGRAM_TO_PROGRAM_CPI';
  callerRef: string;
  calleeRef: string;
  frequencyBurst: number;
  computeIntensity: number;
  priorityFeeIndicator: string;
  estimatedGasBudgetNative: string;
  blockNumberOrSlot: number;
  blockTimestamp: string;
}

export interface NativeGameM2mTarget {
  id: string;
  timestamp: string;
  isoTimestamp: string;
  ip: string;
  domain: string;
  org: string;
  asn: string;
  country: string;
  city: string;
  path: string;
  method: string;
  ua: string;
  category: 'Commercial AI Agent' | 'Rogue Scraper' | 'ByteDance / Spider' | 'Automated Crawler';
  isTarget: true;
  status: 402;
  tollTriggered: true;
  requiredSvu: number;
  minedSvu: number;
  isCanaryHit: boolean;
  disposition: string;
  fingerprintJa4: string;
  chainTelemetry: {
    chain: 'ethereum' | 'solana';
    dataset: string;
    sourceMode: 'BIGQUERY_READONLY' | 'PUBLIC_HEAD_TELEMETRY';
    executionType: 'CONTRACT_TO_CONTRACT_TRACE' | 'PROGRAM_TO_PROGRAM_CPI';
    frequencyBurst: number;
    computeIntensity: number;
    priorityFeeIndicator: string;
    estimatedGasBudgetNative: string;
    blockNumberOrSlot: number;
    blockTimestamp: string;
  };
}

export interface AdapterPollResult {
  polledAt: string;
  sourceMode: 'BIGQUERY_READONLY' | 'PUBLIC_HEAD_TELEMETRY';
  windowHours: number;
  windowMinutes: number;
  ethereumSignals: number;
  solanaSignals: number;
  spawnedTargets: NativeGameM2mTarget[];
}

/**
 * Partition-pruned BigQuery SQL for Ethereum M2M bot gas budgets, EIP-1559 priority-fee bidding,
 * and multi-hop contract-to-contract trace targets (default 1–6 hour partition window).
 * - Wraps all Ethereum hex addresses in LOWER().
 * - Explicit column projection only (zero SELECT *).
 */
export const ETHEREUM_M2M_TRACES_SQL = `SELECT
  LOWER(tx.from_address) AS bot_caller_address,
  LOWER(tx.to_address) AS entry_router_contract,
  LOWER(tr.action.to_address) AS target_endpoint_contract,
  tr.action.call_type AS hop_call_type,
  COUNT(*) AS call_burst_count,
  ROUND(AVG(CAST(tx.gas AS FLOAT64)), 0) AS avg_gas_limit,
  ROUND(AVG(CAST(rc.gas_used AS FLOAT64)), 2) AS avg_gas_used,
  ROUND(AVG(CAST(COALESCE(tx.max_priority_fee_per_gas, tx.gas_price) AS FLOAT64)) / 1e9, 4) AS avg_priority_fee_gwei,
  ROUND(AVG(CAST(rc.effective_gas_price AS FLOAT64)) / 1e9, 4) AS avg_effective_gas_gwei,
  ROUND(
    SUM(CAST(rc.gas_used AS FLOAT64) * CAST(rc.effective_gas_price AS FLOAT64)) / 1e18,
    6
  ) AS total_gas_budget_eth,
  MAX(tx.block_number) AS latest_block_number,
  MAX(tx.block_timestamp) AS latest_block_timestamp
FROM \`${ETH_BIGQUERY_DATASET}.transactions\` AS tx
INNER JOIN \`${ETH_BIGQUERY_DATASET}.receipts\` AS rc
  ON tx.transaction_hash = rc.transaction_hash
INNER JOIN \`${ETH_BIGQUERY_DATASET}.traces\` AS tr
  ON tx.transaction_hash = tr.transaction_hash
WHERE tx.block_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @windowHours HOUR)
  AND rc.block_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @windowHours HOUR)
  AND tr.block_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @windowHours HOUR)
  AND rc.status = 1
  AND tr.error IS NULL
  AND tr.action.call_type IN ('call', 'delegatecall', 'staticcall')
  AND tx.from_address IS NOT NULL
  AND tx.to_address IS NOT NULL
  AND tr.action.to_address IS NOT NULL
  AND LOWER(tx.to_address) != LOWER(tr.action.to_address)
  AND (@targetAddress = '' OR LOWER(tx.to_address) = LOWER(@targetAddress) OR LOWER(tr.action.to_address) = LOWER(@targetAddress))
GROUP BY
  bot_caller_address,
  entry_router_contract,
  target_endpoint_contract,
  hop_call_type
HAVING COUNT(*) >= 3
ORDER BY call_burst_count DESC
LIMIT @rowLimit;`;

/**
 * Partition-pruned BigQuery SQL for Solana M2M bot priority-fee bidding, compute unit consumption,
 * and program-to-program CPI target endpoints (default 1–6 hour partition window).
 * - NEVER wraps Solana Base58 program IDs or account addresses in LOWER() (case-sensitive Base58).
 * - Explicit column projection only (zero SELECT *).
 */
export const SOLANA_M2M_CPI_SQL = `SELECT
  ix.program_id AS target_program_id,
  COALESCE(
    NULLIF(ix.program, ''),
    CASE
      WHEN ix.parent_index IS NOT NULL THEN CONCAT('cpi_parent_ix_', CAST(ix.parent_index AS STRING))
      ELSE 'root_dispatcher'
    END
  ) AS caller_program_id,
  COUNT(*) AS cpi_burst_count,
  ROUND(AVG(CAST(tx.fee AS FLOAT64)) / 1e9, 8) AS avg_tx_fee_sol,
  ROUND(MAX(CAST(tx.fee AS FLOAT64)) / 1e9, 8) AS peak_priority_bid_sol,
  ROUND(SUM(CAST(tx.fee AS FLOAT64)) / 1e9, 6) AS total_fee_budget_sol,
  ROUND(AVG(CAST(COALESCE(tx.compute_units_consumed, 0) AS FLOAT64)), 0) AS avg_compute_units,
  MAX(tx.block_slot) AS latest_slot,
  MAX(tx.block_timestamp) AS latest_block_timestamp
FROM \`${SOL_BIGQUERY_DATASET}.Instructions\` AS ix
INNER JOIN \`${SOL_BIGQUERY_DATASET}.Transactions\` AS tx
  ON ix.tx_signature = tx.signature
WHERE ix.block_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @windowHours HOUR)
  AND tx.block_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @windowHours HOUR)
  AND ix.program_id IS NOT NULL
  AND ix.program_id NOT IN (
    'Vote111111111111111111111111111111111111111',
    '11111111111111111111111111111111',
    'ComputeBudget111111111111111111111111111111'
  )
  AND (@targetProgram = '' OR ix.program_id = @targetProgram)
GROUP BY
  target_program_id,
  caller_program_id
HAVING COUNT(*) >= 5
ORDER BY cpi_burst_count DESC
LIMIT @rowLimit;`;

type GameTargetEmitHook = (target: NativeGameM2mTarget) => void;
let emitTargetHook: GameTargetEmitHook | null = null;
let pollTimer: NodeJS.Timeout | null = null;

const adapterState = {
  totalPolls: 0,
  totalTargetsSpawned: 0,
  lastPollAt: null as string | null,
  lastSourceMode: 'PUBLIC_HEAD_TELEMETRY' as 'BIGQUERY_READONLY' | 'PUBLIC_HEAD_TELEMETRY',
  lastError: null as string | null,
  recentTargets: [] as NativeGameM2mTarget[]
};

export function registerM2mTelemetryTargetHook(hook: GameTargetEmitHook): void {
  emitTargetHook = hook;
}

export function normalizeChainAddressForFilter(
  chain: 'ethereum' | 'solana',
  rawAddress: string
): string {
  const trimmed = String(rawAddress || '').trim();
  if (!trimmed) return '';
  if (chain === 'ethereum') {
    return /^0x[a-fA-F0-9]{40}$/.test(trimmed) ? trimmed.toLowerCase() : '';
  }
  // Solana Base58 is strictly case-sensitive — never call .toLowerCase()
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed) ? trimmed : '';
}

function deriveSyntheticTelemetryIp(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest();
  const prefix = hash[0] % 2 === 0 ? '198.51.100' : '203.0.113';
  const octet = (hash[1] % 250) + 2;
  return `${prefix}.${octet}`;
}

function shortRef(ref: string, preserveCase = false): string {
  const cleaned = String(ref || '').replace(/[^a-zA-Z0-9_]/g, '');
  const formatted = preserveCase ? cleaned : cleaned.toLowerCase();
  if (formatted.length <= 14) return formatted || 'm2m_node';
  return `${formatted.slice(0, 6)}..${formatted.slice(-4)}`;
}

/**
 * Translates a raw Ethereum or Solana M2M execution signal into our native
 * multi-hop checkpoint target format.
 */
export function translateChainExecutionToM2mEvent(signal: RawChainM2mSignal): NativeGameM2mTarget {
  const nowIso = new Date().toISOString();
  const digest = crypto
    .createHash('sha256')
    .update(`${signal.chain}|${signal.callerRef}|${signal.calleeRef}|${signal.blockNumberOrSlot}|${signal.frequencyBurst}`)
    .digest('hex');

  const domainIdx = parseInt(digest.slice(0, 2), 16) % ALLOWLISTED_M2M_HANDOFF_DOMAINS.length;
  const domain = ALLOWLISTED_M2M_HANDOFF_DOMAINS[domainIdx];
  const isEth = signal.chain === 'ethereum';
  const burst = Math.max(1, Math.round(signal.frequencyBurst));
  const svuReward = Math.min(250, Math.max(25, Math.round(25 + Math.log2(burst + 1) * 18 + (signal.computeIntensity % 40))));

  const category: NativeGameM2mTarget['category'] =
    burst >= 80
      ? 'Commercial AI Agent'
      : burst >= 35
      ? 'ByteDance / Spider'
      : burst >= 15
      ? 'Rogue Scraper'
      : 'Automated Crawler';

  const routePath = isEth
    ? `/m2m/eth-hop/${shortRef(signal.calleeRef, false)}?burst=${burst}`
    : `/m2m/sol-hop/${shortRef(signal.calleeRef, true)}?burst=${burst}`;

  return {
    id: `m2m_${signal.chain.slice(0, 3)}_${Date.now().toString(36)}_${digest.slice(0, 6)}`,
    timestamp: nowIso.slice(11, 19),
    isoTimestamp: nowIso,
    ip: deriveSyntheticTelemetryIp(digest),
    domain,
    org: isEth
      ? `ETH Multi-Hop Bot (${shortRef(signal.callerRef, false)})`
      : `SOL Multi-Hop Bot (${shortRef(signal.callerRef, true)})`,
    asn: isEth ? `ETH-BLK-${signal.blockNumberOrSlot}` : `SOL-SLOT-${signal.blockNumberOrSlot}`,
    country: 'M2M',
    city: isEth ? `ETH Gas Bid ${signal.priorityFeeIndicator}` : `SOL Priority ${signal.priorityFeeIndicator}`,
    path: routePath,
    method: 'POST',
    ua: isEth
      ? `M2M-EVMHopAgent/1.0 (burst=${burst}; priority=${signal.priorityFeeIndicator})`
      : `M2M-SolanaHopAgent/1.0 (burst=${burst}; priority=${signal.priorityFeeIndicator})`,
    category,
    isTarget: true,
    status: 402,
    tollTriggered: true,
    requiredSvu: svuReward,
    minedSvu: svuReward,
    isCanaryHit: burst >= 100,
    disposition: isEth ? 'M2M_ETH_HOP_CHECKPOINT_GATED' : 'M2M_SOL_HOP_CHECKPOINT_GATED',
    fingerprintJa4: `t13d_${signal.chain.slice(0, 3)}_${digest.slice(0, 12)}`,
    chainTelemetry: {
      chain: signal.chain,
      dataset: isEth ? ETH_BIGQUERY_DATASET : SOL_BIGQUERY_DATASET,
      sourceMode: signal.sourceMode,
      executionType: signal.executionType,
      frequencyBurst: burst,
      computeIntensity: Math.round(signal.computeIntensity),
      priorityFeeIndicator: signal.priorityFeeIndicator,
      estimatedGasBudgetNative: signal.estimatedGasBudgetNative,
      blockNumberOrSlot: signal.blockNumberOrSlot,
      blockTimestamp: signal.blockTimestamp
    }
  };
}

interface ServiceAccountKeyJson {
  type?: string;
  project_id?: string;
  private_key?: string;
  client_email?: string;
  token_uri?: string;
}

let cachedServiceAccountToken: { accessToken: string; expiresAtMs: number } | null = null;

function classifyTokenFormat(raw: string):
  | 'EMPTY'
  | 'OAUTH2_BEARER_TOKEN'
  | 'SERVICE_ACCOUNT_JSON'
  | 'BASE64_SERVICE_ACCOUNT_JSON'
  | 'GOOGLE_API_KEY_UNSUPPORTED'
  | 'UNKNOWN_TOKEN_FORMAT' {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return 'EMPTY';
  const cleaned = trimmed
    .replace(/^BIGQUERY_ACCESS_TOKEN\s*=\s*/i, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
  if (!cleaned) return 'EMPTY';
  if (cleaned.startsWith('ya29.')) return 'OAUTH2_BEARER_TOKEN';
  if (cleaned.startsWith('AIza')) return 'GOOGLE_API_KEY_UNSUPPORTED';
  if (cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned) as ServiceAccountKeyJson;
      if (parsed.type === 'service_account' && parsed.private_key && parsed.client_email) {
        return 'SERVICE_ACCOUNT_JSON';
      }
    } catch {
      // fall through
    }
  }
  try {
    const decoded = Buffer.from(cleaned, 'base64').toString('utf8').trim();
    if (decoded.startsWith('{')) {
      const parsed = JSON.parse(decoded) as ServiceAccountKeyJson;
      if (parsed.type === 'service_account' && parsed.private_key && parsed.client_email) {
        return 'BASE64_SERVICE_ACCOUNT_JSON';
      }
    }
  } catch {
    // fall through
  }
  return 'UNKNOWN_TOKEN_FORMAT';
}

async function mintOAuthTokenFromServiceAccount(sa: ServiceAccountKeyJson): Promise<string> {
  if (cachedServiceAccountToken && cachedServiceAccountToken.expiresAtMs > Date.now() + 60_000) {
    return cachedServiceAccountToken.accessToken;
  }
  if (!sa.client_email || !sa.private_key) {
    throw new Error('Service Account JSON is missing client_email or private_key.');
  }
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claimB64 = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/bigquery.readonly',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600
    })
  ).toString('base64url');
  const unsignedJwt = `${headerB64}.${claimB64}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const normalizedPem = sa.private_key.replace(/\\n/g, '\n');
  const signatureB64 = signer.sign(normalizedPem).toString('base64url');
  const assertion = `${unsignedJwt}.${signatureB64}`;

  const resp = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }).toString()
  });

  const body = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!resp.ok || !body.access_token) {
    throw new Error(
      `Service Account OAuth exchange failed (HTTP ${resp.status}): ${body.error_description || body.error || 'unknown error'}`
    );
  }
  cachedServiceAccountToken = {
    accessToken: body.access_token,
    expiresAtMs: Date.now() + Number(body.expires_in || 3600) * 1000
  };
  return body.access_token;
}

async function resolveBigQueryAuth(): Promise<{
  projectId: string;
  bearerToken: string;
  tokenFormat: ReturnType<typeof classifyTokenFormat>;
  hadDuplicateKeyPrefix: boolean;
}> {
  const rawEnvToken =
    process.env.BIGQUERY_ACCESS_TOKEN ||
    process.env.BIGQUERY_ACCESS_TOKENBIGQUERY_ACCESS_TOKEN ||
    '';
  const hadDuplicateKeyPrefix =
    /BIGQUERY_ACCESS_TOKEN/i.test(rawEnvToken) ||
    (!process.env.BIGQUERY_ACCESS_TOKEN && Boolean(process.env.BIGQUERY_ACCESS_TOKENBIGQUERY_ACCESS_TOKEN));

  const tokenFormat = classifyTokenFormat(rawEnvToken);
  const cleaned = rawEnvToken
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^(BIGQUERY_ACCESS_TOKEN)+(\s*=\s*)?/i, '')
    .replace(/^Bearer\s+/i, '')
    .trim();

  let projectId = (process.env.GOOGLE_CLOUD_PROJECT || '').trim().replace(/^["']|["']$/g, '');

  if (tokenFormat === 'SERVICE_ACCOUNT_JSON' || tokenFormat === 'BASE64_SERVICE_ACCOUNT_JSON') {
    const jsonStr =
      tokenFormat === 'BASE64_SERVICE_ACCOUNT_JSON'
        ? Buffer.from(cleaned, 'base64').toString('utf8').trim()
        : cleaned;
    const parsed = JSON.parse(jsonStr) as ServiceAccountKeyJson;
    if ((!projectId || /^\d{15,}$/.test(projectId)) && parsed.project_id) {
      projectId = parsed.project_id;
    }
    const bearerToken = await mintOAuthTokenFromServiceAccount(parsed);
    return { projectId, bearerToken, tokenFormat, hadDuplicateKeyPrefix };
  }

  return { projectId, bearerToken: cleaned, tokenFormat, hadDuplicateKeyPrefix };
}

async function queryBigQueryParameterized(
  projectId: string,
  accessToken: string,
  query: string,
  params: Array<{ name: string; type: 'INT64' | 'STRING'; value: string }>,
  rowLimit: number
): Promise<Array<Record<string, string>>> {
  const safeProject = projectId.replace(/[^a-zA-Z0-9_:-]/g, '');
  if (!safeProject) {
    throw new Error('GOOGLE_CLOUD_PROJECT is empty or contains invalid characters.');
  }

  const endpoint = `${BIGQUERY_API_HOST}/bigquery/v2/projects/${encodeURIComponent(safeProject)}/queries`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        query,
        useLegacySql: false,
        parameterMode: 'NAMED',
        queryParameters: params.map((p) => ({
          name: p.name,
          parameterType: { type: p.type },
          parameterValue: { value: p.value }
        })),
        timeoutMs: 18000,
        maxResults: rowLimit
      }),
      signal: controller.signal
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as {
        error?: { code?: number; message?: string; status?: string };
      };
      const msg = errBody?.error?.message || `HTTP ${res.status}`;
      throw new Error(`BigQuery HTTP ${res.status}: ${msg}`);
    }
    const data = (await res.json()) as {
      schema?: { fields?: Array<{ name: string }> };
      rows?: Array<{ f?: Array<{ v?: string | null }> }>;
    };
    const fields = data.schema?.fields || [];
    const rows = data.rows || [];
    return rows.map((r) => {
      const obj: Record<string, string> = {};
      fields.forEach((field, idx) => {
        obj[field.name] = String(r.f?.[idx]?.v ?? '');
      });
      return obj;
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchPublicHeadSignals(): Promise<RawChainM2mSignal[]> {
  const signals: RawChainM2mSignal[] = [];

  // 1. Live Ethereum Mainnet latest block + EIP-1559 feeHistory priority-fee bidding telemetry
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const [blkRes, feeRes] = await Promise.all([
      fetch(ETH_PUBLIC_HEAD_RPC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber', params: ['latest', false] }),
        signal: controller.signal
      }),
      fetch(ETH_PUBLIC_HEAD_RPC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'eth_feeHistory', params: ['0x5', 'latest', [50, 85]] }),
        signal: controller.signal
      })
    ]);
    clearTimeout(timer);

    let priorityGwei = 0.25;
    if (feeRes.ok) {
      const feeJson = (await feeRes.json()) as { result?: { reward?: string[][] } };
      const latestRewardHex = feeJson?.result?.reward?.[0]?.[1];
      if (latestRewardHex) {
        priorityGwei = Number((parseInt(latestRewardHex, 16) / 1e9).toFixed(4));
      }
    }

    if (blkRes.ok) {
      const ethJson = (await blkRes.json()) as {
        result?: {
          number?: string;
          timestamp?: string;
          transactions?: string[];
          gasUsed?: string;
          baseFeePerGas?: string;
          hash?: string;
        };
      };
      const blk = ethJson?.result;
      if (blk?.number) {
        const blockNum = parseInt(blk.number, 16);
        const txCount = Array.isArray(blk.transactions) ? blk.transactions.length : 12;
        const gasUsed = blk.gasUsed ? parseInt(blk.gasUsed, 16) : 15_000_000;
        const baseFeeWei = blk.baseFeePerGas ? parseInt(blk.baseFeePerGas, 16) : 2_000_000_000;
        const tsSec = blk.timestamp ? parseInt(blk.timestamp, 16) : Math.floor(Date.now() / 1000);
        const estThreeHopEth = (((baseFeeWei + priorityGwei * 1e9) * 68_500 * 3) / 1e18).toFixed(6);

        signals.push({
          chain: 'ethereum',
          sourceMode: 'PUBLIC_HEAD_TELEMETRY',
          executionType: 'CONTRACT_TO_CONTRACT_TRACE',
          callerRef: `eth_blk_${blockNum}`.toLowerCase(),
          calleeRef: String(blk.hash || `trace_${blockNum}`).toLowerCase().slice(0, 18),
          frequencyBurst: Math.max(1, txCount),
          computeIntensity: Math.round(gasUsed / 1_000_000),
          priorityFeeIndicator: `${priorityGwei} gwei`,
          estimatedGasBudgetNative: `${estThreeHopEth} ETH (3-hop est)`,
          blockNumberOrSlot: blockNum,
          blockTimestamp: new Date(tsSec * 1000).toISOString()
        });
      }
    }
  } catch {
    // non-blocking public RPC check
  }

  // 2. Live Solana Mainnet performance sample + getRecentPrioritizationFees bidding telemetry
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const [solRes, prioRes] = await Promise.all([
      fetch(SOL_PUBLIC_HEAD_RPC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'getRecentPerformanceSamples', params: [1] }),
        signal: controller.signal
      }),
      fetch(SOL_PUBLIC_HEAD_RPC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'getRecentPrioritizationFees', params: [] }),
        signal: controller.signal
      })
    ]);
    clearTimeout(timer);

    let peakMicroLamports = 10_000;
    if (prioRes.ok) {
      const prioJson = (await prioRes.json()) as {
        result?: Array<{ slot: number; prioritizationFee: number }>;
      };
      const fees = (prioJson?.result || []).map((x) => Number(x.prioritizationFee || 0));
      if (fees.length > 0) {
        peakMicroLamports = Math.max(1_000, ...fees.slice(0, 25));
      }
    }

    if (solRes.ok) {
      const solJson = (await solRes.json()) as {
        result?: Array<{
          slot?: number;
          numTransactions?: number;
          numNonVoteTransactions?: number;
          samplePeriodSecs?: number;
        }>;
      };
      const sample = Array.isArray(solJson?.result) ? solJson.result[0] : null;
      if (sample?.slot) {
        const nonVoteTx = Number(sample.numNonVoteTransactions ?? sample.numTransactions ?? 400);
        const periodSecs = Math.max(1, Number(sample.samplePeriodSecs ?? 60));
        const tpsBurst = Math.max(1, Math.round(nonVoteTx / periodSecs));
        const estThreeHopSol = ((3 * (5_000 + Math.round((45_000 * peakMicroLamports) / 1_000_000))) / 1e9).toFixed(7);

        signals.push({
          chain: 'solana',
          sourceMode: 'PUBLIC_HEAD_TELEMETRY',
          executionType: 'PROGRAM_TO_PROGRAM_CPI',
          callerRef: `Slot${sample.slot}`,
          calleeRef: `CpiTps${tpsBurst}`,
          frequencyBurst: tpsBurst,
          computeIntensity: Math.min(100, Math.round(nonVoteTx / 1000)),
          priorityFeeIndicator: `${peakMicroLamports.toLocaleString()} microLamports/CU`,
          estimatedGasBudgetNative: `${estThreeHopSol} SOL (3-hop est)`,
          blockNumberOrSlot: sample.slot,
          blockTimestamp: new Date().toISOString()
        });
      }
    }
  } catch {
    // non-blocking public RPC check
  }

  return signals;
}

export async function pollM2mChainTelemetry(options?: {
  windowHours?: number;
  windowMinutes?: number;
  limit?: number;
  targetEthAddress?: string;
  targetSolProgram?: string;
  emitToGame?: boolean;
}): Promise<AdapterPollResult> {
  // Default 1–6 hour partition window per strict BigQuery cost guardrail
  const derivedHours =
    typeof options?.windowHours === 'number' && Number.isFinite(options.windowHours)
      ? options.windowHours
      : typeof options?.windowMinutes === 'number' && Number.isFinite(options.windowMinutes)
      ? Math.ceil(options.windowMinutes / 60)
      : 3;
  const windowHours = Math.min(6, Math.max(1, Math.round(derivedHours)));
  const rowLimit = Math.min(15, Math.max(1, Math.round(Number(options?.limit ?? 3))));
  const emitToGame = options?.emitToGame !== false;

  const targetEth = normalizeChainAddressForFilter('ethereum', options?.targetEthAddress || '');
  const targetSol = normalizeChainAddressForFilter('solana', options?.targetSolProgram || '');

  const rawSignals: RawChainM2mSignal[] = [];
  let sourceMode: 'BIGQUERY_READONLY' | 'PUBLIC_HEAD_TELEMETRY' = 'PUBLIC_HEAD_TELEMETRY';

  try {
    const auth = await resolveBigQueryAuth();
    if (auth.projectId && auth.bearerToken && auth.tokenFormat !== 'GOOGLE_API_KEY_UNSUPPORTED') {
      const [ethSettled, solSettled] = await Promise.allSettled([
        queryBigQueryParameterized(
          auth.projectId,
          auth.bearerToken,
          ETHEREUM_M2M_TRACES_SQL,
          [
            { name: 'windowHours', type: 'INT64', value: String(windowHours) },
            { name: 'targetAddress', type: 'STRING', value: targetEth },
            { name: 'rowLimit', type: 'INT64', value: String(rowLimit) }
          ],
          rowLimit
        ),
        queryBigQueryParameterized(
          auth.projectId,
          auth.bearerToken,
          SOLANA_M2M_CPI_SQL,
          [
            { name: 'windowHours', type: 'INT64', value: String(windowHours) },
            { name: 'targetProgram', type: 'STRING', value: targetSol },
            { name: 'rowLimit', type: 'INT64', value: String(rowLimit) }
          ],
          rowLimit
        )
      ]);

      const errs: string[] = [];
      const ethRows = ethSettled.status === 'fulfilled' ? ethSettled.value : (errs.push(`ETH: ${ethSettled.reason?.message || ethSettled.reason}`), []);
      const solRows = solSettled.status === 'fulfilled' ? solSettled.value : (errs.push(`SOL: ${solSettled.reason?.message || solSettled.reason}`), []);

      if (errs.length > 0) {
        adapterState.lastError = errs.join(' | ');
      } else {
        adapterState.lastError = null;
      }

      const formatBqTimestamp = (raw?: string): string => {
        if (!raw) return new Date().toISOString();
        const asNum = Number(raw);
        if (Number.isFinite(asNum) && asNum > 1e9 && asNum < 1e11) {
          return new Date(asNum * 1000).toISOString();
        }
        return raw;
      };

      for (const r of ethRows) {
        rawSignals.push({
          chain: 'ethereum',
          sourceMode: 'BIGQUERY_READONLY',
          executionType: 'CONTRACT_TO_CONTRACT_TRACE',
          callerRef: (r.bot_caller_address || 'eth_bot').toLowerCase(),
          calleeRef: (r.target_endpoint_contract || r.entry_router_contract || 'eth_target').toLowerCase(),
          frequencyBurst: Number(r.call_burst_count || 1),
          computeIntensity: Math.round(Number(r.avg_gas_used || 21000) / 1000),
          priorityFeeIndicator: `${r.avg_priority_fee_gwei || '0.1'} gwei`,
          estimatedGasBudgetNative: `${r.total_gas_budget_eth || '0.0001'} ETH`,
          blockNumberOrSlot: Number(r.latest_block_number || 0),
          blockTimestamp: formatBqTimestamp(r.latest_block_timestamp)
        });
      }
      for (const r of solRows) {
        // Preserve Solana Base58 case strictly
        rawSignals.push({
          chain: 'solana',
          sourceMode: 'BIGQUERY_READONLY',
          executionType: 'PROGRAM_TO_PROGRAM_CPI',
          callerRef: r.caller_program_id || 'root_dispatcher',
          calleeRef: r.target_program_id || 'SolProgram',
          frequencyBurst: Number(r.cpi_burst_count || 1),
          computeIntensity: Math.min(100, Math.round(Number(r.avg_compute_units || 45000) / 2500)),
          priorityFeeIndicator: `${r.peak_priority_bid_sol || '0.00001'} SOL peak`,
          estimatedGasBudgetNative: `${r.total_fee_budget_sol || '0.00005'} SOL`,
          blockNumberOrSlot: Number(r.latest_slot || 0),
          blockTimestamp: formatBqTimestamp(r.latest_block_timestamp)
        });
      }
      if (rawSignals.length > 0) {
        sourceMode = 'BIGQUERY_READONLY';
      }
    } else if (auth.tokenFormat === 'GOOGLE_API_KEY_UNSUPPORTED') {
      adapterState.lastError =
        'BIGQUERY_ACCESS_TOKEN starts with AIza (Google API key). BigQuery requires an OAuth2 Bearer access token (ya29.*) or a Service Account JSON key.';
    }
  } catch (err: unknown) {
    adapterState.lastError = err instanceof Error ? err.message : 'BigQuery auth resolution failed';
  }

  if (rawSignals.length === 0) {
    const headSignals = await fetchPublicHeadSignals();
    rawSignals.push(...headSignals);
    sourceMode = 'PUBLIC_HEAD_TELEMETRY';
  }

  const spawnedTargets = rawSignals.map(translateChainExecutionToM2mEvent);
  adapterState.totalPolls += 1;
  adapterState.totalTargetsSpawned += spawnedTargets.length;
  adapterState.lastPollAt = new Date().toISOString();
  adapterState.lastSourceMode = sourceMode;
  adapterState.recentTargets = [...spawnedTargets, ...adapterState.recentTargets].slice(0, 50);

  if (emitToGame && emitTargetHook) {
    for (const target of spawnedTargets) {
      try {
        emitTargetHook(target);
      } catch {
        // non-blocking emit
      }
    }
  }

  return {
    polledAt: adapterState.lastPollAt,
    sourceMode,
    windowHours,
    windowMinutes: windowHours * 60,
    ethereumSignals: rawSignals.filter((s) => s.chain === 'ethereum').length,
    solanaSignals: rawSignals.filter((s) => s.chain === 'solana').length,
    spawnedTargets
  };
}

export function startM2mTelemetryBackgroundFeed(intervalMs = 90_000): void {
  if (pollTimer) return;
  const safeInterval = Math.max(30_000, intervalMs);
  pollTimer = setInterval(() => {
    void pollM2mChainTelemetry({ windowHours: 3, limit: 2, emitToGame: true }).catch(() => {});
  }, safeInterval);
  if (typeof pollTimer.unref === 'function') {
    pollTimer.unref();
  }
}

export const m2mChainTelemetryRouter = express.Router();

// GET /api/m2m-telemetry/status — Read-only adapter metadata & 1-6h partition-pruned BigQuery SQL
m2mChainTelemetryRouter.get('/status', (_req: Request, res: Response) => {
  const hasRawToken = Boolean(
    process.env.BIGQUERY_ACCESS_TOKEN?.trim() ||
      process.env.BIGQUERY_ACCESS_TOKENBIGQUERY_ACCESS_TOKEN?.trim()
  );
  res.json({
    ok: true,
    mode: 'READ_ONLY_M2M_GAS_BUDGET_AND_HOP_TELEMETRY',
    datasets: {
      ethereum: ETH_BIGQUERY_DATASET,
      solana: SOL_BIGQUERY_DATASET
    },
    addressNormalizationRules: {
      ethereum: 'LOWER(0x...) enforced on all hex address filters and joins',
      solana: 'Exact Base58 case preserved (LOWER() prohibited)'
    },
    partitionGuardrail: 'WHERE block_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL @windowHours HOUR) [clamped 1..6h]',
    bigQueryCredentialsConfigured: Boolean(
      (process.env.GOOGLE_CLOUD_PROJECT?.trim() || hasRawToken) && hasRawToken
    ),
    stats: {
      totalPolls: adapterState.totalPolls,
      totalTargetsSpawned: adapterState.totalTargetsSpawned,
      lastPollAt: adapterState.lastPollAt,
      lastSourceMode: adapterState.lastSourceMode,
      lastError: adapterState.lastError
    },
    partitionedQueries: {
      ethereumTracesSql: ETHEREUM_M2M_TRACES_SQL,
      solanaCpiSql: SOLANA_M2M_CPI_SQL
    },
    recentTargets: adapterState.recentTargets.slice(0, 15)
  });
});

// GET /api/m2m-telemetry/verify-bigquery — Safe, zero-secret-leakage BigQuery credential health check
m2mChainTelemetryRouter.get('/verify-bigquery', async (_req: Request, res: Response) => {
  const hasStandardEnvKey = Boolean(process.env.BIGQUERY_ACCESS_TOKEN?.trim());
  const hasDoubledEnvKey = Boolean(process.env.BIGQUERY_ACCESS_TOKENBIGQUERY_ACCESS_TOKEN?.trim());
  try {
    const auth = await resolveBigQueryAuth();
    if (!auth.bearerToken || auth.tokenFormat === 'EMPTY') {
      res.json({
        ok: false,
        authValid: false,
        hasStandardEnvKey,
        hasDoubledEnvKey,
        projectConfigured: Boolean(auth.projectId),
        projectId: auth.projectId || null,
        tokenFormat: auth.tokenFormat,
        diagnosticMessage: 'BIGQUERY_ACCESS_TOKEN is empty or not set in server environment.'
      });
      return;
    }

    if (auth.tokenFormat === 'GOOGLE_API_KEY_UNSUPPORTED') {
      res.json({
        ok: false,
        authValid: false,
        hasStandardEnvKey,
        hasDoubledEnvKey,
        projectConfigured: Boolean(auth.projectId),
        projectId: auth.projectId || null,
        tokenFormat: auth.tokenFormat,
        diagnosticMessage:
          'The provided secret starts with "AIza..." which is a Google API Key. BigQuery REST API rejects API keys and requires either an OAuth2 Bearer token (ya29.*) or a Google Cloud Service Account JSON key.'
      });
      return;
    }

    if (!auth.projectId) {
      res.json({
        ok: false,
        authValid: false,
        hasStandardEnvKey,
        hasDoubledEnvKey,
        projectConfigured: false,
        projectId: null,
        tokenFormat: auth.tokenFormat,
        diagnosticMessage: 'GOOGLE_CLOUD_PROJECT is missing. Set GOOGLE_CLOUD_PROJECT to your GCP billing project ID.'
      });
      return;
    }

    const pingRows = await queryBigQueryParameterized(
      auth.projectId,
      auth.bearerToken,
      'SELECT 1 AS ping_ok',
      [],
      1
    );

    res.json({
      ok: true,
      authValid: pingRows.length === 1 && pingRows[0].ping_ok === '1',
      hasStandardEnvKey,
      hasDoubledEnvKey,
      hadDuplicateKeyPrefix: auth.hadDuplicateKeyPrefix,
      projectConfigured: true,
      projectId: auth.projectId,
      tokenFormat: auth.tokenFormat,
      diagnosticMessage: 'BigQuery authentication succeeded (0 bytes scanned).'
    });
  } catch (err: unknown) {
    const rawEnvToken =
      process.env.BIGQUERY_ACCESS_TOKEN ||
      process.env.BIGQUERY_ACCESS_TOKENBIGQUERY_ACCESS_TOKEN ||
      '';
    res.json({
      ok: false,
      authValid: false,
      hasStandardEnvKey,
      hasDoubledEnvKey,
      projectConfigured: Boolean(process.env.GOOGLE_CLOUD_PROJECT?.trim()),
      projectId: process.env.GOOGLE_CLOUD_PROJECT?.trim() || null,
      tokenFormat: classifyTokenFormat(rawEnvToken),
      diagnosticMessage: err instanceof Error ? err.message : 'BigQuery verification failed'
    });
  }
});

// GET /api/m2m-telemetry/schema — Read-only INFORMATION_SCHEMA inspection (0 bytes scanned)
m2mChainTelemetryRouter.get('/schema', async (_req: Request, res: Response) => {
  try {
    const auth = await resolveBigQueryAuth();
    if (!auth.projectId || !auth.bearerToken) {
      res.json({ ok: false, error: 'BigQuery credentials not configured' });
      return;
    }
    const queries = [
      {
        key: 'eth_columns',
        sql: `SELECT table_name, column_name, data_type
FROM \`${ETH_BIGQUERY_DATASET}.INFORMATION_SCHEMA.COLUMNS\`
WHERE table_name IN ('transactions', 'traces', 'receipts')
ORDER BY table_name, ordinal_position
LIMIT 150`
      },
      {
        key: 'sol_columns',
        sql: `SELECT table_name, column_name, data_type
FROM \`${SOL_BIGQUERY_DATASET}.INFORMATION_SCHEMA.COLUMNS\`
WHERE table_name IN ('Instructions', 'Transactions')
ORDER BY table_name, ordinal_position
LIMIT 150`
      }
    ];
    const settled = await Promise.allSettled(
      queries.map((q) => queryBigQueryParameterized(auth.projectId, auth.bearerToken, q.sql, [], 150))
    );
    const out: Record<string, unknown> = {};
    queries.forEach((q, i) => {
      const r = settled[i];
      out[q.key] = r.status === 'fulfilled' ? r.value : { error: r.reason?.message || String(r.reason) };
    });
    res.json({ ok: true, projectId: auth.projectId, schema: out });
  } catch (err: unknown) {
    res.json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// POST /api/m2m-telemetry/poll — Pull fresh read-only ETH/SOL M2M gas-budget & CPI bursts
m2mChainTelemetryRouter.post('/poll', async (req: Request, res: Response) => {
  const windowHours = Number(req.body?.windowHours ?? 3);
  const limit = Number(req.body?.limit ?? 3);
  const result = await pollM2mChainTelemetry({
    windowHours: Number.isFinite(windowHours) ? windowHours : 3,
    limit: Number.isFinite(limit) ? limit : 3,
    targetEthAddress: typeof req.body?.targetEthAddress === 'string' ? req.body.targetEthAddress : '',
    targetSolProgram: typeof req.body?.targetSolProgram === 'string' ? req.body.targetSolProgram : '',
    emitToGame: true
  });
  res.json({ ok: true, ...result });
});
