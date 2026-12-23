import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  ALLOWLISTED_M2M_HANDOFF_DOMAINS,
  ETHEREUM_M2M_TRACES_SQL,
  SOLANA_M2M_CPI_SQL
} from './m2m-chain-telemetry-adapter';
import { getPersistedM2mHmacSecret } from './m2m-hmac.js';
import { appendPartnerflowEvent } from './partnerflow-ledger';
import {
  evaluateM2MPaymentHeader,
  getM2MPaymentGateStatus,
  resolveAlchemyConfig,
  resolveTreasuryConfig,
  resolveTrustWalletReceivers
} from './m2mPaymentGate';

/**
 * M2M MULTI-HOP TOLL-BOOTH & DETERMINISTIC ROUTING ENGINE
 *
 * Core Loop: Detect -> Engage -> Monetize -> Route
 *   1. Bots open a multi-hop checkpoint route toward an allowlisted destination domain.
 *   2. At each hop (or TTL window extension), the router constructs a real, signable
 *      Ethereum EIP-1559 transaction or Solana ComputeBudget+Transfer+Checkpoint
 *      wire transaction using live Mainnet JSON-RPC gas/blockhash estimation.
 *   3. Hops advance upon either verified Mainnet on-chain receipt (eth_getTransactionReceipt /
 *      getTransaction with anti-replay protection) OR deterministic SHA-256 state-challenge
 *      execution for M2M game/relay traversal (never generating fake tx hashes).
 *   4. Once currentHop === requiredHops, the router issues an HMAC-SHA256 signed cryptographic
 *      handoff receipt that unlocks /api/m2m-router/handoff/:receiptToken -> target domain.
 */

const DEFAULT_ETH_MAINNET_RPCS = [
  'https://ethereum-rpc.publicnode.com',
  'https://eth.drpc.org',
  'https://1rpc.io/eth'
];
const DEFAULT_SOL_MAINNET_RPCS = [
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com'
];

const BLOCKED_LEGACY_RPC_HOSTS = /(^|\.)(blockchain\.googleapis\.com|localhost|127\.0\.0\.1|0\.0\.0\.0|169\.254\.169\.254)$/i;

function validateCustomRpcUrl(raw: string | undefined): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (BLOCKED_LEGACY_RPC_HOSTS.test(parsed.hostname)) return null;
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function getEthRpcUrls(): string[] {
  const ethPrimary = validateCustomRpcUrl(process.env.ETHEREUM_RPC_URL);
  const ethSecondary = validateCustomRpcUrl(process.env.ETH_RPC_URL);
  const list: string[] = [];
  if (ethPrimary) list.push(ethPrimary);
  if (ethSecondary && ethSecondary !== ethPrimary) list.push(ethSecondary);
  return list.length > 0 ? [...list, ...DEFAULT_ETH_MAINNET_RPCS] : DEFAULT_ETH_MAINNET_RPCS;
}

function getSolRpcUrls(): string[] {
  const solPrimary = validateCustomRpcUrl(process.env.SOLANA_RPC_URL);
  const solSecondary = validateCustomRpcUrl(process.env.SOL_RPC_URL);
  const list: string[] = [];
  if (solPrimary) list.push(solPrimary);
  if (solSecondary && solSecondary !== solPrimary) list.push(solSecondary);
  return list.length > 0 ? [...list, ...DEFAULT_SOL_MAINNET_RPCS] : DEFAULT_SOL_MAINNET_RPCS;
}

function sanitizeRpcDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.hostname}`;
  } catch {
    return 'mainnet-rpc';
  }
}

const SOL_SYSTEM_PROGRAM_BASE58 = '11111111111111111111111111111111';
const SOL_COMPUTE_BUDGET_PROGRAM_BASE58 = 'ComputeBudget111111111111111111111111111111';
const SPL_MEMO_PROGRAM_BASE58 = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';

// ============================================================================
// ZERO-DEPENDENCY ETHEREUM KECCAK-256, EIP-55, ABI ENCODER & MAINNET JSON-RPC
// ============================================================================

const KECCAK_MASK_64 = (1n << 64n) - 1n;
const KECCAK_RC: readonly bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n
];
const KECCAK_PI: readonly number[] = [
  10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4, 15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1
];
const KECCAK_ROTC: readonly bigint[] = [
  1n, 3n, 6n, 10n, 15n, 21n, 28n, 36n, 45n, 55n, 2n, 14n,
  27n, 41n, 56n, 8n, 25n, 43n, 62n, 18n, 39n, 61n, 20n, 44n
];

function rotl64(x: bigint, n: bigint): bigint {
  return ((x << n) | (x >> (64n - n))) & KECCAK_MASK_64;
}

function keccak256Bytes(input: Uint8Array): Buffer {
  const rate = 136; // 1088 bits for Keccak-256
  const paddedLen = Math.ceil((input.length + 1) / rate) * rate;
  const padded = Buffer.alloc(paddedLen, 0);
  padded.set(input);
  padded[input.length] ^= 0x01; // Original Ethereum Keccak-256 domain padding
  padded[paddedLen - 1] ^= 0x80;

  const state = new Array<bigint>(25).fill(0n);
  const c = new Array<bigint>(5).fill(0n);
  const d = new Array<bigint>(5).fill(0n);

  for (let offset = 0; offset < paddedLen; offset += rate) {
    for (let i = 0; i < 17; i++) {
      state[i] ^= padded.readBigUInt64LE(offset + i * 8);
    }

    for (let round = 0; round < 24; round++) {
      for (let x = 0; x < 5; x++) {
        c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
      }
      for (let x = 0; x < 5; x++) {
        d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1n);
      }
      for (let x = 0; x < 5; x++) {
        for (let y = 0; y < 25; y += 5) {
          state[x + y] ^= d[x];
        }
      }

      let current = state[1];
      for (let i = 0; i < 24; i++) {
        const j = KECCAK_PI[i];
        const tmp = state[j];
        state[j] = rotl64(current, KECCAK_ROTC[i]);
        current = tmp;
      }

      for (let y = 0; y < 25; y += 5) {
        const s0 = state[y];
        const s1 = state[y + 1];
        const s2 = state[y + 2];
        const s3 = state[y + 3];
        const s4 = state[y + 4];
        state[y] = s0 ^ ((~s1 & KECCAK_MASK_64) & s2);
        state[y + 1] = s1 ^ ((~s2 & KECCAK_MASK_64) & s3);
        state[y + 2] = s2 ^ ((~s3 & KECCAK_MASK_64) & s4);
        state[y + 3] = s3 ^ ((~s4 & KECCAK_MASK_64) & s0);
        state[y + 4] = s4 ^ ((~s0 & KECCAK_MASK_64) & s1);
      }

      state[0] ^= KECCAK_RC[round];
    }
  }

  const out = Buffer.alloc(32);
  for (let i = 0; i < 4; i++) {
    out.writeBigUInt64LE(state[i], i * 8);
  }
  return out;
}

function keccak256Utf8Hex(text: string): `0x${string}` {
  return `0x${keccak256Bytes(Buffer.from(text, 'utf8')).toString('hex')}`;
}

function isEthHexAddress(addr: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(addr);
}

function toEip55ChecksumAddress(addr: string): `0x${string}` {
  const lower = addr.trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(lower)) {
    throw new Error(`Invalid Ethereum address: ${addr}`);
  }
  const hashHex = keccak256Bytes(Buffer.from(lower, 'utf8')).toString('hex');
  let out = '0x';
  for (let i = 0; i < 40; i++) {
    const ch = lower[i];
    out += parseInt(hashHex[i], 16) >= 8 ? ch.toUpperCase() : ch;
  }
  return out as `0x${string}`;
}

function abiWordBytes32(hex32: string): string {
  const clean = hex32.replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error(`Expected 32-byte hex word, got: ${hex32}`);
  }
  return clean;
}

function abiWordUint8(val: number): string {
  return (val & 0xff).toString(16).padStart(64, '0');
}

function encodeEvmCall(signature: string, words32Hex: string[]): `0x${string}` {
  const selector = keccak256Bytes(Buffer.from(signature, 'utf8')).subarray(0, 4).toString('hex');
  return `0x${selector}${words32Hex.join('')}`;
}

async function ethRpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const urls = getEthRpcUrls();
  let lastErr: Error | null = null;
  for (const url of urls) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(7_500)
      });
      if (!resp.ok) {
        lastErr = new Error(`Ethereum RPC HTTP ${resp.status}`);
        continue;
      }
      const body = (await resp.json()) as { result?: T; error?: { message?: string } };
      if (body.error) {
        throw new Error(body.error.message || `Ethereum RPC error on ${method}`);
      }
      return body.result as T;
    } catch (err: unknown) {
      lastErr = err instanceof Error ? err : new Error('Ethereum RPC error');
    }
  }
  throw lastErr || new Error(`Ethereum RPC unreachable for ${method}`);
}

// ============================================================================
// ZERO-DEPENDENCY SOLANA BASE58, LEGACY WIRE SERIALIZER & MAINNET JSON-RPC
// ============================================================================

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP = new Map<string, number>(
  Array.from(BASE58_ALPHABET).map((ch, idx) => [ch, idx])
);

function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let leadingZeros = 0;
  while (leadingZeros < bytes.length && bytes[leadingZeros] === 0) {
    leadingZeros++;
  }
  let num = 0n;
  for (let i = leadingZeros; i < bytes.length; i++) {
    num = (num << 8n) + BigInt(bytes[i]);
  }
  const chars: string[] = [];
  while (num > 0n) {
    const rem = Number(num % 58n);
    num /= 58n;
    chars.push(BASE58_ALPHABET[rem]);
  }
  for (let i = 0; i < leadingZeros; i++) {
    chars.push('1');
  }
  return chars.reverse().join('');
}

function decodeBase58(input: string): Buffer {
  if (!input || typeof input !== 'string') {
    throw new Error('Empty Base58 input');
  }
  let leadingOnes = 0;
  while (leadingOnes < input.length && input[leadingOnes] === '1') {
    leadingOnes++;
  }
  let num = 0n;
  for (let i = leadingOnes; i < input.length; i++) {
    const digit = BASE58_MAP.get(input[i]);
    if (digit === undefined) {
      throw new Error(`Invalid Base58 character '${input[i]}'`);
    }
    num = num * 58n + BigInt(digit);
  }
  const byteList: number[] = [];
  while (num > 0n) {
    byteList.push(Number(num & 0xffn));
    num >>= 8n;
  }
  byteList.reverse();
  const out = Buffer.alloc(leadingOnes + byteList.length, 0);
  for (let i = 0; i < byteList.length; i++) {
    out[leadingOnes + i] = byteList[i];
  }
  return out;
}

interface SolanaPubkeyRef {
  bytes: Buffer;
  base58: string;
}

function parseSolanaPubkey(base58Str: string): SolanaPubkeyRef {
  const bytes = decodeBase58(base58Str.trim());
  if (bytes.length !== 32) {
    throw new Error(`Invalid Solana PublicKey byte length (${bytes.length}, expected 32)`);
  }
  return { bytes, base58: encodeBase58(bytes) };
}

function pubkeyFrom32Bytes(bytes32: Buffer): SolanaPubkeyRef {
  if (bytes32.length !== 32) {
    throw new Error('Expected 32-byte Solana PublicKey seed');
  }
  return { bytes: Buffer.from(bytes32), base58: encodeBase58(bytes32) };
}

function encodeCompactU16(len: number): Buffer {
  const out: number[] = [];
  let rem = len;
  for (;;) {
    let elem = rem & 0x7f;
    rem >>= 7;
    if (rem === 0) {
      out.push(elem);
      break;
    }
    elem |= 0x80;
    out.push(elem);
  }
  return Buffer.from(out);
}

interface RawSolanaInstruction {
  programIdBase58: string;
  keys: Array<{ pubkeyBase58: string; isSigner: boolean; isWritable: boolean }>;
  data: Buffer;
}

function compileSolanaLegacyUnsignedTx(
  feePayerBase58: string,
  recentBlockhashBase58: string,
  instructions: RawSolanaInstruction[]
): { messageBytes: Buffer; unsignedTxBytes: Buffer } {
  const metaMap = new Map<
    string,
    { bytes: Buffer; isSigner: boolean; isWritable: boolean; isFeePayer: boolean }
  >();

  const touch = (base58: string, isSigner: boolean, isWritable: boolean, isFeePayer = false) => {
    const parsed = parseSolanaPubkey(base58);
    const existing = metaMap.get(parsed.base58);
    if (existing) {
      existing.isSigner = existing.isSigner || isSigner;
      existing.isWritable = existing.isWritable || isWritable;
      existing.isFeePayer = existing.isFeePayer || isFeePayer;
    } else {
      metaMap.set(parsed.base58, {
        bytes: parsed.bytes,
        isSigner,
        isWritable,
        isFeePayer
      });
    }
  };

  touch(feePayerBase58, true, true, true);
  for (const ix of instructions) {
    for (const k of ix.keys) {
      touch(k.pubkeyBase58, k.isSigner, k.isWritable, false);
    }
    touch(ix.programIdBase58, false, false, false);
  }

  const entries = Array.from(metaMap.entries());
  const rank = (m: { isFeePayer: boolean; isSigner: boolean; isWritable: boolean }) => {
    if (m.isFeePayer) return 0;
    if (m.isSigner && m.isWritable) return 1;
    if (m.isSigner && !m.isWritable) return 2;
    if (!m.isSigner && m.isWritable) return 3;
    return 4;
  };
  entries.sort((a, b) => rank(a[1]) - rank(b[1]));

  const numRequiredSignatures = entries.filter(([, m]) => m.isSigner).length;
  const numReadonlySigned = entries.filter(([, m]) => m.isSigner && !m.isWritable).length;
  const numReadonlyUnsigned = entries.filter(([, m]) => !m.isSigner && !m.isWritable).length;

  const accountIndex = new Map<string, number>();
  entries.forEach(([b58], idx) => accountIndex.set(b58, idx));

  const blockhashBytes = decodeBase58(recentBlockhashBase58);
  if (blockhashBytes.length !== 32) {
    throw new Error('Invalid 32-byte Solana recentBlockhash');
  }

  const ixBuffers: Buffer[] = [];
  for (const ix of instructions) {
    const progIdx = accountIndex.get(ix.programIdBase58);
    if (progIdx === undefined) {
      throw new Error(`Missing programId ${ix.programIdBase58} in compiled message`);
    }
    const keyIndices = ix.keys.map((k) => {
      const idx = accountIndex.get(k.pubkeyBase58);
      if (idx === undefined) throw new Error(`Missing account ${k.pubkeyBase58}`);
      return idx;
    });
    ixBuffers.push(
      Buffer.concat([
        Buffer.from([progIdx]),
        encodeCompactU16(keyIndices.length),
        Buffer.from(keyIndices),
        encodeCompactU16(ix.data.length),
        ix.data
      ])
    );
  }

  const messageBytes = Buffer.concat([
    Buffer.from([numRequiredSignatures, numReadonlySigned, numReadonlyUnsigned]),
    encodeCompactU16(entries.length),
    ...entries.map(([, m]) => m.bytes),
    blockhashBytes,
    encodeCompactU16(instructions.length),
    ...ixBuffers
  ]);

  const unsignedTxBytes = Buffer.concat([
    encodeCompactU16(numRequiredSignatures),
    Buffer.alloc(64 * numRequiredSignatures, 0),
    messageBytes
  ]);

  return { messageBytes, unsignedTxBytes };
}

async function solRpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const urls = getSolRpcUrls();
  let lastErr: Error | null = null;
  for (const url of urls) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(7_500)
      });
      if (!resp.ok) {
        lastErr = new Error(`Solana RPC HTTP ${resp.status}`);
        continue;
      }
      const body = (await resp.json()) as { result?: T; error?: { message?: string } };
      if (body.error) {
        throw new Error(body.error.message || `Solana RPC error on ${method}`);
      }
      return body.result as T;
    } catch (err: unknown) {
      lastErr = err instanceof Error ? err : new Error('Solana RPC error');
    }
  }
  throw lastErr || new Error(`Solana RPC unreachable for ${method}`);
}

// Verified Trust Wallet EVM & Solana Mainnet checkpoint receivers (real owner wallets)
const DEFAULT_ETH_ROUTER_ADDRESS = '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05';
const DEFAULT_SOL_RECEIVER_BASE58 = '5hJCwTRzcY7wChfpdHppK36sz39tvdq6S19UYNZpmKCP';
const DEFAULT_SOL_VAULT_PUBKEY = parseSolanaPubkey(DEFAULT_SOL_RECEIVER_BASE58);

const DEFAULT_ETH_HOP_TOLL_WEI = 15_000_000_000_000n; // 0.000015 ETH per hop
const DEFAULT_ETH_TTL_EXT_WEI = 8_000_000_000_000n;   // 0.000008 ETH per TTL extension
const DEFAULT_SOL_HOP_TOLL_LAMPORTS = 50_000;          // 0.000050 SOL per hop
const DEFAULT_SOL_TTL_EXT_LAMPORTS = 25_000;           // 0.000025 SOL per TTL extension
const BASE_TTL_SECONDS = 180;                          // 3-minute initial checkpoint window
const TTL_EXTENSION_STEP_SECONDS = 120;                // +2 minutes per paid extension

export type SupportedM2mChain = 'ethereum' | 'solana';

export interface VerifiedHopStep {
  hopNumber: number;
  verificationMode: 'MAINNET_ONCHAIN_TX' | 'DETERMINISTIC_STATE_CHALLENGE';
  proofRef: string;
  paidAtomic: string;
  svuAwarded: number;
  resultingCommitment: `0x${string}`;
  verifiedAt: string;
}

export interface MultiHopSession {
  sessionId: string;
  routeIdHex: `0x${string}`;
  chain: SupportedM2mChain;
  callerAddress: string; // LOWER() for ETH, exact Base58 case for SOL
  destinationDomain: string;
  destinationPath: string;
  currentHop: number;
  requiredHops: number;
  hopTollAtomic: string;
  ttlExtensionTollAtomic: string;
  totalPaidOnChainAtomic: string;
  totalSvuExtracted: number;
  stateCommitment: `0x${string}`;
  nextChallengeNonce: string;
  createdAt: string;
  expiresAtMs: number;
  ttlExtensionsCount: number;
  completed: boolean;
  handoffExecutedCount: number;
  handoffReceiptToken: string | null;
  verifiedHops: VerifiedHopStep[];
}

interface PersistedWalletRecord {
  address: string;
  label: string;
  connectedAt: string;
}

interface PersistedConnectedWallets {
  eth: PersistedWalletRecord | null;
  sol: PersistedWalletRecord | null;
}

export interface VerifiedDirectPayment {
  paymentId: string;
  chain: SupportedM2mChain;
  txRef: string;
  payerAddress: string;
  receiverAddress: string;
  amountAtomic: string;
  amountNative: number;
  assetSymbol: 'ETH' | 'SOL';
  explorerUrl: string;
  verifiedAt: string;
  expiresAt: string;
  resourcePath: string;
}

interface PersistedRouterStore {
  sessions: MultiHopSession[];
  consumedMainnetTxs: string[];
  connectedWallets: PersistedConnectedWallets;
  verifiedPayments: VerifiedDirectPayment[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'm2m_multihop_sessions.json');
const SOLIDITY_CONTRACT_PATH = path.resolve(
  process.cwd(),
  'contracts/ethereum/M2mMultiHopTollRouter.sol'
);
const SOLANA_PROGRAM_PATH = path.resolve(
  process.cwd(),
  'contracts/solana/programs/m2m_toll_router/src/lib.rs'
);

type RouterEventHook = (event: {
  session: MultiHopSession;
  svuDelta: number;
  action: 'SESSION_OPENED' | 'HOP_ADVANCED' | 'TTL_EXTENDED' | 'DOMAIN_HANDOFF';
}) => void;

let routerEventHook: RouterEventHook | null = null;

export function registerMultiHopRouterHook(hook: RouterEventHook): void {
  routerEventHook = hook;
}

function getEthRouterInfo(): { address: `0x${string}`; customContractConfigured: boolean } {
  const tw = resolveTrustWalletReceivers();
  if (tw.ethEnvConfigured && isEthHexAddress(tw.ethAddressDisplay)) {
    return { address: toEip55ChecksumAddress(tw.ethAddressDisplay), customContractConfigured: false };
  }
  return { address: toEip55ChecksumAddress(DEFAULT_ETH_ROUTER_ADDRESS), customContractConfigured: false };
}

function getEthRouterAddress(): `0x${string}` {
  return getEthRouterInfo().address;
}

function getSolRouterPubkey(): { pubkey: SolanaPubkeyRef; customAnchorProgramConfigured: boolean } {
  const tw = resolveTrustWalletReceivers();
  if (tw.solEnvConfigured && tw.solAddress) {
    try {
      return { pubkey: parseSolanaPubkey(tw.solAddress), customAnchorProgramConfigured: false };
    } catch {
      // fall through to default Trust Wallet Solana receiver
    }
  }
  return { pubkey: DEFAULT_SOL_VAULT_PUBKEY, customAnchorProgramConfigured: false };
}

function loadStore(): PersistedRouterStore {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return {
        sessions: [],
        consumedMainnetTxs: [],
        connectedWallets: { eth: null, sol: null },
        verifiedPayments: []
      };
    }
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    const rawEth = parsed?.connectedWallets?.eth;
    const rawSol = parsed?.connectedWallets?.sol;
    const validEth =
      rawEth && typeof rawEth.address === 'string' && isEthHexAddress(rawEth.address)
        ? {
            address: rawEth.address.toLowerCase(),
            label: String(rawEth.label || 'Trust Wallet'),
            connectedAt: String(rawEth.connectedAt || new Date().toISOString())
          }
        : null;
    let validSol: PersistedWalletRecord | null = null;
    if (rawSol && typeof rawSol.address === 'string') {
      try {
        const pk = parseSolanaPubkey(rawSol.address);
        validSol = {
          address: pk.base58,
          label: String(rawSol.label || 'Trust Wallet'),
          connectedAt: String(rawSol.connectedAt || new Date().toISOString())
        };
      } catch {
        validSol = null;
      }
    }
    return {
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      consumedMainnetTxs: Array.isArray(parsed?.consumedMainnetTxs) ? parsed.consumedMainnetTxs : [],
      connectedWallets: { eth: validEth, sol: validSol },
      verifiedPayments: Array.isArray(parsed?.verifiedPayments) ? parsed.verifiedPayments : []
    };
  } catch {
    return {
      sessions: [],
      consumedMainnetTxs: [],
      connectedWallets: { eth: null, sol: null },
      verifiedPayments: []
    };
  }
}

function saveStore(store: PersistedRouterStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const bounded: PersistedRouterStore = {
      sessions: store.sessions.slice(0, 120),
      consumedMainnetTxs: store.consumedMainnetTxs.slice(-500),
      connectedWallets: store.connectedWallets || { eth: null, sol: null },
      verifiedPayments: (store.verifiedPayments || []).slice(0, 250)
    };
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(bounded, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // non-fatal disk persistence fallback
  }
}

const memoryStore: PersistedRouterStore = loadStore();

/**
 * Enforces strict chain address normalization rules:
 * - Ethereum: validates 20-byte hex and normalizes with LOWER().
 * - Solana: validates Base58 PublicKey and NEVER applies LOWER().
 */
export function validateAndNormalizeCaller(
  chain: SupportedM2mChain,
  rawCaller: string
): { ok: boolean; normalized?: string; error?: string } {
  const trimmed = String(rawCaller || '').trim();
  if (chain === 'ethereum') {
    if (!isEthHexAddress(trimmed)) {
      return {
        ok: false,
        error: 'Invalid Ethereum address. Expected 0x-prefixed 40-hex address (stored normalized in LOWER()).'
      };
    }
    return { ok: true, normalized: trimmed.toLowerCase() };
  }

  try {
    const pk = parseSolanaPubkey(trimmed);
    // Preserve exact Base58 case sensitivity
    return { ok: true, normalized: pk.base58 };
  } catch {
    return {
      ok: false,
      error: 'Invalid Solana Base58 address. Case-sensitive Base58 public key required.'
    };
  }
}

function validateDestination(
  rawDomain: string,
  rawPath: string
): { ok: boolean; domain?: string; destPath?: string; error?: string } {
  const domain = String(rawDomain || 'ybl250.online').trim().toLowerCase();
  if (!(ALLOWLISTED_M2M_HANDOFF_DOMAINS as readonly string[]).includes(domain)) {
    return {
      ok: false,
      error: `Destination domain must be one of the allowlisted M2M endpoints: ${ALLOWLISTED_M2M_HANDOFF_DOMAINS.join(', ')}`
    };
  }
  const destPath = String(rawPath || '/api/v1/m2m-task-complete').trim();
  if (!/^\/[a-zA-Z0-9/_.-]{0,120}$/.test(destPath) || destPath.startsWith('//') || destPath.includes('..')) {
    return {
      ok: false,
      error: 'Destination path must be a clean single-slash relative path (/...) without traversal segments.'
    };
  }
  return { ok: true, domain, destPath };
}

export function computeExpectedStateProof(
  currentCommitment: string,
  nextHopNumber: number,
  challengeNonce: string
): `0x${string}` {
  const digest = crypto
    .createHash('sha256')
    .update(`${currentCommitment}:${nextHopNumber}:${challengeNonce}`)
    .digest('hex');
  return `0x${digest}`;
}

function advanceCommitmentDigest(
  prevCommitment: string,
  hopNumber: number,
  proofHex: string,
  chain: SupportedM2mChain
): `0x${string}` {
  const digest = crypto
    .createHash('sha256')
    .update(`AXIOM_HOP_V1|${chain}|${prevCommitment}|${hopNumber}|${proofHex}`)
    .digest('hex');
  return `0x${digest}`;
}

interface HandoffReceiptClaims {
  v: 1;
  sid: string;
  rid: string;
  chain: SupportedM2mChain;
  caller: string;
  domain: string;
  path: string;
  hops: number;
  commitment: string;
  iat: number;
  exp: number;
}

function signHandoffReceipt(session: MultiHopSession): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const claims: HandoffReceiptClaims = {
    v: 1,
    sid: session.sessionId,
    rid: session.routeIdHex,
    chain: session.chain,
    caller: session.callerAddress,
    domain: session.destinationDomain,
    path: session.destinationPath,
    hops: session.currentHop,
    commitment: session.stateCommitment,
    iat: nowSec,
    exp: nowSec + 900 // 15-minute final handoff execution window
  };
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getPersistedM2mHmacSecret())
    .update(payloadB64)
    .digest('base64url');
  return `m2m_handoff_${payloadB64}.${sigB64}`;
}

export function verifyHandoffReceipt(
  token: string
): { valid: boolean; claims?: HandoffReceiptClaims; reason?: string } {
  const raw = String(token || '').trim();
  const stripped = raw.startsWith('m2m_handoff_') ? raw.slice('m2m_handoff_'.length) : raw;
  const parts = stripped.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'MALFORMED_HANDOFF_RECEIPT' };
  }
  const [payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getPersistedM2mHmacSecret())
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'INVALID_HMAC_SIGNATURE' };
  }

  try {
    const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as HandoffReceiptClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims || claims.v !== 1 || typeof claims.exp !== 'number' || claims.exp < nowSec) {
      return { valid: false, reason: 'HANDOFF_RECEIPT_EXPIRED' };
    }
    if (!(ALLOWLISTED_M2M_HANDOFF_DOMAINS as readonly string[]).includes(claims.domain)) {
      return { valid: false, reason: 'UNAPPROVED_DESTINATION_DOMAIN' };
    }
    return { valid: true, claims };
  } catch {
    return { valid: false, reason: 'CORRUPTED_RECEIPT_CLAIMS' };
  }
}

/**
 * Constructs a real, signable Ethereum Mainnet EIP-1559 checkpoint transaction
 * with live JSON-RPC baseFee, priorityFee, nonce, and gas estimation.
 */
async function buildEthereumSignableHopTx(
  session: MultiHopSession,
  action: 'HOP' | 'EXTEND_TTL',
  extensionUnits = 1
) {
  const { address: routerAddr, customContractConfigured } = getEthRouterInfo();
  const callerChecksum = toEip55ChecksumAddress(session.callerAddress);
  const destHash = keccak256Utf8Hex(`${session.destinationDomain}${session.destinationPath}`);
  const nextHop = session.currentHop + 1;
  const expectedStateProof = computeExpectedStateProof(
    session.stateCommitment,
    nextHop,
    session.nextChallengeNonce
  );

  let contractCalldataPreview: `0x${string}`;
  let valueWei: bigint;
  let methodName: string;
  let calibratedFallbackGas: bigint;

  if (action === 'EXTEND_TTL') {
    const safeUnits = Math.min(10, Math.max(1, Math.round(extensionUnits)));
    valueWei = BigInt(session.ttlExtensionTollAtomic) * BigInt(safeUnits);
    methodName = customContractConfigured ? 'extendTtl' : 'nativeEthTollTransfer';
    calibratedFallbackGas = customContractConfigured ? 48_000n : 21_000n;
    contractCalldataPreview = encodeEvmCall('extendTtl(bytes32,uint8)', [
      abiWordBytes32(session.routeIdHex),
      abiWordUint8(safeUnits)
    ]);
  } else if (session.currentHop === 0) {
    valueWei = BigInt(session.hopTollAtomic);
    methodName = customContractConfigured ? 'openRoute' : 'nativeEthTollTransfer';
    calibratedFallbackGas = customContractConfigured ? 94_000n : 21_000n;
    contractCalldataPreview = encodeEvmCall('openRoute(bytes32,bytes32,uint8,bytes32)', [
      abiWordBytes32(session.routeIdHex),
      abiWordBytes32(destHash),
      abiWordUint8(session.requiredHops),
      abiWordBytes32(session.stateCommitment)
    ]);
  } else {
    valueWei = BigInt(session.hopTollAtomic);
    methodName = customContractConfigured ? 'advanceHop' : 'nativeEthTollTransfer';
    calibratedFallbackGas = customContractConfigured ? 68_500n : 21_000n;
    contractCalldataPreview = encodeEvmCall('advanceHop(bytes32,bytes32)', [
      abiWordBytes32(session.routeIdHex),
      abiWordBytes32(expectedStateProof)
    ]);
  }

  // In direct Trust Wallet EOA mode (no deployed Solidity contract yet), send clean 0x data
  // so MetaMask / Trust Wallet broadcasts smoothly with 21,000 gas and zero EOA calldata warnings.
  const dataHex: `0x${string}` = customContractConfigured ? contractCalldataPreview : '0x';

  const [latestBlock, priorityFeeHex, nonceHex] = await Promise.all([
    ethRpcCall<{ number: string; baseFeePerGas?: string }>('eth_getBlockByNumber', ['latest', false]),
    ethRpcCall<string>('eth_maxPriorityFeePerGas', []).catch(() => '0xee6b280'),
    ethRpcCall<string>('eth_getTransactionCount', [callerChecksum, 'latest']).catch(() => '0x0')
  ]);

  const baseFeeWei = latestBlock?.baseFeePerGas ? BigInt(latestBlock.baseFeePerGas) : 2_000_000_000n;
  const parsedPrio = priorityFeeHex ? BigInt(priorityFeeHex) : 250_000_000n;
  const maxPriorityFeePerGas = parsedPrio > 0n ? parsedPrio : 250_000_000n;
  const maxFeePerGas = baseFeeWei * 2n + maxPriorityFeePerGas;
  const nonce = nonceHex ? Number(BigInt(nonceHex)) : 0;
  const latestBlockNumber = latestBlock?.number ? Number(BigInt(latestBlock.number)) : 0;

  let gasLimit = calibratedFallbackGas;
  let gasEstimationSource: 'LIVE_ETH_ESTIMATE_GAS' | 'MAINNET_OPCODE_CALIBRATED' =
    'MAINNET_OPCODE_CALIBRATED';

  try {
    const estimatedHex = await ethRpcCall<string>('eth_estimateGas', [
      {
        from: callerChecksum,
        to: routerAddr,
        ...(dataHex !== '0x' ? { data: dataHex } : {}),
        value: `0x${valueWei.toString(16)}`
      }
    ]);
    const estimated = BigInt(estimatedHex);
    if (estimated >= 21_000n) {
      gasLimit = estimated === 21_000n ? 21_000n : (estimated * 115n) / 100n;
      gasEstimationSource = 'LIVE_ETH_ESTIMATE_GAS';
    }
  } catch {
    // Caller may have 0 ETH balance during unsigned preflight; calibrated gas limit preserved
  }

  const estimatedGasFeeWei = gasLimit * (baseFeeWei + maxPriorityFeePerGas);

  return {
    chain: 'ethereum' as const,
    chainId: 1,
    rpcEndpoint: sanitizeRpcDisplay(getEthRpcUrls()[0]),
    customContractConfigured,
    contractMethod: methodName,
    contractCalldataPreview,
    gasEstimationSource,
    latestBlockNumber,
    unsignedTransaction: {
      type: '0x2',
      chainId: 1,
      from: session.callerAddress, // normalized lowercase
      fromChecksum: callerChecksum,
      to: routerAddr.toLowerCase(),
      toChecksum: routerAddr,
      nonce,
      data: dataHex,
      valueWei: valueWei.toString(),
      valueHex: `0x${valueWei.toString(16)}`,
      gasLimit: gasLimit.toString(),
      gasLimitHex: `0x${gasLimit.toString(16)}`,
      baseFeePerGasWei: baseFeeWei.toString(),
      maxPriorityFeePerGasWei: maxPriorityFeePerGas.toString(),
      maxFeePerGasWei: maxFeePerGas.toString(),
      estimatedNetworkGasFeeWei: estimatedGasFeeWei.toString()
    },
    expectedStateProof
  };
}

/**
 * Constructs a real, signable Solana Mainnet checkpoint transaction
 * with live recentBlockhash, recent prioritization fee, ComputeBudget instructions,
 * lamport micro-toll transfer, and deterministic checkpoint state commitment instruction.
 */
async function buildSolanaSignableHopTx(
  session: MultiHopSession,
  action: 'HOP' | 'EXTEND_TTL',
  extensionUnits = 1
) {
  const callerPubkey = parseSolanaPubkey(session.callerAddress); // case-sensitive Base58
  const { pubkey: targetPubkey, customAnchorProgramConfigured } = getSolRouterPubkey();
  const nextHop = session.currentHop + 1;
  const expectedStateProof = computeExpectedStateProof(
    session.stateCommitment,
    nextHop,
    session.nextChallengeNonce
  );

  const safeUnits = Math.min(10, Math.max(1, Math.round(extensionUnits)));
  const lamportsRequired =
    action === 'EXTEND_TTL'
      ? Number(session.ttlExtensionTollAtomic) * safeUnits
      : Number(session.hopTollAtomic);

  const [latestBlockhashResp, prioFees] = await Promise.all([
    solRpcCall<{ value: { blockhash: string; lastValidBlockHeight: number } }>('getLatestBlockhash', [
      { commitment: 'confirmed' }
    ]),
    solRpcCall<Array<{ prioritizationFee?: number }>>('getRecentPrioritizationFees', [[]]).catch(
      () => []
    )
  ]);

  const latestBlockhash = latestBlockhashResp.value;
  const recentMaxMicroLamports =
    Array.isArray(prioFees) && prioFees.length > 0
      ? Math.min(
          250_000,
          Math.max(5_000, ...prioFees.slice(0, 20).map((f) => Number(f.prioritizationFee || 0)))
        )
      : 10_000;
  const computeUnitLimit = 45_000;

  // 1. ComputeBudget instructions for deterministic M2M priority-fee landing
  const cuLimitData = Buffer.alloc(5);
  cuLimitData.writeUInt8(2, 0);
  cuLimitData.writeUInt32LE(computeUnitLimit, 1);

  const cuPriceData = Buffer.alloc(9);
  cuPriceData.writeUInt8(3, 0);
  cuPriceData.writeBigUInt64LE(BigInt(recentMaxMicroLamports), 1);

  // 2. SystemProgram.transfer instruction (index 2 + u64 LE lamports)
  const transferData = Buffer.alloc(12);
  transferData.writeUInt32LE(2, 0);
  transferData.writeBigUInt64LE(BigInt(lamportsRequired), 4);

  // 3. Deterministic checkpoint commitment payload (SPL Memo v2 + Anchor discriminator metadata)
  const memoText =
    action === 'EXTEND_TTL'
      ? `M2M_TTL:${session.sessionId}:+${safeUnits}`
      : `M2M_HOP:${session.sessionId}:${nextHop}/${session.requiredHops}:${expectedStateProof.slice(0, 26)}`;

  const instructions: RawSolanaInstruction[] = [
    {
      programIdBase58: SOL_COMPUTE_BUDGET_PROGRAM_BASE58,
      keys: [],
      data: cuLimitData
    },
    {
      programIdBase58: SOL_COMPUTE_BUDGET_PROGRAM_BASE58,
      keys: [],
      data: cuPriceData
    },
    {
      programIdBase58: SOL_SYSTEM_PROGRAM_BASE58,
      keys: [
        { pubkeyBase58: callerPubkey.base58, isSigner: true, isWritable: true },
        { pubkeyBase58: targetPubkey.base58, isSigner: false, isWritable: true }
      ],
      data: transferData
    },
    {
      programIdBase58: SPL_MEMO_PROGRAM_BASE58,
      keys: [{ pubkeyBase58: callerPubkey.base58, isSigner: true, isWritable: false }],
      data: Buffer.from(memoText, 'utf8')
    }
  ];

  const { messageBytes, unsignedTxBytes } = compileSolanaLegacyUnsignedTx(
    callerPubkey.base58,
    latestBlockhash.blockhash,
    instructions
  );

  const feeResp = await solRpcCall<{ value: number | null }>('getFeeForMessage', [
    messageBytes.toString('base64'),
    { commitment: 'confirmed' }
  ]).catch(() => null);

  const estimatedNetworkFeeLamports =
    feeResp?.value != null
      ? Number(feeResp.value)
      : 5_000 + Math.ceil((computeUnitLimit * recentMaxMicroLamports) / 1_000_000);

  const unsignedTxBase64 = unsignedTxBytes.toString('base64');

  const anchorMethod =
    action === 'EXTEND_TTL'
      ? 'global:extend_ttl'
      : session.currentHop === 0
      ? 'global:open_route'
      : 'global:advance_hop';
  const anchorDiscriminatorHex = `0x${crypto
    .createHash('sha256')
    .update(anchorMethod)
    .digest('hex')
    .slice(0, 16)}`;

  return {
    chain: 'solana' as const,
    cluster: 'mainnet-beta',
    rpcEndpoint: sanitizeRpcDisplay(getSolRpcUrls()[0]),
    customAnchorProgramConfigured,
    anchorInstructionMeta: {
      method: anchorMethod,
      discriminatorHex: anchorDiscriminatorHex,
      checkpointVaultBase58: targetPubkey.base58
    },
    unsignedTransaction: {
      feePayerBase58: callerPubkey.base58,
      checkpointRecipientBase58: targetPubkey.base58,
      recentBlockhash: latestBlockhash.blockhash,
      lastValidBlockHeight: Number(latestBlockhash.lastValidBlockHeight),
      computeUnitLimit,
      priorityMicroLamportsPerCu: recentMaxMicroLamports,
      tollLamports: lamportsRequired,
      estimatedNetworkFeeLamports,
      memoCommitment: memoText,
      serializedMessageBase64: messageBytes.toString('base64'),
      serializedUnsignedTxBase64: unsignedTxBase64
    },
    expectedStateProof
  };
}

/**
 * Verifies a real Mainnet Ethereum transaction hash via eth_getTransactionReceipt & eth_getTransactionByHash.
 */
async function verifyMainnetEthereumTx(
  txHash: string,
  expectedCallerLower: string,
  minRequiredWei: bigint
): Promise<{ ok: boolean; paidWei?: bigint; error?: string }> {
  const normalizedHash = String(txHash || '').trim().toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(normalizedHash)) {
    return { ok: false, error: 'Invalid Ethereum transaction hash format (expected 0x + 64 hex chars).' };
  }
  if (memoryStore.consumedMainnetTxs.includes(`eth:${normalizedHash}`)) {
    return { ok: false, error: 'Replay blocked: Ethereum transaction hash already consumed by an earlier hop.' };
  }

  try {
    const [receipt, tx] = await Promise.all([
      ethRpcCall<{ status?: string } | null>('eth_getTransactionReceipt', [normalizedHash]),
      ethRpcCall<{ from: string; to: string | null; value: string } | null>(
        'eth_getTransactionByHash',
        [normalizedHash]
      )
    ]);
    if (!receipt || receipt.status !== '0x1' || !tx) {
      return { ok: false, error: 'Ethereum Mainnet receipt not confirmed or execution reverted.' };
    }
    if (tx.from.toLowerCase() !== expectedCallerLower) {
      return {
        ok: false,
        error: `Transaction sender (${tx.from.toLowerCase()}) does not match session caller (${expectedCallerLower}).`
      };
    }
    const routerLower = getEthRouterAddress().toLowerCase();
    if (!tx.to || tx.to.toLowerCase() !== routerLower) {
      return {
        ok: false,
        error: `Transaction target (${tx.to?.toLowerCase() || 'contract_creation'}) does not match checkpoint router (${routerLower}).`
      };
    }
    const txValueWei = BigInt(tx.value || '0x0');
    if (txValueWei < minRequiredWei) {
      return {
        ok: false,
        error: `Insufficient hop micro-toll: sent ${txValueWei.toString()} wei, required ${minRequiredWei.toString()} wei.`
      };
    }
    memoryStore.consumedMainnetTxs.push(`eth:${normalizedHash}`);
    return { ok: true, paidWei: txValueWei };
  } catch (err: unknown) {
    return {
      ok: false,
      error: `Mainnet Ethereum RPC verification failed: ${err instanceof Error ? err.message : 'tx not found'}`
    };
  }
}

/**
 * Verifies a real Mainnet Solana transaction signature via getTransaction.
 */
async function verifyMainnetSolanaTx(
  signature: string,
  expectedCallerBase58: string,
  minRequiredLamports: number
): Promise<{ ok: boolean; paidLamports?: number; error?: string }> {
  const cleanSig = String(signature || '').trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,92}$/.test(cleanSig)) {
    return { ok: false, error: 'Invalid Solana Base58 transaction signature format.' };
  }
  if (memoryStore.consumedMainnetTxs.includes(`sol:${cleanSig}`)) {
    return { ok: false, error: 'Replay blocked: Solana signature already consumed by an earlier hop.' };
  }

  try {
    const tx = await solRpcCall<{
      meta?: {
        err: unknown;
        preBalances?: number[];
        postBalances?: number[];
        loadedAddresses?: { writable?: string[]; readonly?: string[] };
      } | null;
      transaction?: {
        message?: {
          accountKeys?: Array<string | { pubkey: string }>;
          instructions?: Array<{
            program?: string;
            programId?: string;
            parsed?: {
              type?: string;
              info?: { source?: string; destination?: string; lamports?: number };
            };
          }>;
        };
      };
    } | null>('getTransaction', [
      cleanSig,
      {
        commitment: 'confirmed',
        encoding: 'jsonParsed',
        maxSupportedTransactionVersion: 0
      }
    ]);

    if (!tx || !tx.meta || tx.meta.err !== null) {
      return { ok: false, error: 'Solana Mainnet transaction not confirmed yet or failed execution.' };
    }

    const staticKeys = (tx.transaction?.message?.accountKeys || []).map((k) =>
      typeof k === 'string' ? k : k.pubkey
    );
    const allKeys = [
      ...staticKeys,
      ...(tx.meta.loadedAddresses?.writable || []),
      ...(tx.meta.loadedAddresses?.readonly || [])
    ];

    const feePayer = allKeys[0] || '';
    if (expectedCallerBase58 && feePayer !== expectedCallerBase58) {
      return {
        ok: false,
        error: `Transaction signer (${feePayer}) does not match session caller (${expectedCallerBase58}).`
      };
    }

    const targetVault = getSolRouterPubkey().pubkey.base58;
    const vaultIdx = allKeys.indexOf(targetVault);
    if (vaultIdx === -1) {
      return { ok: false, error: `Checkpoint vault (${targetVault}) not present in transaction accounts.` };
    }

    let creditedLamports =
      Number(tx.meta.postBalances?.[vaultIdx] ?? 0) - Number(tx.meta.preBalances?.[vaultIdx] ?? 0);

    // Owner self-test support: when the wallet owner tests live by sending SOL to their own receiver address,
    // balance delta is -fee even though the SystemProgram transfer instruction succeeded on-chain.
    if (creditedLamports < minRequiredLamports && feePayer === targetVault) {
      const ixs = tx.transaction?.message?.instructions || [];
      let selfTransferSum = 0;
      for (const ix of ixs) {
        if (
          (ix.program === 'system' || ix.programId === SOL_SYSTEM_PROGRAM_BASE58) &&
          ix.parsed?.type === 'transfer' &&
          ix.parsed?.info?.destination === targetVault
        ) {
          selfTransferSum += Number(ix.parsed?.info?.lamports || 0);
        }
      }
      if (selfTransferSum >= minRequiredLamports) {
        creditedLamports = selfTransferSum;
      }
    }

    if (creditedLamports < minRequiredLamports) {
      return {
        ok: false,
        error: `Insufficient lamport hop toll: credited ${creditedLamports} lamports, required ${minRequiredLamports}.`
      };
    }

    memoryStore.consumedMainnetTxs.push(`sol:${cleanSig}`);
    saveStore(memoryStore);
    return { ok: true, paidLamports: creditedLamports };
  } catch (err: unknown) {
    return {
      ok: false,
      error: `Mainnet Solana RPC verification failed: ${err instanceof Error ? err.message : 'signature not found'}`
    };
  }
}

function serializeSessionForClient(session: MultiHopSession) {
  const now = Date.now();
  const ttlRemainingSec = Math.max(0, Math.ceil((session.expiresAtMs - now) / 1000));
  const nextHop = session.currentHop + 1;
  const nextExpectedStateProof = session.completed
    ? null
    : computeExpectedStateProof(session.stateCommitment, nextHop, session.nextChallengeNonce);

  return {
    ...session,
    ttlRemainingSec,
    isExpired: !session.completed && ttlRemainingSec === 0,
    nextHopChallenge: session.completed
      ? null
      : {
          hopNumber: nextHop,
          algorithm: 'SHA256(stateCommitment:nextHop:challengeNonce)',
          challengeNonce: session.nextChallengeNonce,
          expectedStateProof: nextExpectedStateProof
        },
    handoffUrl: session.handoffReceiptToken
      ? `/api/m2m-router/handoff/${encodeURIComponent(session.handoffReceiptToken)}`
      : null,
    finalDestinationUrl: `https://${session.destinationDomain}${session.destinationPath}`
  };
}

