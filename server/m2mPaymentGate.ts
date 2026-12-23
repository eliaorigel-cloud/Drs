import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { appendPartnerflowEvent } from './partnerflow-ledger';
import { recordM2mInteraction } from './m2m-interactions';

/**
 * AUTOMATED MACHINE-TO-MACHINE (M2M) HTTP 402 PAYMENT GATE
 *
 * Strictly headless, non-custodial, zero-signature payment verification reusing existing secrets:
 * - Static destination addresses resolved from existing `TRUST_WALLET_*` secrets (ETH 0x... & SOL base58).
 * - Read-only blockchain receipt verification via existing `ETHEREUM_RPC_URL` and `SOLANA_RPC_URL` / `SOL_RPC_URL`
 *   (with safe public mainnet RPC fallbacks so startup never blocks).
 * - Automated HTTP 402 challenge when `X-Payment-Tx` header is absent.
 * - Single-use anti-replay enforcement (in-flight lock + in-memory Set + durable JSON persistence).
 */

export type M2MPaymentChain = 'base' | 'ethereum' | 'solana';

export interface RedeemedM2MPaymentRecord {
  txHash: string;
  chain: M2MPaymentChain;
  from: string;
  recipient: string;
  valueWei: string;
  valueEth: string;
  amountRequiredWei: string;
  blockNumber: number;
  resourcePath: string;
  verifiedAt: string;
}

interface PersistedRedeemedStore {
  version: 1;
  updatedAt: string;
  records: RedeemedM2MPaymentRecord[];
}

const FALLBACK_PUBLIC_TRUST_WALLET_ETH = '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05';
const FALLBACK_PUBLIC_TRUST_WALLET_SOL = '5hJCwTRzcY7wChfpdHppK36sz39tvdq6S19UYNZpmKCP';

const DEFAULT_PUBLIC_ETH_RPC_URL = 'https://ethereum-rpc.publicnode.com';
const DEFAULT_PUBLIC_SOL_RPC_URL = 'https://api.mainnet-beta.solana.com';

// Default M2M micro-tolls: 0.000015 ETH (15,000,000,000,000 wei) or 0.000050 SOL (50,000 lamports)
export const DEFAULT_M2M_AMOUNT_REQUIRED_WEI = 15_000_000_000_000n;
export const DEFAULT_M2M_AMOUNT_REQUIRED_LAMPORTS = 50_000n;

const ETH_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const SOL_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ETH_TX_HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const SOL_TX_SIG_RE = /^[1-9A-HJ-NP-Za-km-z]{80,96}$/;

// Block loopback, link-local metadata, and private RFC1918 networks on RPC URLs (SSRF defense)
const BLOCKED_RPC_HOST_RE =
  /(^|\.)(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|169\.254\.\d+\.\d+|metadata\.google\.internal)$/i;
const PRIVATE_IPV4_RE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const REDEEMED_STORE_PATH = path.resolve(DATA_DIR, 'm2m_redeemed_tx_hashes.json');
if (!REDEEMED_STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid M2M redeemed tx store path boundary');
}

const redeemedTxHashes = new Set<string>();
const inFlightTxHashes = new Set<string>();
const redeemedRecords: RedeemedM2MPaymentRecord[] = [];

function normalizeTxKey(txRef: string): string {
  return ETH_TX_HASH_RE.test(txRef) ? txRef.toLowerCase() : txRef;
}

function loadRedeemedStore(): void {
  try {
    if (!fs.existsSync(REDEEMED_STORE_PATH)) return;
    const raw = fs.readFileSync(REDEEMED_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedRedeemedStore>;
    if (Array.isArray(parsed?.records)) {
      for (const rec of parsed.records) {
        if (
          rec &&
          typeof rec.txHash === 'string' &&
          (ETH_TX_HASH_RE.test(rec.txHash) || SOL_TX_SIG_RE.test(rec.txHash))
        ) {
          const norm = normalizeTxKey(rec.txHash);
          if (!redeemedTxHashes.has(norm)) {
            redeemedTxHashes.add(norm);
            redeemedRecords.push({ ...rec, txHash: norm });
          }
        }
      }
    }
  } catch {
    // Start cleanly if store does not exist yet
  }
}

function persistRedeemedStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload: PersistedRedeemedStore = {
      version: 1,
      updatedAt: new Date().toISOString(),
      records: redeemedRecords.slice(-2_000)
    };
    const tmpPath = path.resolve(DATA_DIR, 'm2m_redeemed_tx_hashes.json.tmp');
    if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
      return;
    }
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, REDEEMED_STORE_PATH);
  } catch {
    // Non-fatal filesystem write error; in-memory anti-replay set remains authoritative
  }
}

