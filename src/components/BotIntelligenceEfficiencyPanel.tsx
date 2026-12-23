import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Fingerprint,
  Layers,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles
} from 'lucide-react';

interface PinnedSpooferRecord {
  tlsNetworkKey: string;
  ja4: string;
  asn: string;
  observedUAs: string[];
  observedFamilies: string[];
  actorKeys: string[];
  totalHits: number;
  dailyHitsCount: number;
  spoofStrikes: number;
  spoofContradictions: string[];
  maskRotationDetected: boolean;
  punitiveMultiplier: 1 | 3;
  edgeBanDispatched: boolean;
  lastSeenAt: string;
}

interface SpoofIncident {
  incidentId: string;
  canaryId: string;
  canarySignature: string;
  timestamp: string;
  tlsNetworkKey: string;
  asn: string;
  ja4: string;
  path: string;
  claimedUa: string;
  contradictions: string[];
  maskCountOnTls: number;
  spoofStrikes: number;
  punitiveTollEth: string;
  punitiveTollSol: string;
  punitivePriceUsd: string;
}

interface EngineOverview {
  generatedAt: string;
  config: {
    svuMaxSupply: number;
    freeRequestsPerDay: number;
    spoofSurgeMultiplier?: number;
    powDifficultyBits?: number;
    maxNovelEpochsPerActorDay: number;
    pivotDriftThreshold: number;
    maxRetryAfterSec: number;
    protectedIndexers: string[];
    currentTermsHash: string;
  };
  pipeHealth: {
    totalRequestsObserved: number;
    passthroughIndexers: number;
    passthroughClean: number;
    fedWatermarked: number;
    tolled402: number;
    paced429: number;
    dedupedHitsCollapsed: number;
    embeddingsExecuted: number;
    embeddingsSavedByDedupe: number;
    spoofAttemptsCaught?: number;
    fakeIndexersCaught?: number;
    maskRotationsCaught?: number;
    punitive3xTollsIssued?: number;
    powChallengesSolved?: number;
    activeObservationRows: number;
    distinctActorsTracked: number;
    dedupeCompressionRatio: number;
  };
  counterSpoof?: {
    posture: string;
    freeRequestsPerDay: number;
    spoofSurgeMultiplier: number;
    powDifficultyBits: number;
    punitive3xTariff: {
      eth: string;
      sol: string;
      usd: string;
    };
    counters: {
      spoofAttemptsCaught: number;
      fakeIndexersCaught: number;
      maskRotationsCaught: number;
      punitive3xTollsIssued: number;
      powChallengesSolved: number;
      activeTlsPins: number;
      flaggedSpooferPins: number;
    };
    pinnedSpoofers: PinnedSpooferRecord[];
    recentSpoofIncidents: SpoofIncident[];
  };
  svuSupply: {
    minted: number;
    maxSupply: number;
    remainingSupply: number;
    saturation: number;
    headHash: string;
    byClass: {
      genesis: number;
      family: number;
      pivot: number;
      correlation: number;
      conversion: number;
    };
    recentTokens: Array<{
      seq: number;
      tokenId: string;
      tokenClass: string;
      rarity: number;
      actorKey: string;
      family: string;
      epoch: string;
      evidence: {
        hits: number;
        vantagePoints: number;
        drift: number | null;
        score: number;
        note: string;
      };
      mintedAt: string;
    }>;
  };
  effectiveness: {
    basis: string;
    bestLever: string;
    byRung: Array<{
      rung: string;
      interventions: number;
      distinctActors: number;
      conversions: number;
      conversionRate: number;
    }>;
  };
  actors: Array<{
    actorKey: string;
    family: string;
    operator: string;
    vantagePoints: string[];
    totalHits: number;
    uniqueEpochs: number;
    dailyHitsCount: number;
    lastDrift: number | null;
    lastRung: string;
    termsAccepted: boolean;
    m2mConverted: boolean;
    feed: {
      token: string | null;
      marker: string | null;
      served: number;
      ignoredFeed: boolean;
    };
  }>;
}

interface CohortRollupResponse {
  ok: boolean;
  generatedAt: string;
  totalExternalHits: number;
  excludedInternalGameHits: number;
  substationTotals: {
    'SUB-01-YBL-STEMS': number;
    'SUB-02-DRS-LATENT': number;
    'SUB-04-PERIMETER-CREDENTIAL': number;
  };
  cohorts: Array<{
    cohortId: string;
    label: string;
    phase: string;
    edgeAction: string;
    hits: number;
    sharePct: number;
    asns: string[];
    substations: Record<string, number>;
    topPaths: Array<{ path: string; hits: number }>;
    firstSeenUtc: string | null;
    lastSeenUtc: string | null;
  }>;
}

interface CloudflareExportResponse {
  ok: boolean;
  phase1WafExpression: string;
  phase2WorkerSnippet: string;
}

interface LiveMainnetRevenueResponse {
  ok: boolean;
  checkedAt: string;
  m2mGate?: {
    protocol: string;
    headerName: string;
    recipient: string;
    treasuryEnvConfigured: boolean;
    alchemyConfigured: boolean;
    chain: 'base' | 'ethereum';
    amountRequired: string;
    amountRequiredEth: string;
    redeemedCount: number;
    explorerBaseUrl: string;
  };
  receivers: {
    ethereum: {
      address: string;
      chain?: 'base' | 'ethereum';
      alchemyConfigured?: boolean;
      liveBalanceEth: number | null;
      rpcReachable: boolean;
      minTollEth: number;
      explorerUrl: string;
    };
    solana: {
      address: string;
      liveBalanceSol: number | null;
      rpcReachable: boolean;
      minTollSol: number;
      explorerUrl: string;
    };
  };
  capturedThroughGateway: {
    verifiedSettlementCount: number;
    totalEth: number;
    totalSol: number;
  };
  recentVerifiedPayments: Array<{
    paymentId: string;
    chain: 'ethereum' | 'solana';
    txRef: string;
    amountNative: number;
    assetSymbol: 'ETH' | 'SOL';
    explorerUrl: string;
    verifiedAt: string;
  }>;
}