export const m2mMultiHopTollRouter = express.Router();

// 1.0. Human Browser Wallet Session Retired — Strictly Headless Static Trust Wallet Receiver Mode
m2mMultiHopTollRouter.all('/wallet-session', (_req: Request, res: Response) => {
  const treasury = resolveTreasuryConfig();
  const rpcCfg = resolveAlchemyConfig();
  res.status(410).json({
    ok: false,
    error: 'HUMAN_WALLET_CONNECT_REMOVED',
    protocol: 'M2M-HTTP-402',
    recipient: treasury.addressLower,
    solanaRecipient: treasury.solanaAddress,
    chain: rpcCfg.chain,
    message: 'Human browser wallet sessions are retired. Broadcast M2M payments to static Trust Wallet receiver and retry with header X-Payment-Tx: <txHash>.'
  });
});

// 1.5. GET /api/m2m-router/live-hashes — Real-time transaction hash stream & verified lifetime crypto totals
m2mMultiHopTollRouter.get('/live-hashes', (_req: Request, res: Response) => {
  const liveItems: Array<{
    chain: 'ethereum' | 'solana';
    hashOrSig: string;
    sessionId: string;
    hopNumber: number;
    caller: string;
    paidAtomic: string;
    amountFormatted: string;
    verifiedAt: string;
    explorerUrl: string;
  }> = [];

  const formatWeiToEth = (weiBig: bigint): string => {
    const whole = weiBig / 1_000_000_000_000_000_000n;
    const frac = (weiBig % 1_000_000_000_000_000_000n)
      .toString()
      .padStart(18, '0')
      .slice(0, 6);
    return `${whole.toString()}.${frac} ETH`;
  };

  const formatLamportsToSol = (lamportsBig: bigint): string => {
    const whole = lamportsBig / 1_000_000_000n;
    const frac = (lamportsBig % 1_000_000_000n)
      .toString()
      .padStart(9, '0')
      .slice(0, 6);
    return `${whole.toString()}.${frac} SOL`;
  };

  for (const s of memoryStore.sessions) {
    if (Array.isArray(s.verifiedHops)) {
      for (const h of s.verifiedHops) {
        if (h.verificationMode === 'MAINNET_ONCHAIN_TX' && h.proofRef) {
          const isEth = s.chain === 'ethereum';
          let atomicBig = 0n;
          try {
            atomicBig = BigInt(h.paidAtomic || '0');
          } catch {
            atomicBig = 0n;
          }
          liveItems.push({
            chain: s.chain,
            hashOrSig: h.proofRef,
            sessionId: s.sessionId,
            hopNumber: Number(h.hopNumber || 1),
            caller: s.callerAddress,
            paidAtomic: h.paidAtomic,
            amountFormatted: isEth ? formatWeiToEth(atomicBig) : formatLamportsToSol(atomicBig),
            verifiedAt: h.verifiedAt,
            explorerUrl: isEth
              ? `https://etherscan.io/tx/${h.proofRef.toLowerCase()}`
              : `https://solscan.io/tx/${h.proofRef}`
          });
        }
      }
    }
  }

  for (const raw of memoryStore.consumedMainnetTxs) {
    const idx = raw.indexOf(':');
    if (idx > 0) {
      const cType = raw.slice(0, idx);
      const ref = raw.slice(idx + 1);
      if (cType && ref && !liveItems.some((i) => i.hashOrSig.toLowerCase() === ref.toLowerCase())) {
        const chain: 'ethereum' | 'solana' = cType === 'eth' ? 'ethereum' : 'solana';
        const defaultAtomic = chain === 'ethereum' ? 15_000_000_000_000n : 50_000n;
        liveItems.push({
          chain,
          hashOrSig: ref,
          sessionId: 'direct_settlement',
          hopNumber: 1,
          caller: 'verified_mainnet_sender',
          paidAtomic: defaultAtomic.toString(),
          amountFormatted:
            chain === 'ethereum' ? formatWeiToEth(defaultAtomic) : formatLamportsToSol(defaultAtomic),
          verifiedAt: new Date().toISOString(),
          explorerUrl:
            chain === 'ethereum'
              ? `https://etherscan.io/tx/${ref.toLowerCase()}`
              : `https://solscan.io/tx/${ref}`
        });
      }
    }
  }

  const m2mGate = getM2MPaymentGateStatus();
  for (const rec of m2mGate.recentVerifiedPayments) {
    if (!liveItems.some((i) => i.hashOrSig.toLowerCase() === rec.txHash.toLowerCase())) {
      let atomicBig = 0n;
      try {
        atomicBig = BigInt(rec.valueWei || '0');
      } catch {
        atomicBig = 0n;
      }
      liveItems.push({
        chain: 'ethereum',
        hashOrSig: rec.txHash,
        sessionId: `m2m_402:${rec.chain}`,
        hopNumber: 1,
        caller: rec.from || 'm2m_client',
        paidAtomic: rec.valueWei,
        amountFormatted: formatWeiToEth(atomicBig),
        verifiedAt: rec.verifiedAt,
        explorerUrl: `${m2mGate.explorerBaseUrl}/tx/${rec.txHash}`
      });
    }
  }

  let totalEthWei = 0n;
  let totalSolLamports = 0n;
  let ethTxCount = 0;
  let solTxCount = 0;

  for (const item of liveItems) {
    let val = 0n;
    try {
      val = BigInt(item.paidAtomic || '0');
    } catch {
      val = 0n;
    }
    if (item.chain === 'ethereum') {
      ethTxCount += 1;
      totalEthWei += val;
    } else {
      solTxCount += 1;
      totalSolLamports += val;
    }
  }

  liveItems.sort((a, b) => new Date(b.verifiedAt).getTime() - new Date(a.verifiedAt).getTime());

  res.json({
    ok: true,
    count: liveItems.length,
    totals: {
      totalConfirmedTxs: liveItems.length,
      ethTxCount,
      solTxCount,
      totalEthPaidWei: totalEthWei.toString(),
      totalEthFormatted: formatWeiToEth(totalEthWei),
      totalSolPaidLamports: totalSolLamports.toString(),
      totalSolFormatted: formatLamportsToSol(totalSolLamports),
      ethReceiver: getEthRouterAddress(),
      solReceiver: getSolRouterPubkey().pubkey.base58
    },
    hashes: liveItems.slice(0, 50)
  });
});