loadRedeemedStore();

export function formatWeiToEthString(wei: bigint): string {
  const whole = wei / 1_000_000_000_000_000_000n;
  const frac = (wei % 1_000_000_000_000_000_000n).toString().padStart(18, '0').replace(/0+$/, '');
  return frac ? `${whole.toString()}.${frac}` : `${whole.toString()}.0`;
}

export function formatLamportsToSolString(lamports: bigint): string {
  const whole = lamports / 1_000_000_000n;
  const frac = (lamports % 1_000_000_000n).toString().padStart(9, '0').replace(/0+$/, '');
  return frac ? `${whole.toString()}.${frac}` : `${whole.toString()}.0`;
}

/**
 * Resolves static ETH and SOL receiving addresses from existing `TRUST_WALLET_*` secrets
 * saved in Settings -> Secrets, falling back cleanly to the public Trust Wallet addresses.
 */
export function resolveTrustWalletReceivers(): {
  ethAddressLower: string;
  ethAddressDisplay: string;
  ethEnvConfigured: boolean;
  ethSourceKey: string | null;
  solAddress: string;
  solEnvConfigured: boolean;
  solSourceKey: string | null;
} {
  const ethExplicitKeys = [
    'TRUST_WALLET_ETH_ADDRESS',
    'TRUST_WALLET_ETH_RECEIVER',
    'TRUST_WALLET_ETHEREUM_ADDRESS',
    'TRUST_WALLET_EVM_ADDRESS',
    'TRUST_WALLET_ADDRESS'
  ];
  const solExplicitKeys = [
    'TRUST_WALLET_SOL_ADDRESS',
    'TRUST_WALLET_SOL_RECEIVER',
    'TRUST_WALLET_SOLANA_ADDRESS',
    'TRUST_WALLET_ADDRESS'
  ];

  let ethFound: { addr: string; key: string } | null = null;
  for (const key of ethExplicitKeys) {
    const val = String(process.env[key] || '').trim();
    if (ETH_ADDRESS_RE.test(val)) {
      ethFound = { addr: val, key };
      break;
    }
  }
  if (!ethFound) {
    for (const [key, rawVal] of Object.entries(process.env)) {
      if (!key.toUpperCase().startsWith('TRUST_WALLET_')) continue;
      const val = String(rawVal || '').trim();
      if (ETH_ADDRESS_RE.test(val)) {
        ethFound = { addr: val, key };
        break;
      }
    }
  }

  let solFound: { addr: string; key: string } | null = null;
  for (const key of solExplicitKeys) {
    const val = String(process.env[key] || '').trim();
    if (SOL_ADDRESS_RE.test(val)) {
      solFound = { addr: val, key };
      break;
    }
  }
  if (!solFound) {
    for (const [key, rawVal] of Object.entries(process.env)) {
      if (!key.toUpperCase().startsWith('TRUST_WALLET_')) continue;
      const val = String(rawVal || '').trim();
      if (SOL_ADDRESS_RE.test(val) && !ETH_ADDRESS_RE.test(val)) {
        solFound = { addr: val, key };
        break;
      }
    }
  }

  const ethDisplay = ethFound ? ethFound.addr : FALLBACK_PUBLIC_TRUST_WALLET_ETH;
  const solDisplay = solFound ? solFound.addr : FALLBACK_PUBLIC_TRUST_WALLET_SOL;

  return {
    ethAddressLower: ethDisplay.toLowerCase(),
    ethAddressDisplay: ethDisplay,
    ethEnvConfigured: Boolean(ethFound),
    ethSourceKey: ethFound ? ethFound.key : null,
    solAddress: solDisplay,
    solEnvConfigured: Boolean(solFound),
    solSourceKey: solFound ? solFound.key : null
  };
}

