const DEFAULT_ETH_RECEIVER = '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05';
const DEFAULT_SOL_RECEIVER = '5hJCwTRzcY7wChfpdHppK36sz39tvdq6S19UYNZpmKCP';
const DEFAULT_TRUST_WALLET_URL = 'https://link.trustwallet.com/u/FederalNational';

const ETH_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const SOL_ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Realistic commercial M2M micro-toll ladder (USD per fetch, aligned with x402 v2 & Cloudflare Pay Per Crawl)
const DEFAULT_STEP_DOWN_LADDER = [0.05, 0.025, 0.015, 0.005];

function resolveNativeReceivers() {
  let ethCandidate = String(
    process.env.TRUST_WALLET_ETH_ADDRESS ||
      process.env.TRUST_WALLET_ETH_RECEIVER ||
      process.env.TRUST_WALLET_ETHEREUM_ADDRESS ||
      process.env.TRUST_WALLET_EVM_ADDRESS ||
      process.env.TRUST_WALLET_ADDRESS ||
      ''
  ).trim();
  if (!ETH_ADDR_RE.test(ethCandidate)) {
    for (const [key, rawVal] of Object.entries(process.env)) {
      if (!key.toUpperCase().startsWith('TRUST_WALLET_')) continue;
      const val = String(rawVal || '').trim();
      if (ETH_ADDR_RE.test(val)) {
        ethCandidate = val;
        break;
      }
    }
  }
  const ethAddr = ETH_ADDR_RE.test(ethCandidate)
    ? ethCandidate.toLowerCase()
    : DEFAULT_ETH_RECEIVER.toLowerCase();

  let solAddr = String(
    process.env.TRUST_WALLET_SOL_ADDRESS ||
      process.env.TRUST_WALLET_SOL_RECEIVER ||
      process.env.TRUST_WALLET_SOLANA_ADDRESS ||
      ''
  ).trim();
  if (!SOL_ADDR_RE.test(solAddr)) {
    for (const [key, rawVal] of Object.entries(process.env)) {
      if (!key.toUpperCase().startsWith('TRUST_WALLET_')) continue;
      const val = String(rawVal || '').trim();
      if (SOL_ADDR_RE.test(val) && !ETH_ADDR_RE.test(val)) {
        solAddr = val;
        break;
      }
    }
  }
  if (!SOL_ADDR_RE.test(solAddr)) solAddr = DEFAULT_SOL_RECEIVER;

  const ethRpcUrl = String(process.env.ETHEREUM_RPC_URL || process.env.ETH_RPC_URL || '').trim();
  const chain = /\bbase\b/i.test(ethRpcUrl) ? 'base' : 'ethereum';
  const trustWalletUrl = String(process.env.TRUST_WALLET_URL || '').trim() || DEFAULT_TRUST_WALLET_URL;
  return { ethAddr, solAddr, chain, trustWalletUrl };
}

function getDynamicTariff(reqPath = '') {
  const p = String(reqPath).toLowerCase();
  if (p.includes('/stems/master') || p.includes('/stems/') || p.includes('/thesis')) {
    return {
      amountUsd: 0.015,
      tier: 'STEM_MASTER_MICRO_TOLL',
      assetType: 'MASTER_STEM_VECTOR',
      encoding: 'WAV_24BIT',
      isni: '0000 0005 2901 4366'
    };
  }
  if (p.includes('/catalog') || p.includes('/content') || p.includes('/api/arena/consume')) {
    return {
      amountUsd: 0.005,
      tier: 'CATALOG_CONTENT_MICRO_TOLL',
      assetType: 'TELEMETRY_VECTOR',
      encoding: 'JSON_VECTOR',
      isni: '0000 0005 2901 4366'
    };
  }
  return {
    amountUsd: 0.002,
    tier: 'STANDARD_M2M_MICRO_TOLL',
    assetType: 'API_METADATA',
    encoding: 'JSON',
    isni: '0000 0005 2901 4366'
  };
}

function getSessionStepDownToll(attempts, ladder = DEFAULT_STEP_DOWN_LADDER) {
  const seq = Array.isArray(ladder) && ladder.length > 0 ? ladder : DEFAULT_STEP_DOWN_LADDER;
  const idx = Math.max(0, Math.min(Number(attempts || 1) - 1, seq.length - 1));
  return {
    stepIndex: idx + 1,
    maxSteps: seq.length,
    amountUsd: seq[idx],
    floorUsd: seq[seq.length - 1]
  };
}