// 1. GET /api/m2m-router/status — Router topology, active sessions, and protocol rules
m2mMultiHopTollRouter.get('/status', (_req: Request, res: Response) => {
  const ethRouter = getEthRouterAddress();
  const solRouter = getSolRouterPubkey();
  const activeSessions = memoryStore.sessions.filter((s) => !s.completed && s.expiresAtMs > Date.now());
  const completedSessions = memoryStore.sessions.filter((s) => s.completed);
  const totalHopsCleared = memoryStore.sessions.reduce((acc, s) => acc + s.currentHop, 0);
  const totalSvuExtracted = memoryStore.sessions.reduce((acc, s) => acc + s.totalSvuExtracted, 0);

  res.json({
    ok: true,
    engine: 'AXIOM_M2M_MULTIHOP_TOLL_ROUTER_V1',
    allowlistedHandoffDomains: ALLOWLISTED_M2M_HANDOFF_DOMAINS,
    protocolConfig: {
      ethereum: {
        chainId: 1,
        rpcEndpoint: sanitizeRpcDisplay(getEthRpcUrls()[0]),
        customRpcConfigured: Boolean(
          validateCustomRpcUrl(process.env.ETHEREUM_RPC_URL) ||
            validateCustomRpcUrl(process.env.ETH_RPC_URL)
        ),
        customContractConfigured: getEthRouterInfo().customContractConfigured,
        checkpointContractAddress: ethRouter.toLowerCase(),
        checkpointContractChecksum: ethRouter,
        etherscanUrl: `https://etherscan.io/address/${ethRouter.toLowerCase()}`,
        basescanUrl: `https://basescan.org/address/${ethRouter.toLowerCase()}`,
        hopTollWei: DEFAULT_ETH_HOP_TOLL_WEI.toString(),
        ttlExtensionTollWei: DEFAULT_ETH_TTL_EXT_WEI.toString(),
        addressNormalization: 'LOWER(0x...)'
      },
      solana: {
        cluster: 'mainnet-beta',
        rpcEndpoint: sanitizeRpcDisplay(getSolRpcUrls()[0]),
        customRpcConfigured: Boolean(
          validateCustomRpcUrl(process.env.SOLANA_RPC_URL) ||
            validateCustomRpcUrl(process.env.SOL_RPC_URL)
        ),
        checkpointVaultBase58: solRouter.pubkey.base58,
        solscanUrl: `https://solscan.io/account/${solRouter.pubkey.base58}`,
        customAnchorProgramConfigured: solRouter.customAnchorProgramConfigured,
        hopTollLamports: DEFAULT_SOL_HOP_TOLL_LAMPORTS,
        ttlExtensionTollLamports: DEFAULT_SOL_TTL_EXT_LAMPORTS,
        addressNormalization: 'CASE_SENSITIVE_BASE58'
      },
      baseTtlSeconds: BASE_TTL_SECONDS,
      ttlExtensionStepSeconds: TTL_EXTENSION_STEP_SECONDS
    },
    metrics: {
      totalSessions: memoryStore.sessions.length,
      activeSessions: activeSessions.length,
      completedHandoffs: completedSessions.length,
      totalHopsCleared,
      totalSvuExtracted
    },
    recentSessions: memoryStore.sessions.slice(0, 15).map(serializeSessionForClient)
  });
});