export function resolveTreasuryConfig(): {
  addressLower: string;
  addressDisplay: string;
  solanaAddress: string;
  configuredInEnv: boolean;
  solanaConfiguredInEnv: boolean;
} {
  const tw = resolveTrustWalletReceivers();
  return {
    addressLower: tw.ethAddressLower,
    addressDisplay: tw.ethAddressDisplay,
    solanaAddress: tw.solAddress,
    configuredInEnv: tw.ethEnvConfigured || tw.solEnvConfigured,
    solanaConfiguredInEnv: tw.solEnvConfigured
  };
}

function sanitizeHttpsRpcUrl(raw: string | undefined): { url: string; hostname: string } | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (
      BLOCKED_RPC_HOST_RE.test(parsed.hostname) ||
      PRIVATE_IPV4_RE.test(parsed.hostname) ||
      parsed.hostname.includes(':')
    ) {
      return null;
    }
    return { url: parsed.toString(), hostname: parsed.hostname };
  } catch {
    return null;
  }
}

/**
 * Resolves existing Ethereum & Solana RPC endpoints from `ETHEREUM_RPC_URL` / `ETH_RPC_URL`
 * and `SOLANA_RPC_URL` / `SOL_RPC_URL` with safe public HTTPS fallbacks.
 */
export function resolveAlchemyConfig(): {
  rpcUrl: string;
  solanaRpcUrl: string;
  chain: 'base' | 'ethereum';
  configured: boolean;
  customEthRpcConfigured: boolean;
  customSolRpcConfigured: boolean;
  providerHost: string;
  solanaProviderHost: string;
} {
  const ethCustom =
    sanitizeHttpsRpcUrl(process.env.ETHEREUM_RPC_URL) ||
    sanitizeHttpsRpcUrl(process.env.ETH_RPC_URL);
  const solCustom =
    sanitizeHttpsRpcUrl(process.env.SOLANA_RPC_URL) ||
    sanitizeHttpsRpcUrl(process.env.SOL_RPC_URL);

  const ethResolved = ethCustom || {
    url: DEFAULT_PUBLIC_ETH_RPC_URL,
    hostname: 'ethereum-rpc.publicnode.com'
  };
  const solResolved = solCustom || {
    url: DEFAULT_PUBLIC_SOL_RPC_URL,
    hostname: 'api.mainnet-beta.solana.com'
  };

  const chain: 'base' | 'ethereum' = /\bbase\b/i.test(ethResolved.hostname) ? 'base' : 'ethereum';

  return {
    rpcUrl: ethResolved.url,
    solanaRpcUrl: solResolved.url,
    chain,
    configured: true,
    customEthRpcConfigured: Boolean(ethCustom),
    customSolRpcConfigured: Boolean(solCustom),
    providerHost: ethResolved.hostname,
    solanaProviderHost: solResolved.hostname
  };
}

