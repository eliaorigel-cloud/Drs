import React, { useState, useEffect, useCallback } from 'react';
import {
  Gamepad2,
  Cpu,
  Lock,
  Radio,
  RefreshCw,
  Shield,
  ArrowRight,
  Clock,
  CheckCircle2,
  Code2,
  Zap,
  ExternalLink
} from 'lucide-react';
import { PlayerArcadeEconomy, ScraperProfile } from '../types';
import { BotIntelligenceEfficiencyPanel } from './BotIntelligenceEfficiencyPanel';

interface JailCellRow {
  cellId: string;
  ip: string;
  userAgent: string;
  hitCount: number;
  bailRequiredSt: number;
  status: string;
}

interface RouterSessionClient {
  sessionId: string;
  routeIdHex: string;
  chain: 'ethereum' | 'solana';
  callerAddress: string;
  destinationDomain: string;
  destinationPath: string;
  currentHop: number;
  requiredHops: number;
  hopTollAtomic: string;
  ttlExtensionTollAtomic: string;
  totalPaidOnChainAtomic: string;
  totalSvuExtracted: number;
  stateCommitment: string;
  ttlRemainingSec: number;
  isExpired: boolean;
  completed: boolean;
  handoffReceiptToken: string | null;
  handoffUrl: string | null;
  finalDestinationUrl: string;
  nextHopChallenge: {
    hopNumber: number;
    algorithm: string;
    challengeNonce: string;
    expectedStateProof: string | null;
  } | null;
  verifiedHops?: Array<{
    hopNumber: number;
    verificationMode: 'MAINNET_ONCHAIN_TX' | 'DETERMINISTIC_STATE_CHALLENGE';
    proofRef: string;
    paidAtomic: string;
    svuAwarded: number;
    verifiedAt: string;
  }>;
}

interface M2MGateStatusClient {
  protocol: string;
  headerName: string;
  recipient: string;
  recipientDisplay: string;
  treasuryEnvConfigured: boolean;
  alchemyConfigured: boolean;
  alchemyProviderHost: string | null;
  chain: 'base' | 'ethereum';
  amountRequired: string;
  amountRequiredEth: string;
  redeemedCount: number;
  totalVerifiedWei: string;
  totalVerifiedEth: string;
  explorerBaseUrl: string;
}