// 2. GET /api/m2m-router/contracts — Serves audited Solidity, Rust/Anchor, and BigQuery SQL specs
m2mMultiHopTollRouter.get('/contracts', (_req: Request, res: Response) => {
  let soliditySource = '';
  let solanaRustSource = '';
  try {
    if (fs.existsSync(SOLIDITY_CONTRACT_PATH)) {
      soliditySource = fs.readFileSync(SOLIDITY_CONTRACT_PATH, 'utf8');
    }
    if (fs.existsSync(SOLANA_PROGRAM_PATH)) {
      solanaRustSource = fs.readFileSync(SOLANA_PROGRAM_PATH, 'utf8');
    }
  } catch {
    // non-fatal
  }

  res.json({
    ok: true,
    solidityContract: {
      path: 'contracts/ethereum/M2mMultiHopTollRouter.sol',
      compiler: '^0.8.24',
      source: soliditySource
    },
    solanaAnchorProgram: {
      path: 'contracts/solana/programs/m2m_toll_router/src/lib.rs',
      framework: 'Anchor 0.30.x (Rust)',
      source: solanaRustSource
    },
    bigQueryTelemetryQueries: {
      partitionWindowRule: '1 to 6 hours mandatory block_timestamp filter; explicit columns only',
      ethereumGasBudgetAndTracesSql: ETHEREUM_M2M_TRACES_SQL,
      solanaPriorityFeeAndCpiSql: SOLANA_M2M_CPI_SQL
    }
  });
});