function buildNativeX402Challenge(amountUsd = 0.005, resourcePath = '/') {
  const { ethAddr, solAddr, chain } = resolveNativeReceivers();
  const safeUsd = Number.isFinite(Number(amountUsd)) && Number(amountUsd) > 0 ? Number(amountUsd) : 0.005;
  const priceStr = safeUsd.toFixed(3);
  const amountRequired = '15000000000000';

  const x402Descriptor = {
    x402Version: 2,
    protocol: 'M2M-HTTP-402',
    resource: String(resourcePath || '/'),
    currency: 'USD',
    amountUsd: priceStr,
    recipient: ethAddr,
    payTo: ethAddr,
    chain,
    amountRequired,
    paymentHeader: 'X-Payment-Tx',
    licensingTerms: '/licensing/terms',
    accepts: [
      {
        scheme: 'exact',
        network: chain === 'base' ? 'eip155:8453' : 'eip155:1',
        asset: 'ETH',
        payTo: ethAddr,
        maxAmountRequiredWei: amountRequired
      }
    ]
  };

  const paymentRequiredBase64 = Buffer.from(JSON.stringify(x402Descriptor), 'utf8').toString('base64');

  return {
    header: paymentRequiredBase64,
    crawlerPrice: priceStr,
    recipient: ethAddr,
    chain,
    amountRequired,
    payload: {
      protocol: 'M2M-HTTP-402',
      recipient: ethAddr,
      payTo: ethAddr,
      chain,
      amountRequired,
      amountUsd: priceStr,
      paymentHeader: 'X-Payment-Tx',
      instructions: 'Broadcast payment on-chain and retry with header: X-Payment-Tx: <txHash>',
      licensingTerms: '/licensing/terms',
      activeRails: ['M2M_HTTP_402_ALCHEMY_READONLY'],
      configured: Boolean(ethAddr),
      isni: '0000 0005 2901 4366',
      ethereum: {
        network: chain === 'base' ? 'Base Mainnet (Alchemy Read-Only RPC)' : 'Ethereum Mainnet (Alchemy Read-Only RPC)',
        asset: 'ETH',
        standard: 'NATIVE_ETH',
        configured: Boolean(ethAddr),
        receiverAddress: ethAddr,
        minWei: amountRequired
      },
      solana: {
        network: 'Solana Mainnet-Beta (Static Receiver)',
        asset: 'SOL',
        standard: 'NATIVE_SOL',
        configured: Boolean(solAddr),
        receiverAddress: solAddr,
        minLamports: '50000'
      },
      tokenHeader: 'X-Payment-Tx'
    }
  };
}

function signalDynamicTariff(res, reqPath = '', overrideAmountUsd) {
  if (!res || typeof res.setHeader !== 'function') return null;
  const tariff = getDynamicTariff(reqPath);
  const effectiveUsd =
    Number.isFinite(Number(overrideAmountUsd)) && Number(overrideAmountUsd) > 0
      ? Number(overrideAmountUsd)
      : tariff.amountUsd;
  const challenge = buildNativeX402Challenge(effectiveUsd, reqPath);

  res.setHeader('Link', '</licensing/terms>; rel="terms-of-service", </terms/tariff.json>; rel="payment-terms"');
  res.setHeader('PAYMENT-REQUIRED', challenge.header);
  res.setHeader('X-Payment-Protocol', 'M2M-HTTP-402');
  res.setHeader('X-Payment-Recipient', challenge.recipient);
  res.setHeader('X-Payment-Chain', challenge.chain);
  res.setHeader('X-Payment-Amount-Required', challenge.amountRequired);
  res.setHeader('X-Payment-Header', 'X-Payment-Tx');
  res.setHeader('crawler-price', challenge.crawlerPrice);
  res.setHeader('crawler-currency', 'USD');
  res.setHeader('X-JA4-Consistency', 'REQUIRED');
  res.setHeader('X-M2M-Toll-Required-USD', challenge.crawlerPrice);
  res.setHeader('X-Provenance-Origin', 'urn:axiom:vault:ISNI:0000000529014366');
  return challenge;
}

function emit402Toll(res, details = {}) {
  const tariff = getDynamicTariff(details.path || '/');
  const amountUsd = Number(details.amountUsd) > 0 ? Number(details.amountUsd) : tariff.amountUsd;
  const challenge = signalDynamicTariff(res, details.path || '/', amountUsd);
  return res.status(402).json({
    status: 402,
    error: 'Payment Required',
    protocol: 'M2M-HTTP-402',
    recipient: challenge.recipient,
    payTo: challenge.recipient,
    chain: challenge.chain,
    amountRequired: challenge.amountRequired,
    instructions: 'Broadcast payment on-chain and retry with header: X-Payment-Tx: <txHash>',
    lane: details.lane || 'X402_NATIVE_SETTLEMENT_GATE',
    topology: 'AUTONOMOUS_M2M_HTTP_402_STATIC_TREASURY',
    isni: '0000 0005 2901 4366',
    demandedTollUsd: `$${amountUsd.toFixed(3)} USD`,
    settlement: challenge.payload,
    ...details.extraBody
  });
}

module.exports = {
  DEFAULT_STEP_DOWN_LADDER,
  resolveNativeReceivers,
  getDynamicTariff,
  getSessionStepDownToll,
  buildNativeX402Challenge,
  signalDynamicTariff,
  emit402Toll
};