export const CyberArenaMazeTracker: React.FC<{
  hideStackedTools?: boolean;
  onOpenTool?: (tool: 'multihop-router' | 'ledger-viewer') => void;
}> = ({ hideStackedTools = true, onOpenTool }) => {
  const [arcade, setArcade] = useState<PlayerArcadeEconomy | null>(null);
  const [profiles, setProfiles] = useState<ScraperProfile[]>([]);
  const [jailCells, setJailCells] = useState<JailCellRow[]>([]);
  const [internalSt, setInternalSt] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);

  // Automated Headless M2M HTTP-402 Payment Gate Telemetry (read-only)
  const [m2mGateStatus, setM2mGateStatus] = useState<M2MGateStatusClient>({
    protocol: 'M2M-HTTP-402',
    headerName: 'X-Payment-Tx',
    recipient: '0xaeebfeaf8dc166ae1cd97d9af540e98d8f253c05',
    recipientDisplay: '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05',
    treasuryEnvConfigured: false,
    alchemyConfigured: false,
    alchemyProviderHost: null,
    chain: 'base',
    amountRequired: '15000000000000',
    amountRequiredEth: '0.000015',
    redeemedCount: 0,
    totalVerifiedWei: '0',
    totalVerifiedEth: '0.0',
    explorerBaseUrl: 'https://basescan.org'
  });

  // Headless Deterministic Multi-Hop Route Monitor State (zero browser wallet popups or signing)
  const [destDomain, setDestDomain] = useState<string>('ybl250.online');
  const [requiredHops, setRequiredHops] = useState<number>(3);
  const [activeSession, setActiveSession] = useState<RouterSessionClient | null>(null);
  const [routerStats, setRouterStats] = useState<{
    totalSessions: number;
    completedHandoffs: number;
    totalHopsCleared: number;
    totalSvuExtracted: number;
  }>({
    totalSessions: 0,
    completedHandoffs: 0,
    totalHopsCleared: 0,
    totalSvuExtracted: 0
  });
  const [handoffResult, setHandoffResult] = useState<any>(null);
  const [routerBusy, setRouterBusy] = useState<boolean>(false);
  const [routerNotice, setRouterNotice] = useState<string>('');
  const [showContractSpecs, setShowContractSpecs] = useState<boolean>(false);
  const [contractSpecs, setContractSpecs] = useState<{
    solidity: string;
    solanaRust: string;
    ethSql: string;
    solSql: string;
  } | null>(null);

  const [liveHashes, setLiveHashes] = useState<Array<{
    chain: 'ethereum' | 'solana';
    hashOrSig: string;
    sessionId: string;
    hopNumber?: number;
    caller: string;
    paidAtomic: string;
    amountFormatted?: string;
    verifiedAt: string;
    explorerUrl: string;
  }>>([]);
  const [liveCryptoTotals, setLiveCryptoTotals] = useState<{
    totalConfirmedTxs: number;
    ethTxCount: number;
    solTxCount: number;
    totalEthFormatted: string;
    totalSolFormatted: string;
  }>({
    totalConfirmedTxs: 0,
    ethTxCount: 0,
    solTxCount: 0,
    totalEthFormatted: '0.000000 ETH',
    totalSolFormatted: '0.000000 SOL'
  });

  const loadLiveHashes = useCallback(async () => {
    try {
      const [hashesRes, gateRes] = await Promise.all([
        fetch('/api/m2m-router/live-hashes', { cache: 'no-store' }),
        fetch('/api/m2m/payment-gate/status', { cache: 'no-store' })
      ]);
      if (hashesRes.ok) {
        const data = await hashesRes.json();
        if (Array.isArray(data?.hashes)) {
          setLiveHashes(data.hashes);
        }
        if (data?.totals) {
          setLiveCryptoTotals({
            totalConfirmedTxs: Number(data.totals.totalConfirmedTxs ?? 0),
            ethTxCount: Number(data.totals.ethTxCount ?? 0),
            solTxCount: Number(data.totals.solTxCount ?? 0),
            totalEthFormatted: String(data.totals.totalEthFormatted || '0.000000 ETH'),
            totalSolFormatted: String(data.totals.totalSolFormatted || '0.000000 SOL')
          });
        }
      }
      if (gateRes.ok) {
        const gData = await gateRes.json();
        if (gData?.ok) {
          setM2mGateStatus({
            protocol: gData.protocol || 'M2M-HTTP-402',
            headerName: gData.headerName || 'X-Payment-Tx',
            recipient: gData.recipient || '0xaeebfeaf8dc166ae1cd97d9af540e98d8f253c05',
            recipientDisplay: gData.recipientDisplay || gData.recipient || '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05',
            treasuryEnvConfigured: Boolean(gData.treasuryEnvConfigured),
            alchemyConfigured: Boolean(gData.alchemyConfigured),
            alchemyProviderHost: gData.alchemyProviderHost || null,
            chain: gData.chain === 'ethereum' ? 'ethereum' : 'base',
            amountRequired: String(gData.amountRequired || '15000000000000'),
            amountRequiredEth: String(gData.amountRequiredEth || '0.000015'),
            redeemedCount: Number(gData.redeemedCount ?? 0),
            totalVerifiedWei: String(gData.totalVerifiedWei || '0'),
            totalVerifiedEth: String(gData.totalVerifiedEth || '0.0'),
            explorerBaseUrl: gData.explorerBaseUrl || 'https://basescan.org'
          });
        }
      }
    } catch {}
  }, []);

  const syncFromBackend = useCallback(async () => {
    setLoading(true);
    try {
      const [econRes, profRes, jailRes, auditRes, rtrRes] = await Promise.all([
        fetch('/api/arcade/economy'),
        fetch('/api/bots/profiles'),
        fetch('/api/jail/status'),
        fetch('/api/v1/audit/treasury'),
        fetch('/api/m2m-router/status', { cache: 'no-store' })
      ]);
      if (econRes.ok) setArcade(await econRes.json());
      if (profRes.ok) {
        const list = await profRes.json();
        setProfiles(Array.isArray(list) ? list : []);
      }
      if (jailRes.ok) {
        const jData = await jailRes.json();
        setJailCells(Array.isArray(jData.cells) ? jData.cells : []);
      }
      if (auditRes.ok) {
        const aData = await auditRes.json();
        setInternalSt(Number(aData?.internalTelemetryClaims?.totalSt ?? 0));
      }
      if (rtrRes.ok) {
        const rData = await rtrRes.json();
        if (rData?.metrics) setRouterStats(rData.metrics);
        if (Array.isArray(rData?.recentSessions) && rData.recentSessions.length > 0) {
          setActiveSession((curr) => {
            if (!curr) return rData.recentSessions[0];
            const updated = rData.recentSessions.find(
              (s: RouterSessionClient) => s.sessionId === curr.sessionId
            );
            return updated || curr;
          });
        }
      }
    } catch {
      // non-blocking sync
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void syncFromBackend();
    void loadLiveHashes();

    const onArcadeUpdate = () => {
      void syncFromBackend();
      void loadLiveHashes();
    };
    window.addEventListener('axiom-arcade-updated', onArcadeUpdate);
    const timer = setInterval(() => void loadLiveHashes(), 6000);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/stream');
      es.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if ((msg.type === 'HIT' && msg.hit?.isTarget) || msg.type === 'M2M_INTERACTION') {
            void syncFromBackend();
            void loadLiveHashes();
          }
        } catch {}
      };
    } catch {}

    return () => {
      window.removeEventListener('axiom-arcade-updated', onArcadeUpdate);
      clearInterval(timer);
      if (es) es.close();
    };
  }, [syncFromBackend, loadLiveHashes]);

  const handleOpenHeadlessRoute = async () => {
    setRouterBusy(true);
    setRouterNotice('');
    setHandoffResult(null);
    try {
      const res = await fetch('/api/m2m-router/session/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chain: 'ethereum',
          callerAddress: m2mGateStatus.recipient,
          destinationDomain: destDomain,
          destinationPath: '/api/v1/m2m-task-complete',
          requiredHops
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setRouterNotice(data?.error || 'Failed to open headless M2M checkpoint session.');
      } else {
        setActiveSession(data.session);
        setRouterNotice(data.message || 'Headless M2M checkpoint route opened.');
        await syncFromBackend();
      }
    } catch (err: any) {
      setRouterNotice(err?.message || 'Unable to open headless M2M route.');
    } finally {
      setRouterBusy(false);
    }
  };

  const handleAdvanceDeterministicChallenge = async () => {
    if (!activeSession) return;
    setRouterBusy(true);
    setRouterNotice('');
    try {
      const res = await fetch(`/api/m2m-router/session/${activeSession.sessionId}/advance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stateProof: activeSession.nextHopChallenge?.expectedStateProof || ''
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setRouterNotice(data?.error || data?.message || 'Deterministic state-proof verification failed.');
      } else {
        setActiveSession(data.session);
        setRouterNotice(
          data.completed
            ? `Final Hop ${data.hopCompleted}/${data.requiredHops} verified! Signed handoff receipt unlocked.`
            : `Checkpoint Hop ${data.hopCompleted}/${data.requiredHops} cleared (+${data.svuAwarded} SVU).`
        );
        window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
      }
    } catch (err: any) {
      setRouterNotice(err?.message || 'Advance request failed.');
    } finally {
      setRouterBusy(false);
    }
  };

  const handleExtendTtl = async () => {
    if (!activeSession) return;
    setRouterBusy(true);
    setRouterNotice('');
    try {
      const res = await fetch(`/api/m2m-router/session/${activeSession.sessionId}/extend-ttl`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extensionUnits: 1, solveTtlChallenge: true })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setRouterNotice(data?.error || 'TTL extension failed.');
      } else {
        setActiveSession(data.session);
        setRouterNotice(`Checkpoint window extended +${data.extendedSeconds}s (+${data.svuAwarded} SVU).`);
        window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
      }
    } catch (err: any) {
      setRouterNotice(err?.message || 'TTL extension error.');
    } finally {
      setRouterBusy(false);
    }
  };

  const handleExecuteDomainHandoff = async () => {
    if (!activeSession?.handoffUrl) return;
    setRouterBusy(true);
    setRouterNotice('');
    try {
      const res = await fetch(activeSession.handoffUrl);
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setRouterNotice(data?.error || 'Handoff receipt rejected.');
      } else {
        setHandoffResult(data);
        setRouterNotice(`Handoff authorized -> ${data.targetDestinationUrl}`);
        await syncFromBackend();
      }
    } catch (err: any) {
      setRouterNotice(err?.message || 'Handoff verification error.');
    } finally {
      setRouterBusy(false);
    }
  };

  const toggleContractSpecs = async () => {
    const next = !showContractSpecs;
    setShowContractSpecs(next);
    if (next && !contractSpecs) {
      try {
        const res = await fetch('/api/m2m-router/contracts');
        if (res.ok) {
          const d = await res.json();
          setContractSpecs({
            solidity: d?.solidityContract?.source || '',
            solanaRust: d?.solanaAnchorProgram?.source || '',
            ethSql: d?.bigQueryTelemetryQueries?.ethereumGasBudgetAndTracesSql || '',
            solSql: d?.bigQueryTelemetryQueries?.solanaPriorityFeeAndCpiSql || ''
          });
        }
      } catch {}
    }
  };

  const totalHits = profiles.reduce((acc, p) => acc + Number(p.totalHits || 0), 0);

  return (
    <div className="w-full bg-slate-950 border border-slate-800 rounded-xl p-6 font-mono text-slate-100 space-y-6">
      {/* HEADER BAR */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 animate-ping" />
            <span className="text-xs font-bold text-cyan-400 uppercase tracking-widest">
              Automated Headless M2M HTTP-402 Gate &amp; Containment Labyrinth
            </span>
          </div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            Static Treasury M2M Payment Gate (X-Payment-Tx) &amp; Live Arcade Progression
          </h2>
          <p className="text-[11px] text-slate-400 mt-1">
            Zero human wallet popups or manual signatures: machine clients receive HTTP 402 payment instructions, settle to your static Trust Wallet address, and retry with X-Payment-Tx for instant read-only on-chain RPC verification.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {hideStackedTools && onOpenTool ? (
            <button
              type="button"
              onClick={() => onOpenTool('multihop-router')}
              className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Multi-Hop Router</span>
            </button>
          ) : (
            <button
              onClick={() => void toggleContractSpecs()}
              className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{showContractSpecs ? 'Hide Contracts & SQL' : 'Solidity / Anchor / SQL'}</span>
            </button>
          )}

          <button
            onClick={() => void syncFromBackend()}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync Live State</span>
          </button>

          <div className="bg-slate-900 border border-cyan-500/40 px-4 py-2.5 rounded-xl flex items-center gap-3">
            <div className="p-2 bg-cyan-500/10 rounded-lg text-cyan-400">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase text-slate-400 block font-semibold">
                Persistent Arcade Score
              </span>
              <span className="text-xl font-bold text-cyan-300 tabular-nums">
                {Number(arcade?.playerScore ?? 0).toLocaleString()} PTS
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* CINEMATIC VIDEO BANNER & ARTWORK PREVIEW */}
      <div className="relative w-full h-48 md:h-56 rounded-2xl overflow-hidden border border-cyan-500/40 shadow-2xl bg-slate-950 flex items-center justify-center">
        <video
          autoPlay
          loop
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover opacity-60 pointer-events-none"
        >
          <source src="/assets/axiom-emblem-flagship.mp4" type="video/mp4" />
        </video>
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/70 to-transparent flex flex-col justify-center p-6 md:p-8 space-y-2 z-10">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">
              Automated M2M HTTP-402 &amp; Read-Only Mainnet RPC Verification
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
            Autonomous Machine-to-Machine Toll-Booth &amp; Receipt Radar
          </h2>
          <p className="text-xs text-slate-300 max-w-xl">
            Unauthenticated bots hit HTTP 402 with your static Trust Wallet receiving address, broadcast on-chain, and pass X-Payment-Tx for automated single-use receipt clearance.
          </p>
        </div>
      </div>

      {/* TELEMETRY METRICS */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div className="bg-slate-900/80 p-4 rounded-lg border border-sky-500/30 space-y-1">
          <span className="text-slate-400 block uppercase text-[10px]">Arcade SVU Balance</span>
          <span className="text-lg font-bold text-sky-300 tabular-nums">
            {Number(arcade?.playerSvuBalance ?? 0).toLocaleString()} SVU
          </span>
          <p className="text-[10px] text-slate-400">
            Wave {arcade?.highestWave ?? 1} &bull; {arcade?.totalBotsChomped ?? 0} bots chomped
          </p>
        </div>

        <div className="bg-slate-900/80 p-4 rounded-lg border border-cyan-500/30 space-y-1">
          <span className="text-slate-400 block uppercase text-[10px]">Multi-Hop Checkpoints Cleared</span>
          <span className="text-lg font-bold text-cyan-300 tabular-nums">
            {routerStats.totalHopsCleared.toLocaleString()} HOPS
          </span>
          <p className="text-[10px] text-slate-400">
            {routerStats.completedHandoffs} handoffs &bull; +{routerStats.totalSvuExtracted} SVU
          </p>
        </div>

        <div className="bg-slate-900/80 p-4 rounded-lg border border-blue-500/30 space-y-1">
          <span className="text-slate-400 block uppercase text-[10px]">Vector Telemetry (ST)</span>
          <span className="text-lg font-bold text-blue-300 tabular-nums">
            {internalSt.toLocaleString()} ST
          </span>
          <p className="text-[10px] text-slate-400">Self-contained SQLite pool</p>
        </div>

        <div className="bg-slate-900/80 p-4 rounded-lg border border-cyan-500/40 space-y-1">
          <span className="text-slate-400 block uppercase text-[10px]">Containment Labyrinth</span>
          <span className="text-lg font-bold text-cyan-200 tabular-nums">
            {jailCells.length} Cells &bull; {totalHits.toLocaleString()} Hits
          </span>
          <p className="text-[10px] text-slate-400">{profiles.length} tracked crawler ASNs</p>
        </div>
      </div>

      {/* AUTOMATED M2M HTTP-402 PAYMENT GATE TELEMETRY (STATIC TREASURY + ALCHEMY READ-ONLY PIPE) */}
      <div className="bg-slate-900/95 border border-cyan-500/40 rounded-xl p-4 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <div className="text-xs font-bold text-cyan-300 uppercase flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-cyan-400" />
              <span>AUTOMATED M2M-HTTP-402 GATEWAY ({m2mGateStatus.chain.toUpperCase()} &bull; STATIC TREASURY)</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Read-only on-chain receipt verification via ETHEREUM_RPC_URL / SOLANA_RPC_URL — zero private keys, zero wallet signatures, zero manual approvals.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded text-[10px] font-bold border ${
                m2mGateStatus.alchemyConfigured
                  ? 'bg-emerald-950/70 border-emerald-400/60 text-emerald-200'
                  : 'bg-amber-950/70 border-amber-400/60 text-amber-200'
              }`}
            >
              {m2mGateStatus.alchemyConfigured ? 'READ-ONLY RPC VERIFIER ACTIVE' : 'RPC FALLBACK ACTIVE'}
            </span>
            <button
              type="button"
              onClick={() => void loadLiveHashes()}
              className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400 text-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Gate</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-slate-950/90 border border-cyan-500/40 rounded-lg p-3.5 space-y-1">
            <span className="text-[10px] uppercase text-slate-400 block font-bold">
              Static Receiving Address (Trust Wallet)
            </span>
            <a
              href={`${m2mGateStatus.explorerBaseUrl}/address/${m2mGateStatus.recipient}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-mono text-cyan-300 hover:text-cyan-200 break-all flex items-center gap-1"
            >
              <span>{m2mGateStatus.recipientDisplay}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
            <span className="text-[10px] text-slate-500 block">
              Chain: <strong className="text-slate-300 uppercase">{m2mGateStatus.chain}</strong> &bull;{' '}
              {m2mGateStatus.treasuryEnvConfigured ? 'Loaded from TRUST_WALLET_* secret' : 'Using default public Trust Wallet'}
            </span>
          </div>

          <div className="bg-slate-950/90 border border-sky-500/40 rounded-lg p-3.5 space-y-1">
            <span className="text-[10px] uppercase text-slate-400 block font-bold">
              Required Automated M2M Toll
            </span>
            <span className="text-lg font-black text-sky-300 tabular-nums block">
              {m2mGateStatus.amountRequiredEth} ETH
            </span>
            <span className="text-[10px] text-slate-400 block font-mono">
              {m2mGateStatus.amountRequired} wei &bull; Header: {m2mGateStatus.headerName}
            </span>
          </div>

          <div className="bg-slate-950/90 border border-emerald-500/40 rounded-lg p-3.5 space-y-1">
            <span className="text-[10px] uppercase text-slate-400 block font-bold">
              Verified &amp; Anti-Replay Redeemed Txs
            </span>
            <span className="text-lg font-black text-emerald-300 tabular-nums block">
              {m2mGateStatus.redeemedCount.toLocaleString()} REDEEMED
            </span>
            <span className="text-[10px] text-slate-400 block">
              Lifetime Confirmed: {liveCryptoTotals.totalEthFormatted} ({liveCryptoTotals.totalConfirmedTxs} txs)
            </span>
          </div>
        </div>

        <div className="bg-black/70 border border-slate-800 rounded-lg p-3 space-y-1">
          <div className="text-[10px] uppercase font-bold text-slate-400">
            Machine Client HTTP 402 Wire Protocol (Automated Retry Header)
          </div>
          <code className="text-[11px] text-emerald-300 block break-all">
            curl -H &quot;X-Payment-Tx: 0x&lt;confirmed_onchain_tx_hash&gt;&quot; {typeof window !== 'undefined' ? window.location.origin : ''}/api/m2m/protected-feed
          </code>
        </div>

        <div className="divide-y divide-slate-800/60 max-h-72 overflow-y-auto">
          {liveHashes.length === 0 ? (
            <div className="p-5 text-center text-slate-400 text-xs bg-slate-950/50 rounded-lg border border-slate-800/80">
              Awaiting incoming automated machine X-Payment-Tx settlements to {m2mGateStatus.recipientDisplay}.
            </div>
          ) : (
            liveHashes.map((item, idx) => (
              <div
                key={`${item.hashOrSig}-${idx}`}
                className="p-3 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 bg-slate-950/60 hover:bg-slate-950 transition-colors rounded-lg my-1"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                      item.chain === 'ethereum'
                        ? 'bg-cyan-950 border border-cyan-500 text-cyan-300'
                        : 'bg-blue-950 border border-blue-500 text-blue-300'
                    }`}
                  >
                    {item.chain}
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono text-emerald-200 text-xs break-all">
                      {item.hashOrSig}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>Gate: {item.sessionId}</span>
                      <span>&bull;</span>
                      <span>Sender: {item.caller.slice(0, 12)}...</span>
                      <span>&bull;</span>
                      <span>{new Date(item.verifiedAt).toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[11px] text-emerald-300 font-bold tabular-nums">
                    {item.amountFormatted || '0.000015 ETH'}
                  </span>
                  <a
                    href={item.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400 text-emerald-200 text-[11px] font-bold flex items-center gap-1"
                  >
                    <span>Explorer</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {!hideStackedTools && (
        <>
          {/* PIPE-HEALTH, DEDUPE GATE & HARD-CAPPED NOVELTY SVU INTELLIGENCE ENGINE */}
          <BotIntelligenceEfficiencyPanel />

          {/* HEADLESS DETERMINISTIC MULTI-HOP ROUTE & DOMAIN HANDOFF MONITOR */}
      <div className="bg-slate-900/90 border border-cyan-500/40 rounded-xl p-4 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <div className="text-xs font-bold text-cyan-300 uppercase flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-cyan-400" />
              <span>HEADLESS M2M DETERMINISTIC MULTI-HOP CHECKPOINT ROUTER</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Automated machine state-commitment route traversal toward allowlisted destination domains.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/50 text-[10px] text-cyan-200 font-bold">
            {routerStats.totalSessions} ROUTES LOGGED
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-6">
            <label className="block text-[10px] text-slate-400 uppercase mb-1">Final Destination Domain</label>
            <select
              value={destDomain}
              onChange={(e) => setDestDomain(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="ybl250.online">ybl250.online</option>
              <option value="digitalrealmsciences.online">digitalrealmsciences.online</option>
              <option value="yourbestlife250.com">yourbestlife250.com</option>
              <option value="drsdairfna.online">drsdairfna.online</option>
              <option value="federalnationalassets.com">federalnationalassets.com</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[10px] text-slate-400 uppercase mb-1">Required Hops</label>
            <select
              value={requiredHops}
              onChange={(e) => setRequiredHops(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
            >
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
              <option value={5}>5</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <button
              type="button"
              onClick={() => void handleOpenHeadlessRoute()}
              disabled={routerBusy}
              className="w-full py-1.5 px-3 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400 text-cyan-200 font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              + Initialize Headless M2M Route
            </button>
          </div>
        </div>

        {routerNotice && (
          <div className="px-3 py-2 rounded-lg bg-sky-950/60 border border-sky-500/40 text-[11px] text-sky-200">
            {routerNotice}
          </div>
        )}

        {activeSession && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/50 text-cyan-300 font-bold text-[10px] uppercase">
                  M2M-ROUTE
                </span>
                <span className="font-bold text-white">{activeSession.sessionId}</span>
                <span className="text-slate-400 text-[11px]">
                  Treasury: <code className="text-sky-300">{m2mGateStatus.recipient.slice(0, 14)}...</code>
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span className={activeSession.isExpired ? 'text-slate-400' : 'text-cyan-300 font-bold'}>
                  TTL: {activeSession.completed ? 'COMPLETED' : `${activeSession.ttlRemainingSec}s`}
                </span>
                {!activeSession.completed && (
                  <button
                    type="button"
                    disabled={routerBusy}
                    onClick={() => void handleExtendTtl()}
                    className="px-2 py-0.5 rounded bg-blue-950 hover:bg-blue-900 border border-blue-400/50 text-blue-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    +120s Extend TTL
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 py-1">
              {Array.from({ length: activeSession.requiredHops }, (_, i) => i + 1).map((hopNum) => {
                const cleared = activeSession.currentHop >= hopNum;
                const isNext = activeSession.currentHop + 1 === hopNum && !activeSession.completed;
                return (
                  <React.Fragment key={hopNum}>
                    <div
                      className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 ${
                        cleared
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : isNext
                          ? 'bg-sky-950/90 border-sky-400 text-sky-200'
                          : 'bg-slate-900 border-slate-800 text-slate-500'
                      }`}
                    >
                      {cleared && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-300" />}
                      <span>
                        HOP {hopNum}/{activeSession.requiredHops}
                      </span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-600" />
                  </React.Fragment>
                );
              })}
              <div
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold ${
                  activeSession.completed
                    ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100'
                    : 'bg-slate-900 border-slate-800 text-slate-500'
                }`}
              >
                HANDOFF &rarr; {activeSession.destinationDomain}
              </div>
            </div>

            {!activeSession.completed ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">
                  Deterministic SHA-256 State Challenge Hop #{activeSession.currentHop + 1}
                </span>
                <button
                  type="button"
                  disabled={routerBusy}
                  onClick={() => void handleAdvanceDeterministicChallenge()}
                  className="py-1.5 px-3 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/60 text-sky-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  Execute Headless State-Proof Hop
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-cyan-950/30 border border-cyan-500/40 rounded-lg p-2.5">
                <div className="text-[11px] text-cyan-200 truncate max-w-xl">
                  Signed Receipt: <code className="text-cyan-300">{activeSession.handoffReceiptToken}</code>
                </div>
                <button
                  type="button"
                  disabled={routerBusy}
                  onClick={() => void handleExecuteDomainHandoff()}
                  className="px-3 py-1.5 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-[11px] cursor-pointer disabled:opacity-50"
                >
                  Verify &amp; Execute Domain Handoff &rarr;
                </button>
              </div>
            )}

            {handoffResult && (
              <pre className="max-h-36 overflow-auto text-[10px] text-cyan-200 bg-black/80 p-2.5 rounded border border-cyan-500/40">
                {JSON.stringify(handoffResult, null, 2)}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* COLLAPSIBLE ON-CHAIN CONTRACTS & BIGQUERY 1-6H PARTITIONED SQL */}
      {showContractSpecs && contractSpecs && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[10px]">
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="font-bold text-cyan-300 uppercase">
              Ethereum Solidity Checkpoint (M2mMultiHopTollRouter.sol)
            </div>
            <pre className="max-h-52 overflow-auto bg-black/80 p-2.5 rounded border border-slate-800 text-slate-300">
              {contractSpecs.solidity}
            </pre>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="font-bold text-sky-300 uppercase">
              Solana Anchor Program (programs/m2m_toll_router/src/lib.rs)
            </div>
            <pre className="max-h-52 overflow-auto bg-black/80 p-2.5 rounded border border-slate-800 text-slate-300">
              {contractSpecs.solanaRust}
            </pre>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="font-bold text-cyan-300 uppercase">
              Ethereum BigQuery SQL (1-6h Partition + LOWER() Hex)
            </div>
            <pre className="max-h-44 overflow-auto bg-black/80 p-2.5 rounded border border-slate-800 text-slate-300">
              {contractSpecs.ethSql}
            </pre>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="font-bold text-sky-300 uppercase">
              Solana BigQuery SQL (1-6h Partition + Case-Sensitive Base58)
            </div>
            <pre className="max-h-44 overflow-auto bg-black/80 p-2.5 rounded border border-slate-800 text-slate-300">
              {contractSpecs.solSql}
            </pre>
          </div>
        </div>
      )}
        </>
      )}

      {/* SCRAPER VECTOR THREADS */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="p-3 border-b border-slate-800 bg-slate-950/50 flex justify-between items-center text-xs text-slate-400">
          <span className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-400" />
            <span>Active Vector Perimeter Profiles ({profiles.length})</span>
          </span>
          <span className="text-cyan-400 font-bold">Internal SVU Telemetry Active</span>
        </div>
        <div className="divide-y divide-slate-800/60">
          {profiles.map((p) => (
            <div key={p.id} className="p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded bg-cyan-950 border border-cyan-800 text-cyan-400">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-bold text-white flex items-center gap-2">
                    {p.name}
                    <span className="text-[10px] font-normal px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {p.primaryAsn}
                    </span>
                  </p>
                  <p className="text-slate-400 mt-1 text-[11px]">
                    Target Domain: <span className="text-cyan-300">{p.recentTelemetry?.what?.domain || 'ybl250.online'}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-6 flex-wrap">
                <div className="text-right">
                  <span className="text-slate-400 block text-[10px]">Hits Logged</span>
                  <span className="text-cyan-400 font-bold">{p.totalHits.toLocaleString()}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 block text-[10px]">Mined SVU</span>
                  <span className="text-sky-300 font-bold">{p.totalSvuMined.toLocaleString()} SVU</span>
                </div>
                <div>
                  <span className="px-2.5 py-1 rounded text-[10px] font-bold bg-slate-800 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
                    <Shield className="w-3 h-3" /> {p.status}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SQLITE CONTAINMENT HOLDING CELLS */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="p-3 border-b border-slate-800 bg-slate-950/50 flex justify-between items-center text-xs text-slate-400">
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-400" />
            <span>SQLite Containment Holding Cells ({jailCells.length})</span>
          </span>
        </div>
        <div className="divide-y divide-slate-800/60">
          {jailCells.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">No active containment cells recorded yet.</div>
          ) : (
            jailCells.slice(0, 8).map((cell) => (
              <div key={cell.cellId} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
                <div>
                  <div className="font-bold text-white">{cell.cellId} &bull; {cell.ip}</div>
                  <div className="text-[11px] text-slate-400 truncate max-w-xl">{cell.userAgent}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sky-300 font-bold">{cell.bailRequiredSt} ST</span>
                  <span className="px-2 py-0.5 rounded bg-blue-950 text-blue-200 border border-blue-700 text-[10px] font-bold">
                    {cell.status}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