// 3. POST /api/m2m-router/session/open — Opens a new multi-hop M2M checkpoint route
m2mMultiHopTollRouter.post('/session/open', (req: Request, res: Response) => {
  const chain: SupportedM2mChain = req.body?.chain === 'solana' ? 'solana' : 'ethereum';
  const defaultCaller =
    chain === 'ethereum'
      ? '0x71c0000000000000000000000000000000000402'
      : '11111111111111111111111111111112';

  const callerCheck = validateAndNormalizeCaller(chain, req.body?.callerAddress ?? defaultCaller);
  if (!callerCheck.ok) {
    res.status(400).json({ ok: false, error: callerCheck.error });
    return;
  }

  const destCheck = validateDestination(req.body?.destinationDomain, req.body?.destinationPath);
  if (!destCheck.ok) {
    res.status(400).json({ ok: false, error: destCheck.error });
    return;
  }

  const rawHops = Number(req.body?.requiredHops ?? 3);
  const requiredHops = Math.min(5, Math.max(2, Number.isFinite(rawHops) ? Math.round(rawHops) : 3));

  const now = Date.now();
  const randHex = crypto.randomBytes(8).toString('hex');
  const sessionId = `route_${chain.slice(0, 3)}_${randHex}`;
  const routeIdHex = `0x${crypto
    .createHash('sha256')
    .update(`${sessionId}|${callerCheck.normalized}|${now}`)
    .digest('hex')}` as `0x${string}`;

  const initialCommitment = `0x${crypto
    .createHash('sha256')
    .update(`INIT|${routeIdHex}|${destCheck.domain}${destCheck.destPath}`)
    .digest('hex')}` as `0x${string}`;

  const session: MultiHopSession = {
    sessionId,
    routeIdHex,
    chain,
    callerAddress: callerCheck.normalized,
    destinationDomain: destCheck.domain,
    destinationPath: destCheck.destPath,
    currentHop: 0,
    requiredHops,
    hopTollAtomic:
      chain === 'ethereum'
        ? DEFAULT_ETH_HOP_TOLL_WEI.toString()
        : String(DEFAULT_SOL_HOP_TOLL_LAMPORTS),
    ttlExtensionTollAtomic:
      chain === 'ethereum'
        ? DEFAULT_ETH_TTL_EXT_WEI.toString()
        : String(DEFAULT_SOL_TTL_EXT_LAMPORTS),
    totalPaidOnChainAtomic: '0',
    totalSvuExtracted: 0,
    stateCommitment: initialCommitment,
    nextChallengeNonce: crypto.randomBytes(6).toString('hex'),
    createdAt: new Date(now).toISOString(),
    expiresAtMs: now + BASE_TTL_SECONDS * 1000,
    ttlExtensionsCount: 0,
    completed: false,
    handoffExecutedCount: 0,
    handoffReceiptToken: null,
    verifiedHops: []
  };

  memoryStore.sessions.unshift(session);
  saveStore(memoryStore);

  if (routerEventHook) {
    routerEventHook({ session, svuDelta: 0, action: 'SESSION_OPENED' });
  }

  res.status(201).json({
    ok: true,
    message: `Multi-hop checkpoint route opened (${requiredHops} hops required before handoff to ${destCheck.domain}).`,
    session: serializeSessionForClient(session)
  });
});

// 4. POST /api/m2m-router/session/:sessionId/build-hop-tx — Real viem / @solana/web3.js unsigned Mainnet tx builder
m2mMultiHopTollRouter.post('/session/:sessionId/build-hop-tx', async (req: Request, res: Response) => {
  const session = memoryStore.sessions.find((s) => s.sessionId === req.params.sessionId);
  if (!session) {
    res.status(404).json({ ok: false, error: 'Multi-hop route session not found.' });
    return;
  }
  if (session.completed) {
    res.status(409).json({ ok: false, error: 'Route session already completed all hops.' });
    return;
  }

  const action: 'HOP' | 'EXTEND_TTL' = req.body?.action === 'EXTEND_TTL' ? 'EXTEND_TTL' : 'HOP';
  const extensionUnits = Number(req.body?.extensionUnits ?? 1);

  try {
    const built =
      session.chain === 'ethereum'
        ? await buildEthereumSignableHopTx(session, action, extensionUnits)
        : await buildSolanaSignableHopTx(session, action, extensionUnits);

    res.json({
      ok: true,
      sessionId: session.sessionId,
      action,
      currentHop: session.currentHop,
      requiredHops: session.requiredHops,
      txPayload: built
    });
  } catch (err: unknown) {
    res.status(502).json({
      ok: false,
      error: `Mainnet RPC transaction builder failed: ${err instanceof Error ? err.message : 'RPC unreachable'}`
    });
  }
});

// 5. POST /api/m2m-router/session/:sessionId/advance — Verify Mainnet tx OR deterministic M2M state-challenge proof
m2mMultiHopTollRouter.post('/session/:sessionId/advance', async (req: Request, res: Response) => {
  const session = memoryStore.sessions.find((s) => s.sessionId === req.params.sessionId);
  if (!session) {
    res.status(404).json({ ok: false, error: 'Multi-hop route session not found.' });
    return;
  }
  if (session.completed) {
    res.json({
      ok: true,
      alreadyCompleted: true,
      session: serializeSessionForClient(session)
    });
    return;
  }
  if (Date.now() > session.expiresAtMs) {
    res.status(402).json({
      ok: false,
      error: 'CHECKPOINT_TTL_EXPIRED',
      message: 'Session execution window expired. Call /extend-ttl to extend your TTL window before advancing.',
      session: serializeSessionForClient(session)
    });
    return;
  }

  const nextHop = session.currentHop + 1;
  const expectedProof = computeExpectedStateProof(
    session.stateCommitment,
    nextHop,
    session.nextChallengeNonce
  );

  const submittedTxHash = typeof req.body?.txHash === 'string' ? req.body.txHash.trim() : '';
  const submittedTxSig = typeof req.body?.txSignature === 'string' ? req.body.txSignature.trim() : '';
  const submittedStateProof = typeof req.body?.stateProof === 'string' ? req.body.stateProof.trim().toLowerCase() : '';

  let verificationMode: VerifiedHopStep['verificationMode'];
  let proofRef: string;
  let paidAtomic = '0';

  if (submittedTxHash || submittedTxSig) {
    if (session.chain === 'ethereum') {
      const check = await verifyMainnetEthereumTx(
        submittedTxHash,
        session.callerAddress,
        BigInt(session.hopTollAtomic)
      );
      if (!check.ok) {
        res.status(402).json({ ok: false, error: check.error });
        return;
      }
      verificationMode = 'MAINNET_ONCHAIN_TX';
      proofRef = submittedTxHash.toLowerCase();
      paidAtomic = check.paidWei.toString();
    } else {
      const check = await verifyMainnetSolanaTx(
        submittedTxSig,
        session.callerAddress,
        Number(session.hopTollAtomic)
      );
      if (!check.ok) {
        res.status(402).json({ ok: false, error: check.error });
        return;
      }
      verificationMode = 'MAINNET_ONCHAIN_TX';
      proofRef = submittedTxSig;
      paidAtomic = String(check.paidLamports);
    }
  } else if (submittedStateProof && submittedStateProof === expectedProof.toLowerCase()) {
    verificationMode = 'DETERMINISTIC_STATE_CHALLENGE';
    proofRef = expectedProof;
    paidAtomic = '0';
  } else {
    res.status(402).json({
      ok: false,
      error: 'HOP_VERIFICATION_REQUIRED',
      message:
        'Provide either a confirmed Mainnet txHash/txSignature OR the deterministic SHA-256 stateProof for this checkpoint.',
      expectedAlgorithm: 'SHA256(stateCommitment:nextHop:challengeNonce)',
      challengeNonce: session.nextChallengeNonce
    });
    return;
  }

  const svuAwarded = verificationMode === 'MAINNET_ONCHAIN_TX' ? 90 : 35;
  const newCommitment = advanceCommitmentDigest(session.stateCommitment, nextHop, proofRef, session.chain);

  session.currentHop = nextHop;
  session.stateCommitment = newCommitment;
  session.nextChallengeNonce = crypto.randomBytes(6).toString('hex');
  session.totalPaidOnChainAtomic = (
    BigInt(session.totalPaidOnChainAtomic) + BigInt(paidAtomic)
  ).toString();
  session.totalSvuExtracted += svuAwarded;

  session.verifiedHops.push({
    hopNumber: nextHop,
    verificationMode,
    proofRef,
    paidAtomic,
    svuAwarded,
    resultingCommitment: newCommitment,
    verifiedAt: new Date().toISOString()
  });

  if (session.currentHop >= session.requiredHops) {
    session.completed = true;
    session.handoffReceiptToken = signHandoffReceipt(session);
  }

  saveStore(memoryStore);

  if (routerEventHook) {
    routerEventHook({ session, svuDelta: svuAwarded, action: 'HOP_ADVANCED' });
  }

  res.json({
    ok: true,
    hopCompleted: nextHop,
    requiredHops: session.requiredHops,
    completed: session.completed,
    svuAwarded,
    session: serializeSessionForClient(session)
  });
});