interface PartnerflowStatusResponse {
  ok: boolean;
  exists: boolean;
  ledgerFile: string;
  totalEvents: number;
  byType: Record<string, number>;
  chainIntegrityErrors: number;
  verified: boolean;
  headHash: string;
  latestEvent: {
    seq: number;
    eventId: string;
    type: string;
    timestamp: string;
    domain: string;
    eventHash: string;
    anchoredTx?: string;
  } | null;
  recentEvents: Array<{
    seq: number;
    eventId: string;
    type: string;
    timestamp: string;
    domain: string;
    eventHash: string;
    anchoredTx?: string;
  }>;
}

export const BotIntelligenceEfficiencyPanel: React.FC<{
  hideSecondaryTools?: boolean;
  onOpenTool?: (tool: 'cloudflare-kit' | 'ledger-viewer') => void;
}> = ({ hideSecondaryTools = false, onOpenTool }) => {
  const [overview, setOverview] = useState<EngineOverview | null>(null);
  const [cohortRollup, setCohortRollup] = useState<CohortRollupResponse | null>(null);
  const [cfExport, setCfExport] = useState<CloudflareExportResponse | null>(null);
  const [revenue, setRevenue] = useState<LiveMainnetRevenueResponse | null>(null);
  const [partnerflow, setPartnerflow] = useState<PartnerflowStatusResponse | null>(null);
  const [sealingCheckpoint, setSealingCheckpoint] = useState<boolean>(false);
  const [showCfRules, setShowCfRules] = useState<boolean>(false);
  const [copiedLabel, setCopiedLabel] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');
  const [markerInput, setMarkerInput] = useState<string>('');
  const [provenanceResult, setProvenanceResult] = useState<any>(null);

  const loadOverview = useCallback(async () => {
    try {
      const [ovRes, rollupRes, cfRes, revRes, pfRes] = await Promise.all([
        fetch('/api/intel/engine/overview', { cache: 'no-store' }),
        fetch('/api/intel/cohorts/rollup', { cache: 'no-store' }),
        fetch('/api/intel/cloudflare-export', { cache: 'no-store' }),
        fetch('/api/payments/m2m/revenue', { cache: 'no-store' }),
        fetch('/api/ledger/partnerflow/status', { cache: 'no-store' })
      ]);
      if (ovRes.ok) {
        const json = await ovRes.json();
        if (json?.ok) setOverview(json);
      }
      if (rollupRes.ok) {
        const rJson = await rollupRes.json();
        if (rJson?.ok) setCohortRollup(rJson);
      }
      if (cfRes.ok) {
        const cJson = await cfRes.json();
        if (cJson?.ok) setCfExport(cJson);
      }
      if (revRes.ok) {
        const rvJson = await revRes.json();
        if (rvJson?.ok) setRevenue(rvJson);
      }
      if (pfRes.ok) {
        const pfJson = await pfRes.json();
        if (pfJson?.ok) setPartnerflow(pfJson);
      }
    } catch {}
  }, []);

  const sealPartnerflowCheckpoint = async () => {
    setSealingCheckpoint(true);
    try {
      const res = await fetch('/api/ledger/partnerflow/checkpoint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: 'drsdairfna.online',
          note: 'Operator SHA-256 ledger integrity checkpoint'
        })
      });
      const data = await res.json();
      if (data?.ok && data?.report) {
        setPartnerflow(data.report);
        setNotice(
          `PartnerFlow checkpoint #${data.checkpoint.seq} sealed (head=${String(data.checkpoint.eventHash).slice(0, 14)}..., errors=${data.report.chainIntegrityErrors})`
        );
      } else {
        setNotice(data?.message || data?.error || 'Could not seal checkpoint.');
      }
    } catch {
      setNotice('Unable to reach PartnerFlow checkpoint endpoint.');
    } finally {
      setSealingCheckpoint(false);
    }
  };

  const copySnippet = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel(''), 2500);
    } catch {}
  };

  useEffect(() => {
    void loadOverview();
    const timer = window.setInterval(() => void loadOverview(), 10_000);
    return () => window.clearInterval(timer);
  }, [loadOverview]);

  const runProbe = async (
    label: string,
    payload: {
      userAgent: string;
      path: string;
      vantagePoint: string;
      asn: string;
      ja4: string;
      repeatCount?: number;
      acceptLanguage?: string;
      secChUa?: string;
      secChUaPlatform?: string;
      secChUaMobile?: string;
      cfVerifiedBot?: boolean;
    }
  ) => {
    setBusy(true);
    setNotice('');
    try {
      const res = await fetch('/api/intel/engine/observe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data?.overview) setOverview(data.overview);
      const d = data?.decision;
      const mintedCount = Array.isArray(data?.mintedTokens) ? data.mintedTokens.length : 0;
      const spoofTag = d?.isSpoofing
        ? ` | SPOOF CAUGHT (${d?.punitiveMultiplier}x SURGE -> $0.045 / 0.000045 ETH, strikes=${d?.spoofStrikes}, canary=${d?.forensicCanary?.canaryId || 'logged'}, reason=${d?.spoofContradictions?.[0] || 'stack_mismatch'})`
        : '';
      setNotice(
        `${label}: HTTP ${d?.httpStatus} (${d?.rung}) | pin=${d?.tlsNetworkKey || 'n/a'} | epochHits=${d?.epochHits} | SVU=${mintedCount}${spoofTag}`
      );
      if (d?.watermarkMarker) setMarkerInput(d.watermarkMarker);
    } catch {
      setNotice(`Could not run ${label}.`);
    } finally {
      setBusy(false);
    }
  };

  const runMaskRotationTrap = async () => {
    setBusy(true);
    setNotice('');
    try {
      // Pass 1: Honest Bytespider UA on AS138699 + JA4
      await fetch('/api/intel/engine/observe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userAgent: 'Bytespider/1.0 (https://zhanzhang.toutiao.com/)',
          path: '/stems/master/ybl-session-01.wav',
          vantagePoint: 'ybl250.online',
          asn: 'AS138699',
          ja4: 't13d1516h2_bytedance_rotator'
        })
      });
      // Pass 2: Same JA4 + AS138699 rotates mask to Spoofed Android 10 Chrome!
      const res2 = await fetch('/api/intel/engine/observe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Mobile Safari/537.36',
          path: '/stems/master/ybl-session-01.wav',
          vantagePoint: 'ybl250.online',
          asn: 'AS138699',
          ja4: 't13d1516h2_bytedance_rotator',
          secChUaPlatform: '"Linux"',
          secChUaMobile: '?0'
        })
      });
      const data = await res2.json();
      if (data?.overview) setOverview(data.overview);
      const d = data?.decision;
      setNotice(
        `Mask-Ripper Caught Rotation on ${d?.tlsNetworkKey}: Bytespider -> Spoofed Android 10 pinned under 1 identity -> HTTP ${d?.httpStatus} (${d?.punitiveMultiplier}x Punitive Surge, contradictions=${(d?.spoofContradictions || []).join(' + ')})`
      );
    } catch {
      setNotice('Unable to run mask rotation test.');
    } finally {
      setBusy(false);
    }
  };

  const countLeadingZeros = (bytes: Uint8Array): number => {
    let bits = 0;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b === 0) {
        bits += 8;
      } else {
        bits += Math.clz32(b) - 24;
        break;
      }
    }
    return bits;
  };

  const runLiveHashcashPowUnlock = async () => {
    if (!overview?.config?.currentTermsHash) return;
    setBusy(true);
    setNotice('Solving 16-bit SHA-256 Hashcash challenge in browser CPU...');
    try {
      const asn = 'AS8075';
      const ja4 = 't13d1516h2_openai_auto';
      // 1. First verify unpaid /licensing/accept is blocked with HTTP 402
      const unpaidRes = await fetch('/licensing/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          termsHash: overview.config.currentTermsHash,
          userAgent: 'GPTBot/1.2 (+https://openai.com/gptbot)',
          asn,
          ja4,
          vantagePoint: 'ybl250.online'
        })
      });
      const unpaidData = await unpaidRes.json();
      const challengeToken: string | undefined = unpaidData?.powChallenge?.challengeToken;
      const diffBits: number = unpaidData?.powChallenge?.difficultyBits || 16;
      if (unpaidRes.status !== 402 || !challengeToken) {
        setNotice(`Unexpected response testing unpaid gate: HTTP ${unpaidRes.status}`);
        return;
      }

      // 2. Burn real SHA-256 work to find leading zero bits >= diffBits
      const enc = new TextEncoder();
      let nonce = 0;
      let solution = '';
      const started = performance.now();
      while (nonce < 600_000) {
        const candidate = String(nonce);
        const digestBuf = await window.crypto.subtle.digest(
          'SHA-256',
          enc.encode(`${challengeToken}:${candidate}`)
        );
        if (countLeadingZeros(new Uint8Array(digestBuf)) >= diffBits) {
          solution = candidate;
          break;
        }
        nonce += 1;
      }
      const elapsedMs = Math.round(performance.now() - started);
      if (!solution) {
        setNotice('PoW search exceeded iteration cap; click again.');
        return;
      }

      // 3. Exchange solution for single-use X-Hashcash-Proof
      const verifyRes = await fetch('/api/intel/pow/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken, solution })
      });
      const verifyJson = await verifyRes.json();
      if (!verifyJson?.ok || !verifyJson?.proofHeaderValue) {
        setNotice(`PoW verify rejected: ${verifyJson?.error || 'error'}`);
        return;
      }

      // 4. Redeem single-use X-Hashcash-Proof on /licensing/accept
      const acceptRes = await fetch('/licensing/accept', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Hashcash-Proof': verifyJson.proofHeaderValue
        },
        body: JSON.stringify({
          termsHash: overview.config.currentTermsHash,
          userAgent: 'GPTBot/1.2 (+https://openai.com/gptbot)',
          asn,
          ja4,
          vantagePoint: 'ybl250.online'
        })
      });
      const data = await acceptRes.json();
      await loadOverview();
      if (data?.ok) {
        setMarkerInput(data.provenanceMarker || '');
        setNotice(
          `Unpaid bypass blocked (402) -> Solved ${verifyJson.leadingZeroBits}-bit SHA-256 PoW in ${nonce.toLocaleString()} hashes (${elapsedMs}ms) -> Unlocked single-use watermarked token (${data.provenanceMarker})`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const lookupProvenance = async () => {
    const clean = markerInput.trim();
    if (!clean) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/provenance/${encodeURIComponent(clean)}`, { cache: 'no-store' });
      const data = await res.json();
      setProvenanceResult(data);
    } finally {
      setBusy(false);
    }
  };

  if (!overview) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 font-mono text-xs text-slate-400">
        Loading Pipe-Health, Dedupe Gate &amp; Novelty SVU Engine...
      </div>
    );
  }

  const { pipeHealth: ph, svuSupply: svu, effectiveness: eff } = overview;

  return (
    <section className="rounded-xl border border-cyan-500/40 bg-slate-950/95 p-5 font-mono text-xs text-slate-100 space-y-5">
      {/* HEADER */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-rose-400">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>GLOVES-OFF COUNTER-SPOOFING &bull; 0 FREE HANDOUTS &bull; 3X PUNITIVE ANTI-SPOOF SURGE &bull; HASHCASH POW</span>
          </div>
          <h3 className="text-base font-bold text-white mt-1">
            Adversarial Mask-Ripper, Mandatory x402 ETH/SOL Gate &amp; Capped Novelty SVU Engine
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5 max-w-3xl">
            Bare User-Agent strings are never trusted: search indexers must match verified ASNs + TLS, while bots rotating UAs on the same JA4+ASN stack are pinned and hit with a 3x punitive x402 surge (0.000045 ETH / 0.000150 SOL / $0.045 USD) + signed canary receipt. Free allowance is {overview.config.freeRequestsPerDay} requests/day (pay on-chain or burn 16-bit SHA-256 CPU PoW).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200 inline-flex items-center gap-1"
          >
            <span>/robots.txt</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="/.well-known/bothunt"
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-[10px] font-bold text-cyan-300 inline-flex items-center gap-1"
          >
            <span>/.well-known/bothunt</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="/licensing/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1"
          >
            <span>/licensing/terms</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/60 text-cyan-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI STRIP: PIPE HEALTH + STORAGE DEDUPE + CAPPED SVU SUPPLY */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg bg-slate-900/90 border border-emerald-500/40 p-3.5 space-y-1">
          <span className="text-[10px] uppercase text-slate-400 font-bold flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>Hard-Capped Novelty SVU</span>
          </span>
          <div className="text-lg font-black text-emerald-300 tabular-nums">
            {svu.minted.toLocaleString()} / {svu.maxSupply.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400">
            Saturation {(svu.saturation * 100).toFixed(2)}% &bull; Chain {svu.headHash.slice(0, 10)}...
          </div>
        </div>

        <div className="rounded-lg bg-slate-900/90 border border-cyan-500/40 p-3.5 space-y-1">
          <span className="text-[10px] uppercase text-slate-400 font-bold flex items-center gap-1.5">
            <Layers className="w-3 h-3 text-cyan-400" />
            <span>Storage Dedupe Compression</span>
          </span>
          <div className="text-lg font-black text-cyan-300 tabular-nums">
            {ph.dedupeCompressionRatio.toFixed(1)}x ({ph.embeddingsSavedByDedupe.toLocaleString()} saved)
          </div>
          <div className="text-[10px] text-slate-400">
            {ph.activeObservationRows} rows &bull; {ph.embeddingsExecuted} vectors computed
          </div>
        </div>

        <div className="rounded-lg bg-slate-900/90 border border-sky-500/40 p-3.5 space-y-1">
          <span className="text-[10px] uppercase text-slate-400 font-bold flex items-center gap-1.5">
            <Activity className="w-3 h-3 text-sky-400" />
            <span>Pipe-Health Ladder</span>
          </span>
          <div className="text-sm font-black text-sky-200 tabular-nums">
            {ph.fedWatermarked} Fed &bull; {ph.tolled402} 402 &bull; {ph.paced429} 429
          </div>
          <div className="text-[10px] text-slate-400">
            {ph.passthroughIndexers} Indexers 0ms &bull; {ph.passthroughClean} Humans clean
          </div>
        </div>

        <div className="rounded-lg bg-slate-900/90 border border-blue-500/40 p-3.5 space-y-1">
          <span className="text-[10px] uppercase text-slate-400 font-bold flex items-center gap-1.5">
            <Fingerprint className="w-3 h-3 text-blue-400" />
            <span>Correlated Actors</span>
          </span>
          <div className="text-lg font-black text-blue-300 tabular-nums">
            {ph.distinctActorsTracked.toLocaleString()} ACTORS
          </div>
          <div className="text-[10px] text-slate-400">
            Best lever: <span className="text-emerald-300 font-bold">{eff.bestLever}</span>
          </div>
        </div>
      </div>

      {/* NOVELTY SVU RARITY BREAKDOWN */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {[
          { key: 'genesis', label: 'R1 Genesis', val: svu.byClass.genesis, desc: 'First actor sighting' },
          { key: 'family', label: 'R2 Family+Epoch', val: svu.byClass.family, desc: 'Monthly bot timeline' },
          { key: 'pivot', label: 'R3 Drift Pivot', val: svu.byClass.pivot, desc: 'Cosine drift >= 0.15' },
          { key: 'correlation', label: 'R4 Cross-Domain', val: svu.byClass.correlation, desc: 'Multi-vantage match' },
          { key: 'conversion', label: 'R5 M2M Convert', val: svu.byClass.conversion, desc: 'Terms / Toll accepted' }
        ].map((item) => (
          <div key={item.key} className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2">
            <div className="text-[10px] font-bold text-cyan-300 uppercase">{item.label}</div>
            <div className="text-base font-black text-white tabular-nums">{item.val}</div>
            <div className="text-[9px] text-slate-400">{item.desc}</div>
          </div>
        ))}
      </div>

      {/* INTERACTIVE MECHANICAL BENCH (VERIFY DEDUPE, DRIFT, INDEXER ALLOWLIST & SELF-SERVE TERMS) */}
      <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase text-cyan-300 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            <span>Live Mechanical Verification Bench (Zero Simulated Dollars)</span>
          </span>
          <span className="text-[10px] text-slate-400">
            Protected Indexers: {overview.config.protectedIndexers.slice(0, 5).join(', ')}...
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runProbe('Googlebot 0ms Protection', {
                userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
                path: '/content/catalog',
                vantagePoint: 'ybl250.online',
                asn: 'AS15169',
                ja4: 't13d1516h2_googlebot'
              })
            }
            className="px-2.5 py-1.5 rounded-lg bg-emerald-950 hover:bg-emerald-900 border border-emerald-500/50 text-emerald-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            1. Verified Googlebot (AS15169 -&gt; 200)
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runProbe('50x Burst Dedupe Gate', {
                userAgent: 'Bytespider/1.0 (https://zhanzhang.toutiao.com/)',
                path: '/content/catalog',
                vantagePoint: 'ybl250.online',
                asn: 'AS138699',
                ja4: 't13d1516h2_bytespider_v1',
                repeatCount: 50
              })
            }
            className="px-2.5 py-1.5 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            2. Fire 50x Identical Burst (Collapse -&gt; 1 Row)
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runProbe('Cross-Domain + Behavioral Pivot', {
                userAgent: 'Bytespider/1.0 (https://zhanzhang.toutiao.com/)',
                path: '/stems/preview/track-01',
                vantagePoint: 'digitalrealmsciences.online',
                asn: 'AS138699',
                ja4: 't13d1516h2_bytespider_v1',
                repeatCount: 1
              })
            }
            className="px-2.5 py-1.5 rounded-lg bg-sky-950 hover:bg-sky-900 border border-sky-500/50 text-sky-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            3. Trigger Drift Pivot &amp; Cross-Domain Match
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void runLiveHashcashPowUnlock()}
            className="px-2.5 py-1.5 rounded-lg bg-blue-950 hover:bg-blue-900 border border-blue-500/50 text-blue-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
          >
            4. Solve Live 16-Bit SHA-256 PoW (Block Unpaid -&gt; Unlock 1 Read)
          </button>
        </div>

        {/* GLOVES-OFF ADVERSARIAL COUNTER-SPOOFING & 3X PUNITIVE SURGE CONSOLE */}
        <div className="rounded-lg bg-slate-950/95 border border-rose-500/40 p-3 space-y-2.5 mt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              <span>Counter-Spoofing Mask-Ripper &amp; 3x Punitive Surge Traps (0.000045 ETH / 0.000150 SOL / $0.045)</span>
            </div>
            <a
              href="/api/intel/spoofers/docket"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2 py-0.5 rounded bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-[10px] font-bold inline-flex items-center gap-1"
            >
              <span>Spoofer Docket JSON</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {[
              { label: 'Spoof Hits Caught', val: overview.counterSpoof?.counters.spoofAttemptsCaught ?? ph.spoofAttemptsCaught ?? 0 },
              { label: 'Fake Indexers Ripped', val: overview.counterSpoof?.counters.fakeIndexersCaught ?? ph.fakeIndexersCaught ?? 0 },
              { label: 'TLS Mask Rotations', val: overview.counterSpoof?.counters.maskRotationsCaught ?? ph.maskRotationsCaught ?? 0 },
              { label: '3x Surge 402s Issued', val: overview.counterSpoof?.counters.punitive3xTollsIssued ?? ph.punitive3xTollsIssued ?? 0 },
              { label: '16-Bit PoWs Solved', val: overview.counterSpoof?.counters.powChallengesSolved ?? ph.powChallengesSolved ?? 0 }
            ].map((stat) => (
              <div key={stat.label} className="rounded bg-slate-900/90 border border-rose-500/25 px-2.5 py-1.5">
                <div className="text-[9px] uppercase text-slate-400 font-bold">{stat.label}</div>
                <div className="text-sm font-black text-rose-300 tabular-nums">{stat.val.toLocaleString()}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runProbe('Fake Googlebot Impersonator (AS14061)', {
                  userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
                  path: '/content/catalog',
                  vantagePoint: 'ybl250.online',
                  asn: 'AS14061',
                  ja4: 't13d1516h1_python_requests_spoof'
                })
              }
              className="px-2.5 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/60 text-rose-100 text-[10px] font-bold cursor-pointer disabled:opacity-50"
            >
              Trap A: Fake Googlebot from DigitalOcean (AS14061 -&gt; 3x Surge 402)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void runMaskRotationTrap()}
              className="px-2.5 py-1.5 rounded-lg bg-amber-950 hover:bg-amber-900 border border-amber-500/60 text-amber-100 text-[10px] font-bold cursor-pointer disabled:opacity-50"
            >
              Trap B: ByteDance Mask Rotation (Bytespider -&gt; Spoofed Android 10 on Same JA4)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runProbe('Comcast Stealth Headless Mismatch (AS7922)', {
                  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
                  path: '/stems/master/ybl-session-01.wav',
                  vantagePoint: 'ybl250.online',
                  asn: 'AS7922',
                  ja4: 't13d1516h2_puppeteer_stealth'
                })
              }
              className="px-2.5 py-1.5 rounded-lg bg-purple-950 hover:bg-purple-900 border border-purple-500/60 text-purple-100 text-[10px] font-bold cursor-pointer disabled:opacity-50"
            >
              Trap C: Comcast Stealth Chrome JA4 Mismatch (AS7922 -&gt; 3x Surge 402)
            </button>
          </div>

          {overview.counterSpoof && overview.counterSpoof.pinnedSpoofers.length > 0 && (
            <div className="overflow-x-auto max-h-44 overflow-y-auto pt-1">
              <table className="w-full text-left text-[10px]">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-1 pr-2">Pinned TLS+ASN Key</th>
                    <th className="py-1 pr-2">Network / JA4</th>
                    <th className="py-1 pr-2">Ripped Masks</th>
                    <th className="py-1 pr-2">Caught Contradictions</th>
                    <th className="py-1">Strikes / Tariff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {overview.counterSpoof.pinnedSpoofers.slice(0, 8).map((pin) => (
                    <tr key={pin.tlsNetworkKey} className="hover:bg-slate-900/70">
                      <td className="py-1.5 pr-2 font-mono text-rose-300 font-bold">{pin.tlsNetworkKey}</td>
                      <td className="py-1.5 pr-2 font-mono text-slate-300">
                        {pin.asn} &bull; {pin.ja4.slice(0, 20)}
                      </td>
                      <td className="py-1.5 pr-2 text-amber-200">
                        {pin.observedFamilies.join(' -> ')} ({pin.observedUAs.length} UA)
                      </td>
                      <td className="py-1.5 pr-2 text-slate-300">
                        {pin.spoofContradictions.slice(0, 2).join(', ')}
                      </td>
                      <td className="py-1.5 whitespace-nowrap">
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-200 font-bold">
                          {pin.spoofStrikes}x strikes &bull; {pin.punitiveMultiplier}x SURGE
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {notice && (
          <div className="rounded bg-slate-950 border border-cyan-500/40 px-3 py-1.5 text-[11px] text-cyan-200">
            {notice}
          </div>
        )}

        {/* Watermark Provenance Lookup */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="text"
            value={markerInput}
            onChange={(e) => setMarkerInput(e.target.value)}
            placeholder="Paste provenance marker (e.g. wm_a1b2c3d4e5f6) to trace downstream leak..."
            className="flex-1 min-w-[240px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white"
          />
          <button
            type="button"
            disabled={busy || !markerInput.trim()}
            onClick={() => void lookupProvenance()}
            className="px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400 text-emerald-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Trace Marker</span>
          </button>
        </div>

        {provenanceResult && (
          <div className="rounded bg-slate-950 border border-emerald-500/40 p-2.5 text-[10px] text-slate-200">
            {provenanceResult.ok ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-emerald-300 font-bold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> VERIFIED ORIGIN
                </span>
                <span>Actor: <strong className="text-cyan-300">{provenanceResult.provenance.actorKey}</strong></span>
                <span>Family: <strong>{provenanceResult.provenance.family}</strong></span>
                <span>Vantage: <strong>{provenanceResult.provenance.vantagePoint}</strong></span>
                <span>Issued: <strong>{new Date(provenanceResult.provenance.issuedAt).toLocaleString()}</strong></span>
                <span>Feed Served: <strong>{provenanceResult.provenance.servedCount}x</strong></span>
              </div>
            ) : (
              <span className="text-amber-300">{provenanceResult.error || 'Marker not found'}</span>
            )}
          </div>
        )}
      </div>

      {/* CORRELATED ACTORS & BY-RUNG EFFECTIVENESS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-lg bg-slate-900/70 border border-slate-800 p-3 space-y-2">
          <div className="text-[10px] font-bold uppercase text-cyan-300">
            Correlated Actor Profiles (IP-Independent Keys)
          </div>
          {overview.actors.length === 0 ? (
            <div className="text-[11px] text-slate-400 py-4 text-center">
              No automated actors observed yet. Use the verification buttons above or wait for live crawler traffic.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-56 overflow-y-auto">
              <table className="w-full text-left text-[10px]">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-1 pr-2">Actor Key</th>
                    <th className="py-1 pr-2">Family</th>
                    <th className="py-1 pr-2">Hits / Epochs</th>
                    <th className="py-1 pr-2">Vantages</th>
                    <th className="py-1 pr-2">Drift</th>
                    <th className="py-1">Watermark / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {overview.actors.slice(0, 12).map((a) => (
                    <tr key={a.actorKey} className="hover:bg-slate-950/60">
                      <td className="py-1.5 pr-2 font-mono text-cyan-300">{a.actorKey}</td>
                      <td className="py-1.5 pr-2 text-white font-semibold">{a.family}</td>
                      <td className="py-1.5 pr-2 tabular-nums">
                        {a.totalHits} / <span className="text-emerald-300">{a.uniqueEpochs}</span>
                      </td>
                      <td className="py-1.5 pr-2 text-slate-300">{a.vantagePoints.length}</td>
                      <td className="py-1.5 pr-2 tabular-nums text-sky-300">
                        {a.lastDrift !== null ? a.lastDrift.toFixed(3) : '—'}
                      </td>
                      <td className="py-1.5 flex flex-wrap items-center gap-1.5">
                        {a.feed.token && (
                          <a
                            href={`/feed/${a.feed.token}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-300 hover:underline font-bold"
                          >
                            {a.feed.marker}
                          </a>
                        )}
                        {a.feed.ignoredFeed && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[9px] font-bold">
                            IGNORED_FEED
                          </span>
                        )}
                        {a.m2mConverted && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[9px] font-bold">
                            CONVERTED
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-lg bg-slate-900/70 border border-slate-800 p-3 space-y-2">
          <div className="text-[10px] font-bold uppercase text-emerald-300">
            Effectiveness by Rung (Per Distinct Actor)
          </div>
          <div className="space-y-1.5">
            {eff.byRung.map((row) => (
              <div
                key={row.rung}
                className="flex items-center justify-between gap-2 rounded bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 text-[10px]"
              >
                <span className="font-bold text-slate-200">{row.rung}</span>
                <div className="flex items-center gap-3 tabular-nums text-slate-400">
                  <span>{row.distinctActors} actors</span>
                  <span>{row.conversions} conv</span>
                  <span className="text-emerald-300 font-bold">
                    {(row.conversionRate * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3-PHASE OBSERVED COHORT ROLLUP & CLOUDFLARE EDGE DEPLOYMENT RULES */}
      {cohortRollup && (
        <div className="rounded-lg bg-slate-900/85 border border-emerald-500/40 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase text-emerald-300">
                3-Phase Perimeter Rollup ({cohortRollup.totalExternalHits.toLocaleString()} External Hits &bull; {cohortRollup.excludedInternalGameHits} Internal Game Rows Excluded)
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Substations: <span className="text-cyan-300">SUB-01-YBL-STEMS ({cohortRollup.substationTotals['SUB-01-YBL-STEMS']})</span> &bull;{' '}
                <span className="text-sky-300">SUB-02-DRS-LATENT ({cohortRollup.substationTotals['SUB-02-DRS-LATENT']})</span> &bull;{' '}
                <span className="text-amber-300">SUB-04-PERIMETER-CREDENTIAL ({cohortRollup.substationTotals['SUB-04-PERIMETER-CREDENTIAL']})</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hideSecondaryTools && onOpenTool ? (
                <button
                  type="button"
                  onClick={() => onOpenTool('cloudflare-kit')}
                  className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400 text-cyan-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3 h-3" />
                  <span>Open Cloudflare Kit</span>
                </button>
              ) : (
                <>
                  <a
                    href="/api/intel/cloudflare-kit/pages-dropin.zip?domain=drsdairfna.online"
                    download="drsdairfna-online-cloudflare-pages-dropin.zip"
                    className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-black inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>drsdairfna.online Pages Drop-In ZIP</span>
                  </a>
                  <a
                    href="/api/intel/cloudflare-kit/worker-bundle.zip?domain=drsdairfna.online"
                    download="drsdairfna-online-cloudflare-worker-kit.zip"
                    className="px-2.5 py-1 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[10px] font-black inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Worker + Wrangler ZIP</span>
                  </a>
                </>
              )}
              {cfExport && (
                <>
                  <button
                    type="button"
                    onClick={() => void copySnippet('Phase 1 WAF Rule', cfExport.phase1WafExpression)}
                    className="px-2.5 py-1 rounded bg-amber-950/80 hover:bg-amber-900 border border-amber-500/50 text-amber-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedLabel === 'Phase 1 WAF Rule' ? 'Copied WAF!' : 'Copy Phase 1 WAF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void copySnippet('Phase 2 402 Worker', cfExport.phase2WorkerSnippet)}
                    className="px-2.5 py-1 rounded bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedLabel === 'Phase 2 402 Worker' ? 'Copied Worker!' : 'Copy Phase 2 402 Worker'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCfRules((s) => !s)}
                    className="px-2.5 py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold cursor-pointer"
                  >
                    {showCfRules ? 'Hide Rules' : 'Preview Rules'}
                  </button>
                </>
              )}
              <a
                href="/api/intel/cohorts/rollup"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/50 text-emerald-200 text-[10px] font-bold inline-flex items-center gap-1"
              >
                <span>Rollup JSON</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1.5 pr-2">Observed Cohort</th>
                  <th className="py-1.5 pr-2">Volume / Share</th>
                  <th className="py-1.5 pr-2">ASNs</th>
                  <th className="py-1.5 pr-2">Assigned Phase</th>
                  <th className="py-1.5">Top Paths</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {cohortRollup.cohorts.map((c) => (
                  <tr key={c.cohortId} className="hover:bg-slate-950/60">
                    <td className="py-2 pr-2 font-bold text-white">{c.label}</td>
                    <td className="py-2 pr-2 tabular-nums text-cyan-300 font-bold whitespace-nowrap">
                      {c.hits.toLocaleString()} ({c.sharePct}%)
                    </td>
                    <td className="py-2 pr-2 text-slate-300 font-mono">
                      {c.asns.slice(0, 4).join(', ') || '—'}
                    </td>
                    <td className="py-2 pr-2 text-emerald-300 font-semibold">{c.phase}</td>
                    <td className="py-2 text-slate-400 font-mono">
                      {c.topPaths.slice(0, 3).map((tp) => `${tp.path} (${tp.hits})`).join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {showCfRules && cfExport && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
              <div className="rounded bg-slate-950 border border-amber-500/30 p-2.5 space-y-1">
                <div className="text-[10px] font-bold text-amber-300 uppercase">
                  Phase 1: Cloudflare WAF Expression (0 Worker CPU)
                </div>
                <pre className="text-[10px] text-slate-200 overflow-x-auto whitespace-pre-wrap">
                  {cfExport.phase1WafExpression}
                </pre>
              </div>
              <div className="rounded bg-slate-950 border border-cyan-500/30 p-2.5 space-y-1">
                <div className="text-[10px] font-bold text-cyan-300 uppercase">
                  Phase 2: Cloudflare Worker Dual-Protocol 402 (x402 v2 + crawler-price)
                </div>
                <pre className="text-[10px] text-slate-200 overflow-x-auto max-h-48 overflow-y-auto">
                  {cfExport.phase2WorkerSnippet}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live On-Chain Monetary Capture & Tx Verification Console */}
      {revenue && (
        <div className="rounded-lg border border-emerald-500/40 bg-slate-900/90 p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Live Mainnet Monetary Capture (Direct Trust Wallet ETH &amp; SOL &bull; x402 v2)
              </div>
              <div className="text-[10px] text-slate-400">
                Live Ethereum &amp; Solana Mainnet RPC balances &bull; Verified Gateway Receipts:{' '}
                <strong className="text-white">{revenue.capturedThroughGateway.verifiedSettlementCount}</strong>{' '}
                ({revenue.capturedThroughGateway.totalEth.toFixed(6)} ETH /{' '}
                {revenue.capturedThroughGateway.totalSol.toFixed(6)} SOL)
              </div>
            </div>
            <div className="flex items-center gap-2 text-[10px]">
              <a
                href={revenue.receivers.ethereum.explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-cyan-300 hover:bg-slate-800 inline-flex items-center gap-1"
              >
                <span>Etherscan</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={revenue.receivers.solana.explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-emerald-300 hover:bg-slate-800 inline-flex items-center gap-1"
              >
                <span>Solscan</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="rounded bg-slate-950 border border-slate-800 p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] text-slate-400 uppercase font-bold">ETH Trust Wallet (Mainnet)</div>
                <div className="text-xs font-mono text-cyan-200 truncate">{revenue.receivers.ethereum.address}</div>
                <div className="text-[10px] text-slate-500">
                  Min toll: {revenue.receivers.ethereum.minTollEth} ETH &bull;{' '}
                  {revenue.receivers.ethereum.rpcReachable ? 'RPC Live' : 'RPC Offline'}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-bold text-white tabular-nums">
                  {revenue.receivers.ethereum.liveBalanceEth !== null
                    ? `${revenue.receivers.ethereum.liveBalanceEth.toFixed(6)} ETH`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="rounded bg-slate-950 border border-slate-800 p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] text-slate-400 uppercase font-bold">SOL Trust Wallet (Mainnet-Beta)</div>
                <div className="text-xs font-mono text-emerald-200 truncate">{revenue.receivers.solana.address}</div>
                <div className="text-[10px] text-slate-500">
                  Min toll: {revenue.receivers.solana.minTollSol} SOL &bull;{' '}
                  {revenue.receivers.solana.rpcReachable ? 'RPC Live' : 'RPC Offline'}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-bold text-white tabular-nums">
                  {revenue.receivers.solana.liveBalanceSol !== null
                    ? `${revenue.receivers.solana.liveBalanceSol.toFixed(6)} SOL`
                    : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded bg-slate-950/90 border border-cyan-500/30 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="space-y-0.5">
              <div className="font-bold text-cyan-300 uppercase text-[10px]">
                Automated Headless M2M Protocol: {revenue.m2mGate?.protocol || 'M2M-HTTP-402'} ({(revenue.m2mGate?.chain || 'base').toUpperCase()})
              </div>
              <div className="text-slate-400">
                Machines receive HTTP 402 with your static <code className="text-cyan-200">TRUST_WALLET_*</code> address, broadcast on-chain, and retry automatically with <code className="text-emerald-300">X-Payment-Tx: &lt;txHash&gt;</code> (verified read-only via RPC).
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                  revenue.m2mGate?.alchemyConfigured
                    ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                    : 'bg-amber-950/70 border-amber-500/50 text-amber-200'
                }`}
              >
                {revenue.m2mGate?.alchemyConfigured ? 'READ-ONLY RPC PIPE LIVE' : 'RPC FALLBACK ACTIVE'}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-cyan-200">
                Redeemed: {revenue.m2mGate?.redeemedCount ?? 0}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* PartnerFlow Append-Only SHA-256 Hash-Chained Ledger (./data/partnerflow-ledger.jsonl) */}
      {!hideSecondaryTools && partnerflow && (
        <div className="rounded-lg border border-cyan-500/40 bg-slate-900/90 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>PartnerFlow Hash-Chained Ledger (./data/partnerflow-ledger.jsonl)</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${
                    partnerflow.verified
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                  }`}
                >
                  {partnerflow.verified
                    ? `SHA-256 VERIFIED (${partnerflow.chainIntegrityErrors} ERRORS)`
                    : `${partnerflow.chainIntegrityErrors} CHAIN ERRORS`}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Total Events: <strong className="text-white">{partnerflow.totalEvents}</strong> &bull; Head Hash:{' '}
                <code className="text-cyan-300">{partnerflow.headHash.slice(0, 20)}...</code>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href="/api/ledger/partnerflow/download"
                download="partnerflow-ledger.jsonl"
                className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[10px] font-black inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>Download partnerflow-ledger.jsonl</span>
              </a>
              <a
                href="/api/ledger/partnerflow/status"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-bold inline-flex items-center gap-1"
              >
                <span>Verifier JSON</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {Object.entries(partnerflow.byType).map(([type, count]) => (
              <span
                key={type}
                className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300"
              >
                {type}: <strong className="text-cyan-300 tabular-nums">{count}</strong>
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={sealingCheckpoint}
              onClick={() => void sealPartnerflowCheckpoint()}
              className="px-3 py-1.5 rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-400/60 text-cyan-200 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {sealingCheckpoint ? 'Sealing...' : 'Seal SHA-256 Checkpoint'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