async function jsonRpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(8_000)
  });
  if (!res.ok) {
    throw new Error(`RPC responded with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { result?: T; error?: { message?: string } };
  if (data.error) {
    throw new Error(data.error.message || `RPC error on ${method}`);
  }
  return data.result as T;
}

export function buildM2M402Challenge(options?: {
  amountRequiredWei?: bigint;
  amountRequiredLamports?: bigint;
  resourcePath?: string;
  multiplier?: 1 | 3;
}) {
  const treasury = resolveTreasuryConfig();
  const rpcCfg = resolveAlchemyConfig();
  const mult = BigInt(options?.multiplier || 1);
  const requiredWei = (options?.amountRequiredWei ?? DEFAULT_M2M_AMOUNT_REQUIRED_WEI) * mult;
  const requiredLamports = (options?.amountRequiredLamports ?? DEFAULT_M2M_AMOUNT_REQUIRED_LAMPORTS) * mult;
  const amountRequired = requiredWei.toString();
  const amountRequiredEth = formatWeiToEthString(requiredWei);
  const amountRequiredLamports = requiredLamports.toString();
  const amountRequiredSol = formatLamportsToSolString(requiredLamports);

  const headers: Record<string, string> = {
    'X-Payment-Protocol': 'M2M-HTTP-402',
    'X-Payment-Recipient': treasury.addressLower,
    'X-Payment-Solana-Recipient': treasury.solanaAddress,
    'X-Payment-Chain': rpcCfg.chain,
    'X-Payment-Amount-Required': amountRequired,
    'X-Payment-Amount-Eth': amountRequiredEth,
    'X-Payment-Amount-Lamports': amountRequiredLamports,
    'X-Payment-Header': 'X-Payment-Tx'
  };

  const body = {
    error: 'Payment Required',
    protocol: 'M2M-HTTP-402',
    recipient: treasury.addressLower,
    payTo: treasury.addressLower,
    solanaRecipient: treasury.solanaAddress,
    chain: rpcCfg.chain,
    amountRequired,
    amountRequiredEth,
    amountRequiredLamports,
    amountRequiredSol,
    resource: options?.resourcePath || '/',
    instructions: 'Broadcast ETH or SOL payment on-chain to Trust Wallet receiver and retry with header: X-Payment-Tx: <txHashOrSolSignature>'
  };

  return { headers, body, treasury, alchemy: rpcCfg, requiredWei, requiredLamports };
}

export function applyM2M402Headers(
  res: Response,
  options?: { amountRequiredWei?: bigint; resourcePath?: string; multiplier?: 1 | 3 }
) {
  const challenge = buildM2M402Challenge(options);
  for (const [k, v] of Object.entries(challenge.headers)) {
    res.setHeader(k, v);
  }
  return challenge;
}

export type M2MVerificationOutcome =
  | { status: 'MISSING_HEADER'; httpCode: 402; payload: Record<string, unknown>; headers: Record<string, string> }
  | { status: 'VERIFIED'; httpCode: 200; record: RedeemedM2MPaymentRecord }
  | { status: 'REJECTED'; httpCode: 402 | 403 | 502 | 503; payload: Record<string, unknown> };

/**
 * Core read-only RPC verification engine for `X-Payment-Tx`.
 * Verifies Ethereum (`ETHEREUM_RPC_URL`) or Solana (`SOLANA_RPC_URL` / `SOL_RPC_URL`) confirmation,
 * Trust Wallet destination match, required value, and single-use anti-replay.
 */
export async function evaluateM2MPaymentHeader(
  rawTxHeader: string | undefined,
  options?: {
    amountRequiredWei?: bigint;
    amountRequiredLamports?: bigint;
    multiplier?: 1 | 3;
    resourcePath?: string;
    domain?: string;
  }
): Promise<M2MVerificationOutcome> {
  const resourcePath = options?.resourcePath || '/';
  const challenge = buildM2M402Challenge({
    amountRequiredWei: options?.amountRequiredWei,
    amountRequiredLamports: options?.amountRequiredLamports,
    multiplier: options?.multiplier,
    resourcePath
  });

  const trimmed = typeof rawTxHeader === 'string' ? rawTxHeader.trim() : '';
  if (!trimmed) {
    return {
      status: 'MISSING_HEADER',
      httpCode: 402,
      payload: challenge.body,
      headers: challenge.headers
    };
  }

  const isEthTx = ETH_TX_HASH_RE.test(trimmed);
  const isSolTx = !isEthTx && SOL_TX_SIG_RE.test(trimmed);

  if (!isEthTx && !isSolTx) {
    return {
      status: 'REJECTED',
      httpCode: 403,
      payload: {
        error: 'Invalid X-Payment-Tx transaction hash format',
        expected: '0x + 64 hex chars (Ethereum) or base58 signature (Solana)'
      }
    };
  }

  const normalizedKey = normalizeTxKey(trimmed);
  if (redeemedTxHashes.has(normalizedKey) || inFlightTxHashes.has(normalizedKey)) {
    return {
      status: 'REJECTED',
      httpCode: 403,
      payload: {
        error: 'Transaction hash already redeemed'
      }
    };
  }

  inFlightTxHashes.add(normalizedKey);
  try {
    if (isSolTx) {
      const solTx = await jsonRpcCall<{
        slot?: number;
        meta?: { err?: unknown; preBalances?: number[]; postBalances?: number[] } | null;
        transaction?: { message?: { accountKeys?: Array<string | { pubkey?: string }> } };
      } | null>(challenge.alchemy.solanaRpcUrl, 'getTransaction', [
        trimmed,
        { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }
      ]);

      if (!solTx || !solTx.meta) {
        return {
          status: 'REJECTED',
          httpCode: 402,
          payload: {
            error: 'Solana transaction not yet confirmed on-chain',
            solanaRecipient: challenge.treasury.solanaAddress,
            chain: 'solana',
            amountRequiredLamports: challenge.requiredLamports.toString()
          }
        };
      }

      const isSuccess = solTx.meta.err === null || solTx.meta.err === undefined;
      const rawKeys = solTx.transaction?.message?.accountKeys || [];
      const accountKeys = rawKeys.map((k) => (typeof k === 'string' ? k : String(k?.pubkey || '')));
      const recipientIdx = accountKeys.findIndex((k) => k === challenge.treasury.solanaAddress);
      const preBal = recipientIdx >= 0 ? BigInt(solTx.meta.preBalances?.[recipientIdx] ?? 0) : 0n;
      const postBal = recipientIdx >= 0 ? BigInt(solTx.meta.postBalances?.[recipientIdx] ?? 0) : 0n;
      const creditedLamports = postBal > preBal ? postBal - preBal : 0n;
      const isRightRecipient = recipientIdx >= 0 && creditedLamports > 0n;
      const isEnoughValue = creditedLamports >= challenge.requiredLamports;

      if (!isSuccess || !isRightRecipient || !isEnoughValue) {
        return {
          status: 'REJECTED',
          httpCode: 403,
          payload: {
            error: 'Invalid Solana payment transaction',
            confirmed: isSuccess,
            recipientMatch: isRightRecipient,
            valueMatch: isEnoughValue,
            recipientExpected: challenge.treasury.solanaAddress,
            amountRequiredLamports: challenge.requiredLamports.toString(),
            amountPaidLamports: creditedLamports.toString()
          }
        };
      }

      const verifiedAt = new Date().toISOString();
      const record: RedeemedM2MPaymentRecord = {
        txHash: normalizedKey,
        chain: 'solana',
        from: accountKeys[0] || 'solana-payer',
        recipient: challenge.treasury.solanaAddress,
        valueWei: '0',
        valueEth: `${formatLamportsToSolString(creditedLamports)} SOL`,
        amountRequiredWei: challenge.requiredLamports.toString(),
        blockNumber: Number(solTx.slot || 0),
        resourcePath,
        verifiedAt
      };

      redeemedTxHashes.add(normalizedKey);
      redeemedRecords.push(record);
      persistRedeemedStore();

      try {
        appendPartnerflowEvent({
          type: 'M2M_PAYMENT_SETTLED',
          domain: options?.domain || 'drsdairfna.online',
          timestamp: verifiedAt,
          anchoredTx: normalizedKey,
          payload: {
            chain: 'solana',
            from: record.from,
            recipient: record.recipient,
            creditedLamports: creditedLamports.toString(),
            resourcePath
          }
        });
      } catch {}

      try {
        recordM2mInteraction({
          protocol: 'X402_VECTOR_GATE',
          method: 'GET',
          endpoint: resourcePath,
          domain: options?.domain || 'drsdairfna.online',
          httpStatus: 200,
          actorLabel: `M2M-SOLANA (${record.from.slice(0, 8)})`,
          originAsn: 'SOL-MAINNET',
          rail: 'SOL_MAINNET',
          demandedUsd: 0.005,
          extractedSvu: 50,
          computeDrainedUsd: 0.001,
          referenceId: normalizedKey,
          verified: true,
          disposition: 'M2M_X_PAYMENT_TX_VERIFIED',
          latencyMs: 1
        });
      } catch {}

      return { status: 'VERIFIED', httpCode: 200, record };
    }

    const { rpcUrl, chain } = challenge.alchemy;
    const [tx, receipt] = await Promise.all([
      jsonRpcCall<{ from?: string; to?: string | null; value?: string } | null>(
        rpcUrl,
        'eth_getTransactionByHash',
        [normalizedKey]
      ),
      jsonRpcCall<{ status?: string; blockNumber?: string } | null>(
        rpcUrl,
        'eth_getTransactionReceipt',
        [normalizedKey]
      )
    ]);

    if (!tx || !receipt) {
      return {
        status: 'REJECTED',
        httpCode: 402,
        payload: {
          error: 'Transaction not yet confirmed on-chain',
          recipient: challenge.treasury.addressLower,
          payTo: challenge.treasury.addressLower,
          chain,
          amountRequired: challenge.requiredWei.toString()
        }
      };
    }

    const isSuccess = receipt.status === '0x1';
    const isRightRecipient = tx.to?.toLowerCase() === challenge.treasury.addressLower;
    let paidWei = 0n;
    try {
      paidWei = BigInt(tx.value || '0x0');
    } catch {
      paidWei = 0n;
    }
    const isEnoughValue = paidWei >= challenge.requiredWei;

    if (!isSuccess || !isRightRecipient || !isEnoughValue) {
      return {
        status: 'REJECTED',
        httpCode: 403,
        payload: {
          error: 'Invalid payment transaction',
          confirmed: isSuccess,
          recipientMatch: isRightRecipient,
          valueMatch: isEnoughValue,
          recipientExpected: challenge.treasury.addressLower,
          amountRequired: challenge.requiredWei.toString(),
          amountPaid: paidWei.toString()
        }
      };
    }

    if (redeemedTxHashes.has(normalizedKey)) {
      return {
        status: 'REJECTED',
        httpCode: 403,
        payload: {
          error: 'Transaction hash already redeemed'
        }
      };
    }

    const blockNumber = receipt.blockNumber ? Number(BigInt(receipt.blockNumber)) : 0;
    const verifiedAt = new Date().toISOString();
    const record: RedeemedM2MPaymentRecord = {
      txHash: normalizedKey,
      chain,
      from: String(tx.from || '').toLowerCase(),
      recipient: challenge.treasury.addressLower,
      valueWei: paidWei.toString(),
      valueEth: formatWeiToEthString(paidWei),
      amountRequiredWei: challenge.requiredWei.toString(),
      blockNumber,
      resourcePath,
      verifiedAt
    };

    redeemedTxHashes.add(normalizedKey);
    redeemedRecords.push(record);
    persistRedeemedStore();

    try {
      appendPartnerflowEvent({
        type: 'M2M_PAYMENT_SETTLED',
        domain: options?.domain || 'drsdairfna.online',
        timestamp: verifiedAt,
        anchoredTx: normalizedKey,
        payload: {
          chain,
          from: record.from,
          recipient: record.recipient,
          valueWei: record.valueWei,
          resourcePath
        }
      });
    } catch {}

    try {
      recordM2mInteraction({
        protocol: 'X402_VECTOR_GATE',
        method: 'GET',
        endpoint: resourcePath,
        domain: options?.domain || 'drsdairfna.online',
        httpStatus: 200,
        actorLabel: `M2M-${chain.toUpperCase()} (${record.from.slice(0, 10)})`,
        originAsn: chain === 'base' ? 'BASE-MAINNET' : 'ETH-MAINNET',
        rail: 'ETH_MAINNET',
        demandedUsd: 0.005,
        extractedSvu: 50,
        computeDrainedUsd: 0.001,
        referenceId: normalizedKey,
        verified: true,
        disposition: 'M2M_X_PAYMENT_TX_VERIFIED',
        latencyMs: 1
      });
    } catch {}

    return {
      status: 'VERIFIED',
      httpCode: 200,
      record
    };
  } catch (err: unknown) {
    // Sanitize error details so RPC URLs or API keys never leak to clients
    const rawMsg = err instanceof Error ? err.message : 'RPC verification error';
    const safeMsg = rawMsg.replace(/https?:\/\/[^\s"']+/gi, '[REDACTED_RPC_URL]');
    return {
      status: 'REJECTED',
      httpCode: 502,
      payload: {
        error: 'On-chain RPC verification failed',
        details: safeMsg
      }
    };
  } finally {
    inFlightTxHashes.delete(normalizedKey);
  }
}

/**
 * Express middleware implementing automated M2M HTTP 402 verification via `X-Payment-Tx`.
 */
export function createM2MPaymentGate(options?: { amountRequiredWei?: bigint }) {
  return async function verifyM2MPayment(req: Request, res: Response, next: NextFunction) {
    const txHash = req.headers['x-payment-tx'] as string | undefined;
    const outcome = await evaluateM2MPaymentHeader(txHash, {
      amountRequiredWei: options?.amountRequiredWei,
      resourcePath: req.originalUrl || req.path,
      domain: req.hostname || 'drsdairfna.online'
    });

    if (outcome.status === 'MISSING_HEADER') {
      for (const [k, v] of Object.entries(outcome.headers)) {
        res.setHeader(k, v);
      }
      res.status(402).json(outcome.payload);
      return;
    }

    if (outcome.status === 'REJECTED') {
      if (outcome.httpCode === 402) {
        applyM2M402Headers(res, {
          amountRequiredWei: options?.amountRequiredWei,
          resourcePath: req.originalUrl || req.path
        });
      }
      res.status(outcome.httpCode).json(outcome.payload);
      return;
    }

    (req as Request & { m2mPayment?: RedeemedM2MPaymentRecord }).m2mPayment = outcome.record;
    res.setHeader('X-Payment-Verified-Tx', outcome.record.txHash);
    res.setHeader('X-Payment-Verified-Chain', outcome.record.chain);
    next();
  };
}

export const verifyM2MPayment = createM2MPaymentGate();

export function getM2MPaymentGateStatus() {
  const treasury = resolveTreasuryConfig();
  const rpcCfg = resolveAlchemyConfig();
  let totalWei = 0n;
  for (const rec of redeemedRecords) {
    try {
      totalWei += BigInt(rec.valueWei || '0');
    } catch {}
  }

  return {
    protocol: 'M2M-HTTP-402',
    headerName: 'X-Payment-Tx',
    recipient: treasury.addressLower,
    recipientDisplay: treasury.addressDisplay,
    solanaRecipient: treasury.solanaAddress,
    treasuryEnvConfigured: treasury.configuredInEnv,
    alchemyConfigured: rpcCfg.configured,
    customEthRpcConfigured: rpcCfg.customEthRpcConfigured,
    customSolRpcConfigured: rpcCfg.customSolRpcConfigured,
    alchemyProviderHost: rpcCfg.providerHost,
    solanaProviderHost: rpcCfg.solanaProviderHost,
    chain: rpcCfg.chain,
    amountRequired: DEFAULT_M2M_AMOUNT_REQUIRED_WEI.toString(),
    amountRequiredEth: formatWeiToEthString(DEFAULT_M2M_AMOUNT_REQUIRED_WEI),
    amountRequiredLamports: DEFAULT_M2M_AMOUNT_REQUIRED_LAMPORTS.toString(),
    amountRequiredSol: formatLamportsToSolString(DEFAULT_M2M_AMOUNT_REQUIRED_LAMPORTS),
    redeemedCount: redeemedTxHashes.size,
    totalVerifiedWei: totalWei.toString(),
    totalVerifiedEth: formatWeiToEthString(totalWei),
    explorerBaseUrl: rpcCfg.chain === 'base' ? 'https://basescan.org' : 'https://etherscan.io',
    recentVerifiedPayments: redeemedRecords.slice(-25).reverse()
  };
}

export const m2mPaymentGateRouter = express.Router();

// Read-only status telemetry for operator dashboard (never exposes RPC URLs or secrets)
m2mPaymentGateRouter.get('/api/m2m/payment-gate/status', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    ...getM2MPaymentGateStatus()
  });
});

// Dedicated automated M2M HTTP 402 gated telemetry & vector feed endpoint
m2mPaymentGateRouter.get('/api/m2m/protected-feed', verifyM2MPayment, (req: Request, res: Response) => {
  const payment = (req as Request & { m2mPayment?: RedeemedM2MPaymentRecord }).m2mPayment;
  res.json({
    ok: true,
    access: 'M2M_ONCHAIN_VERIFIED',
    protocol: 'M2M-HTTP-402',
    payment: payment || null,
    timestamp: new Date().toISOString(),
    feed: {
      isni: '0000 0005 2901 4366',
      node: 'DRS-Telemetry-Alpha-01',
      items: [
        { isrc: 'CBEYJ2589683', title: 'I Wish', licenseTier: 'M2M_COMMERCIAL_SINGLE_FETCH' },
        { isrc: 'CBF8B2555668', title: 'Indigenous', licenseTier: 'M2M_COMMERCIAL_SINGLE_FETCH' },
        { isrc: 'CACWV2622722', title: 'Mariachi Sovereign', licenseTier: 'M2M_COMMERCIAL_SINGLE_FETCH' }
      ]
    }
  });
});