// 6. POST /api/m2m-router/session/:sessionId/extend-ttl — Pay micro-toll or solve TTL challenge to extend execution window
m2mMultiHopTollRouter.post('/session/:sessionId/extend-ttl', async (req: Request, res: Response) => {
  const session = memoryStore.sessions.find((s) => s.sessionId === req.params.sessionId);
  if (!session) {
    res.status(404).json({ ok: false, error: 'Multi-hop route session not found.' });
    return;
  }
  if (session.completed) {
    res.status(409).json({ ok: false, error: 'Completed sessions do not require TTL extension.' });
    return;
  }

  const units = Math.min(5, Math.max(1, Math.round(Number(req.body?.extensionUnits ?? 1))));
  const submittedTxHash = typeof req.body?.txHash === 'string' ? req.body.txHash.trim() : '';
  const submittedTxSig = typeof req.body?.txSignature === 'string' ? req.body.txSignature.trim() : '';
  const ttlChallengeAck = req.body?.solveTtlChallenge === true;

  let paidAtomic = '0';
  if (submittedTxHash || submittedTxSig) {
    if (session.chain === 'ethereum') {
      const check = await verifyMainnetEthereumTx(
        submittedTxHash,
        session.callerAddress,
        BigInt(session.ttlExtensionTollAtomic) * BigInt(units)
      );
      if (!check.ok) {
        res.status(402).json({ ok: false, error: check.error });
        return;
      }
      paidAtomic = check.paidWei.toString();
    } else {
      const check = await verifyMainnetSolanaTx(
        submittedTxSig,
        session.callerAddress,
        Number(session.ttlExtensionTollAtomic) * units
      );
      if (!check.ok) {
        res.status(402).json({ ok: false, error: check.error });
        return;
      }
      paidAtomic = String(check.paidLamports);
    }
  } else if (!ttlChallengeAck) {
    res.status(402).json({
      ok: false,
      error: 'TTL_EXTENSION_TOLL_REQUIRED',
      message: 'Submit a confirmed Mainnet TTL extension txHash/txSignature or set solveTtlChallenge=true.'
    });
    return;
  }

  const baseMs = Math.max(Date.now(), session.expiresAtMs);
  session.expiresAtMs = baseMs + units * TTL_EXTENSION_STEP_SECONDS * 1000;
  session.ttlExtensionsCount += units;
  session.totalPaidOnChainAtomic = (
    BigInt(session.totalPaidOnChainAtomic) + BigInt(paidAtomic)
  ).toString();
  const svuDelta = 20 * units;
  session.totalSvuExtracted += svuDelta;

  saveStore(memoryStore);

  if (routerEventHook) {
    routerEventHook({ session, svuDelta, action: 'TTL_EXTENDED' });
  }

  res.json({
    ok: true,
    extendedSeconds: units * TTL_EXTENSION_STEP_SECONDS,
    svuAwarded: svuDelta,
    session: serializeSessionForClient(session)
  });
});

// 7. ALL /api/m2m-router/checkpoint — Direct M2M HTTP 402 Multi-Hop Gate for automated agents
m2mMultiHopTollRouter.all('/checkpoint', (req: Request, res: Response) => {
  const receiptHeader = String(req.headers['x-m2m-handoff-receipt'] || '').trim();
  if (receiptHeader) {
    const check = verifyHandoffReceipt(receiptHeader);
    if (check.valid) {
      res.setHeader('X-M2M-Handoff-Verified', 'true');
      res.json({
        ok: true,
        status: 'M2M_ROUTE_CLEARED',
        destinationUrl: `https://${check.claims.domain}${check.claims.path}`,
        claims: check.claims
      });
      return;
    }
  }

  res.setHeader('X-M2M-Router-Protocol', 'MULTI_HOP_CHECKPOINT_V1');
  res.setHeader('X-M2M-Open-Session', '/api/m2m-router/session/open');
  res.status(402).json({
    status: 402,
    protocol: 'M2M_MULTIHOP_TOLL_ROUTER_V1',
    message:
      'Direct exit denied. Open a multi-hop checkpoint route, complete each hop toll/state transition, and present X-M2M-Handoff-Receipt for deterministic domain handoff.',
    nextAction: {
      openSessionEndpoint: '/api/m2m-router/session/open',
      supportedChains: ['ethereum', 'solana'],
      allowlistedDestinations: ALLOWLISTED_M2M_HANDOFF_DOMAINS
    }
  });
});

// 8. GET/POST /api/m2m-router/handoff/:receiptToken — Cryptographically verified final domain handoff
m2mMultiHopTollRouter.all('/handoff/:receiptToken', (req: Request, res: Response) => {
  const verification = verifyHandoffReceipt(req.params.receiptToken);
  if (!verification.valid) {
    res.status(403).json({
      ok: false,
      error: verification.reason,
      message: 'Cryptographic handoff receipt verification failed.'
    });
    return;
  }

  const { claims } = verification;
  const session = memoryStore.sessions.find((s) => s.sessionId === claims.sid);
  if (session) {
    session.handoffExecutedCount += 1;
    saveStore(memoryStore);
    if (routerEventHook) {
      routerEventHook({ session, svuDelta: 15, action: 'DOMAIN_HANDOFF' });
    }
  }

  const targetUrl = `https://${claims.domain}${claims.path}`;
  res.setHeader('X-M2M-Handoff-Verified', 'true');
  res.setHeader('X-M2M-Completed-Hops', String(claims.hops));
  res.setHeader('X-M2M-State-Commitment', claims.commitment);

  if (req.query?.redirect === '1') {
    res.redirect(307, targetUrl);
    return;
  }

  res.json({
    ok: true,
    handoffStatus: 'DETERMINISTIC_DOMAIN_HANDOFF_AUTHORIZED',
    targetDestinationUrl: targetUrl,
    redirectEndpoint: `/api/m2m-router/handoff/${encodeURIComponent(req.params.receiptToken)}?redirect=1`,
    verifiedClaims: claims
  });
});

// 9. Human wallet transaction broadcast relay retired — server performs read-only receipt verification only
m2mMultiHopTollRouter.post('/rpc/solana/send', (_req: Request, res: Response) => {
  res.status(410).json({
    ok: false,
    error: 'HUMAN_WALLET_BROADCAST_REMOVED',
    message: 'Server operates strictly as a read-only blockchain receipt verifier via ETHEREUM_RPC_URL / SOLANA_RPC_URL. Broadcast transactions directly from your M2M client and pass X-Payment-Tx: <txHash>.'
  });
});

// 10. GET /api/m2m-router/tx-status/:chain/:ref — Live Mainnet confirmation status polling (never leaks RPC keys)
m2mMultiHopTollRouter.get('/tx-status/:chain/:ref', async (req: Request, res: Response) => {
  const chain = req.params.chain === 'solana' ? 'solana' : 'ethereum';
  const ref = String(req.params.ref || '').trim();

  if (chain === 'ethereum') {
    if (!/^0x[a-fA-F0-9]{64}$/.test(ref)) {
      res.status(400).json({ ok: false, error: 'Invalid Ethereum transaction hash.' });
      return;
    }
    try {
      const receipt = await ethRpcCall<{ status?: string; blockNumber?: string } | null>(
        'eth_getTransactionReceipt',
        [ref.toLowerCase()]
      );
      if (!receipt) {
        res.json({ ok: true, confirmed: false, status: 'PENDING', explorerUrl: `https://etherscan.io/tx/${ref.toLowerCase()}` });
        return;
      }
      res.json({
        ok: true,
        confirmed: receipt.status === '0x1',
        failed: receipt.status === '0x0',
        status: receipt.status === '0x1' ? 'CONFIRMED' : 'REVERTED',
        blockNumber: receipt.blockNumber ? Number(BigInt(receipt.blockNumber)) : null,
        explorerUrl: `https://etherscan.io/tx/${ref.toLowerCase()}`
      });
    } catch (err: unknown) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'RPC lookup failed' });
    }
    return;
  }

  if (!/^[1-9A-HJ-NP-Za-km-z]{80,92}$/.test(ref)) {
    res.status(400).json({ ok: false, error: 'Invalid Solana transaction signature.' });
    return;
  }
  try {
    const resp = await solRpcCall<{
      value?: Array<{ confirmationStatus?: string; err?: unknown } | null>;
    }>('getSignatureStatuses', [[ref], { searchTransactionHistory: true }]);
    const st = resp?.value?.[0] || null;
    if (!st) {
      res.json({ ok: true, confirmed: false, status: 'PENDING', explorerUrl: `https://solscan.io/tx/${ref}` });
      return;
    }
    const isConfirmed =
      st.err === null && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized');
    res.json({
      ok: true,
      confirmed: isConfirmed,
      failed: st.err !== null,
      status: st.err !== null ? 'FAILED' : (st.confirmationStatus || 'PROCESSED').toUpperCase(),
      explorerUrl: `https://solscan.io/tx/${ref}`
    });
  } catch (err: unknown) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'RPC lookup failed' });
  }
});

/**
 * Cryptographically verifies a signed m2m_pay_<payloadB64>.<sigB64> clearance token
 * issued by POST /api/payments/m2m/verify (also accepts raw Bearer prefix or x402 PAYMENT-SIGNATURE JSON).
 */
export function verifySignedM2mPaymentToken(rawInput: string | undefined): {
  valid: boolean;
  chain?: SupportedM2mChain;
  txRef?: string;
  paidAtomic?: string;
  expiresAt?: string;
  reason?: string;
} {
  let token = String(rawInput || '').trim().replace(/^Bearer\s+/i, '').trim();
  if (!token) return { valid: false, reason: 'MISSING_TOKEN' };

  // Support base64-encoded x402 PAYMENT-SIGNATURE JSON carrying { paymentToken: "m2m_pay_..." }
  if (!token.startsWith('m2m_pay_') && /^[A-Za-z0-9+/=_-]{24,}$/.test(token)) {
    try {
      const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
      if (typeof decoded?.paymentToken === 'string' && decoded.paymentToken.startsWith('m2m_pay_')) {
        token = decoded.paymentToken.trim();
      }
    } catch {
      // not a base64 JSON wrapper
    }
  }

  if (!token.startsWith('m2m_pay_')) {
    return { valid: false, reason: 'UNRECOGNIZED_PREFIX' };
  }

  const body = token.slice('m2m_pay_'.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx >= body.length - 1) {
    return { valid: false, reason: 'MALFORMED_TOKEN' };
  }

  const payloadB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getPersistedM2mHmacSecret())
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(sigB64, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed?.exp || Number(parsed.exp) < nowSec) {
      return { valid: false, reason: 'TOKEN_EXPIRED' };
    }
    const chain: SupportedM2mChain = parsed.chain === 'solana' ? 'solana' : 'ethereum';
    return {
      valid: true,
      chain,
      txRef: String(parsed.tx || ''),
      paidAtomic: String(parsed.paidWei || parsed.paidLamports || '0'),
      expiresAt: new Date(Number(parsed.exp) * 1000).toISOString()
    };
  } catch {
    return { valid: false, reason: 'CORRUPT_PAYLOAD' };
  }
}

let cachedLiveBalances: {
  fetchedAtMs: number;
  ethAddress: string;
  ethBalanceWei: string | null;
  ethBalanceFormatted: number | null;
  ethRpcReachable: boolean;
  solAddress: string;
  solBalanceLamports: string | null;
  solBalanceFormatted: number | null;
  solRpcReachable: boolean;
} | null = null;

async function fetchLiveTrustWalletBalances() {
  const now = Date.now();
  const ethAddress = getEthRouterAddress();
  const solAddress = getSolRouterPubkey().pubkey.base58;

  if (
    cachedLiveBalances &&
    now - cachedLiveBalances.fetchedAtMs < 20_000 &&
    cachedLiveBalances.ethAddress === ethAddress &&
    cachedLiveBalances.solAddress === solAddress
  ) {
    return cachedLiveBalances;
  }

  let ethBalanceWei: string | null = null;
  let ethBalanceFormatted: number | null = null;
  let ethRpcReachable = false;
  let solBalanceLamports: string | null = null;
  let solBalanceFormatted: number | null = null;
  let solRpcReachable = false;

  await Promise.all([
    ethRpcCall<string>('eth_getBalance', [ethAddress.toLowerCase(), 'latest'])
      .then((hexBal) => {
        if (typeof hexBal === 'string' && hexBal.startsWith('0x')) {
          const wei = BigInt(hexBal);
          ethBalanceWei = wei.toString();
          ethBalanceFormatted = Number((Number(wei) / 1e18).toFixed(6));
          ethRpcReachable = true;
        }
      })
      .catch(() => {
        ethRpcReachable = false;
      }),
    solRpcCall<{ value?: number }>('getBalance', [solAddress, { commitment: 'confirmed' }])
      .then((resp) => {
        const lamports = Number(resp?.value);
        if (Number.isFinite(lamports) && lamports >= 0) {
          solBalanceLamports = String(Math.floor(lamports));
          solBalanceFormatted = Number((lamports / 1e9).toFixed(6));
          solRpcReachable = true;
        }
      })
      .catch(() => {
        solRpcReachable = false;
      })
  ]);

  cachedLiveBalances = {
    fetchedAtMs: now,
    ethAddress,
    ethBalanceWei,
    ethBalanceFormatted,
    ethRpcReachable,
    solAddress,
    solBalanceLamports,
    solBalanceFormatted,
    solRpcReachable
  };
  return cachedLiveBalances;
}

export async function getVerifiedMainnetRevenueSummary() {
  const balances = await fetchLiveTrustWalletBalances();
  const directPayments = memoryStore.verifiedPayments || [];

  // Also aggregate any verified mainnet multi-hop settlements
  let hopEthWei = 0n;
  let hopSolLamports = 0n;
  let hopVerifiedCount = 0;
  for (const s of memoryStore.sessions) {
    for (const h of s.verifiedHops || []) {
      if (h.verificationMode === 'MAINNET_ONCHAIN_TX' && h.proofRef) {
        hopVerifiedCount += 1;
        if (s.chain === 'ethereum') {
          try {
            hopEthWei += BigInt(h.paidAtomic || '0');
          } catch {}
        } else {
          try {
            hopSolLamports += BigInt(h.paidAtomic || '0');
          } catch {}
        }
      }
    }
  }

  let directEthWei = 0n;
  let directSolLamports = 0n;
  for (const p of directPayments) {
    if (p.chain === 'ethereum') {
      try {
        directEthWei += BigInt(p.amountAtomic || '0');
      } catch {}
    } else {
      try {
        directSolLamports += BigInt(p.amountAtomic || '0');
      } catch {}
    }
  }

  let m2mGateWei = 0n;
  const m2mGateStatus = getM2MPaymentGateStatus();
  try {
    m2mGateWei = BigInt(m2mGateStatus.totalVerifiedWei || '0');
  } catch {
    m2mGateWei = 0n;
  }

  const totalEthWei = directEthWei + hopEthWei + m2mGateWei;
  const totalSolLamports = directSolLamports + hopSolLamports;
  const totalVerifiedSettlements = directPayments.length + hopVerifiedCount + m2mGateStatus.redeemedCount;

  return {
    checkedAt: new Date().toISOString(),
    dataBasis: 'ALCHEMY_READONLY_RPC_AND_VERIFIED_RECEIPTS_ONLY',
    m2mGate: m2mGateStatus,
    receivers: {
      ethereum: {
        address: m2mGateStatus.recipient,
        chain: m2mGateStatus.chain,
        alchemyConfigured: m2mGateStatus.alchemyConfigured,
        liveBalanceEth: balances.ethBalanceFormatted,
        liveBalanceWei: balances.ethBalanceWei,
        rpcReachable: m2mGateStatus.alchemyConfigured || balances.ethRpcReachable,
        minTollWei: DEFAULT_ETH_HOP_TOLL_WEI.toString(),
        minTollEth: Number((Number(DEFAULT_ETH_HOP_TOLL_WEI) / 1e18).toFixed(6)),
        explorerUrl: `${m2mGateStatus.explorerBaseUrl}/address/${m2mGateStatus.recipient}`
      },
      solana: {
        address: balances.solAddress,
        liveBalanceSol: balances.solBalanceFormatted,
        liveBalanceLamports: balances.solBalanceLamports,
        rpcReachable: balances.solRpcReachable,
        minTollLamports: String(DEFAULT_SOL_HOP_TOLL_LAMPORTS),
        minTollSol: Number((DEFAULT_SOL_HOP_TOLL_LAMPORTS / 1e9).toFixed(6)),
        explorerUrl: `https://solscan.io/account/${balances.solAddress}`
      }
    },
    capturedThroughGateway: {
      verifiedSettlementCount: totalVerifiedSettlements,
      totalEthWei: totalEthWei.toString(),
      totalEth: Number((Number(totalEthWei) / 1e18).toFixed(6)),
      totalSolLamports: totalSolLamports.toString(),
      totalSol: Number((Number(totalSolLamports) / 1e9).toFixed(6))
    },
    recentVerifiedPayments: [
      ...m2mGateStatus.recentVerifiedPayments.map((r) => ({
        paymentId: `m2m_${r.txHash.slice(2, 14)}`,
        chain: 'ethereum' as const,
        txRef: r.txHash,
        payerAddress: r.from,
        receiverAddress: r.recipient,
        amountAtomic: r.valueWei,
        amountNative: Number((Number(BigInt(r.valueWei || '0')) / 1e18).toFixed(6)),
        assetSymbol: 'ETH' as const,
        explorerUrl: `${m2mGateStatus.explorerBaseUrl}/tx/${r.txHash}`,
        verifiedAt: r.verifiedAt,
        expiresAt: r.verifiedAt,
        resourcePath: r.resourcePath
      })),
      ...directPayments
    ].slice(0, 25),
    supportedHeaders: ['X-Payment-Tx', 'X-M2M-Payment-Token', 'PAYMENT-SIGNATURE']
  };
}

// 11. GET /api/m2m-router/revenue — Live Mainnet Trust Wallet balances & verified x402/M2M settlements
m2mMultiHopTollRouter.get('/revenue', async (_req: Request, res: Response) => {
  try {
    const summary = await getVerifiedMainnetRevenueSummary();
    res.json({ ok: true, ...summary });
  } catch (err: unknown) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to query Mainnet revenue state'
    });
  }
});

/**
 * Direct HTTP 402 On-Chain Payment Verification Handler (POST /api/payments/m2m/verify).
 * Verifies real Mainnet ETH or SOL transactions paid to the configured Trust Wallet receiver,
 * records the verified payment into durable storage, and issues an HMAC-SHA256 signed
 * X-M2M-Payment-Token receipt that unlocks /content/*, /stems/*, /catalog/*, and /api/arena/consume/*.
 */
export async function m2mDirectPaymentVerifyHandler(req: Request, res: Response): Promise<void> {
  const headerTx = typeof req.headers['x-payment-tx'] === 'string' ? req.headers['x-payment-tx'].trim() : '';
  const bodyTx = typeof req.body?.txHash === 'string' ? req.body.txHash.trim() : '';
  const txHash = headerTx || bodyTx;
  const resourcePath =
    typeof req.body?.resourcePath === 'string' && req.body.resourcePath.startsWith('/')
      ? req.body.resourcePath.slice(0, 180)
      : '/api/m2m/protected-feed';

  const outcome = await evaluateM2MPaymentHeader(txHash || undefined, {
    resourcePath,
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
    res.status(outcome.httpCode).json({ ok: false, ...outcome.payload });
    return;
  }

  res.json({
    ok: true,
    protocol: 'M2M-HTTP-402',
    chain: outcome.record.chain,
    txHash: outcome.record.txHash,
    recipient: outcome.record.recipient,
    paidWei: outcome.record.valueWei,
    paidEth: outcome.record.valueEth,
    verifiedAt: outcome.record.verifiedAt
  });
}
