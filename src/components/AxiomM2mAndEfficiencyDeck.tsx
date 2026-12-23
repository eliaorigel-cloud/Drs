import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  ArrowRightLeft,
  CheckCircle2,
  Cpu,
  Database,
  Play,
  RefreshCw,
  Shield,
  Target,
  Terminal,
  Zap
} from 'lucide-react';
import { BotIntelligenceEfficiencyPanel } from './BotIntelligenceEfficiencyPanel';

interface M2mInteractionRow {
  interactionId: string;
  timestamp: string;
  protocol: string;
  method: string;
  endpoint: string;
  domain: string;
  httpStatus: number;
  actorLabel: string;
  originAsn: string;
  rail: string;
  demandedUsd: number;
  extractedSvu: number;
  computeDrainedUsd: number;
  vectorTokenId?: string;
  referenceId?: string;
  verified: boolean;
  disposition: string;
  latencyMs: number;
}

interface DomainEfficiencyRow {
  domain: string;
  hits: number;
  bots: number;
  tolls: number;
  svuExtracted: number;
  computeDrainedUsd: number;
  captureEfficiencyPct: number;
  svuPerHit: number;
}

interface AsnEfficiencyRow {
  id: string;
  name: string;
  corporateOwner: string;
  primaryAsn: string;
  tokenId: string;
  status: string;
  totalHits: number;
  totalSvuMined: number;
  svuPerHit: number;
  payloadMb: number;
  targetDomain: string;
  lastSeen: string;
}

interface VectorLedgerRow {
  vectorTokenId: string;
  timestamp: string;
  botId: string;
  botName: string;
  corporateOwner: string;
  targetDomain: string;
  targetPath: string;
  threatCategory: string;
  dimensions: number;
  ja4FingerprintComplexity: number;
  asnRiskScore: number;
  minedSvu: number;
  attackerComputeBurnedUsd: number;
  frozenAssetClass: string;
  structuralHash: string;
  status: string;
}

interface EfficiencyPayload {
  generatedAt: string;
  dataBasis: string;
  extractionTotals: {
    totalHits: number;
    totalBotsDetected: number;
    totalTollsTriggered: number;
    totalCanaryHits: number;
    totalVectorsMinted: number;
    totalSvuExtracted: number;
    hitLogSvuTotal: number;
    totalComputeDrainedUsd: number;
    totalPayloadBytesMetered: number;
    totalBotsChomped: number;
    playerStMined: number;
  };
  efficiencyKpis: {
    botDetectionRatePct: number;
    tollEnforcementEfficiencyPct: number;
    vectorizationYieldPct: number;
    canaryCaptureRatePct: number;
    avgSvuPerIngressBot: number;
    avgSvuPerProfileHit: number;
    avgComputeDrainUsdPerBot: number;
    m2mConversionEfficiencyPct: number;
  };
  m2mSummary: {
    totalInteractions: number;
    challengesIssued: number;
    verifiedClearances: number;
    tarpitExtractions: number;
    preflightsExecuted: number;
    totalSvuFromM2m: number;
    totalComputeDrainedFromM2mUsd: number;
    conversionEfficiencyPct: number;
    protocolBreakdown: Record<string, number>;
  };
  domainEfficiency: DomainEfficiencyRow[];
  asnEfficiency: AsnEfficiencyRow[];
  vectorLedger: VectorLedgerRow[];
  recentM2mInteractions: M2mInteractionRow[];
}

type LedgerTab = 'DOMAIN_EFFICIENCY' | 'ASN_EFFICIENCY' | 'VECTOR_VAULT' | 'M2M_LOG';

export const AxiomM2mAndEfficiencyDeck: React.FC<{
  hideLedgerViewer?: boolean;
  onOpenTool?: (tool: 'cloudflare-kit' | 'ledger-viewer') => void;
}> = ({ hideLedgerViewer = false, onOpenTool }) => {
  const [data, setData] = useState<EfficiencyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeLedgerTab, setActiveLedgerTab] = useState<LedgerTab>('DOMAIN_EFFICIENCY');

  // Interactive M2M protocol execution state
  const [m2mMode, setM2mMode] = useState<
    'x402_vector_probe' | 'l402_macaroon_challenge' | 'chain_telemetry_poll' | 'verify_m2m_token'
  >('x402_vector_probe');
  const [targetDomain, setTargetDomain] = useState('ybl250.online');
  const [resourcePath, setResourcePath] = useState('/stems/master/ybl-session-01.wav');
  const [agentId, setAgentId] = useState('AUTONOMOUS_M2M_BOT');
  const [tokenInput, setTokenInput] = useState('');
  const [runningM2m, setRunningM2m] = useState(false);
  const [lastM2mResponse, setLastM2mResponse] = useState<any>(null);

  const loadEfficiency = useCallback(async () => {
    try {
      const res = await fetch('/api/telemetry/efficiency?limit=50', { cache: 'no-store' });
      if (res.ok) {
        const json: EfficiencyPayload = await res.json();
        setData(json);
      }
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEfficiency();
    const onRefresh = () => void loadEfficiency();
    window.addEventListener('axiom-arcade-updated', onRefresh);
    window.addEventListener('axiom-liquidity-swept', onRefresh);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/stream');
      es.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === 'M2M_INTERACTION' && msg?.interaction) {
            setData((prev) => {
              if (!prev) return prev;
              const deduped = [
                msg.interaction,
                ...prev.recentM2mInteractions.filter(
                  (r) => r.interactionId !== msg.interaction.interactionId
                )
              ].slice(0, 50);
              return {
                ...prev,
                recentM2mInteractions: deduped
              };
            });
            void loadEfficiency();
          } else if (msg?.type === 'CHAIN_TICK' && msg?.efficiencyKpis && msg?.extractionTotals) {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    generatedAt: msg.checkedAt || prev.generatedAt,
                    efficiencyKpis: msg.efficiencyKpis,
                    extractionTotals: msg.extractionTotals,
                    m2mSummary: msg.m2mSummary || prev.m2mSummary
                  }
                : prev
            );
          } else if (msg?.type === 'HIT' || msg?.type === 'FOUR_BUCKET_EVENT') {
            void loadEfficiency();
          }
        } catch {}
      };
    } catch {}

    return () => {
      if (es) es.close();
      window.removeEventListener('axiom-arcade-updated', onRefresh);
      window.removeEventListener('axiom-liquidity-swept', onRefresh);
    };
  }, [loadEfficiency]);

  const executeM2mInteraction = async () => {
    setRunningM2m(true);
    try {
      const res = await fetch('/api/m2m/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: m2mMode,
          domain: targetDomain,
          resourcePath,
          agentId,
          token: tokenInput.trim()
        })
      });
      const json = await res.json();
      setLastM2mResponse(json);
      if (json?.efficiency) {
        setData(json.efficiency);
      } else {
        void loadEfficiency();
      }
      window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
    } catch (err: any) {
      setLastM2mResponse({ ok: false, error: err?.message || 'Request failed' });
    } finally {
      setRunningM2m(false);
    }
  };

  if (loading && !data) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-6 font-mono text-xs text-slate-400">
        Loading real-data M2M interactions and bot hunting efficiency ledger...
      </section>
    );
  }

  if (!data) return null;

  const { extractionTotals: ext, efficiencyKpis: kpi, m2mSummary: m2m } = data;

  return (
    <div className="w-full space-y-6">
      <BotIntelligenceEfficiencyPanel
        hideSecondaryTools={hideLedgerViewer}
        onOpenTool={onOpenTool}
      />
      <section
        aria-label="M2M Interactions and Bot Hunting Efficiency Ledger"
        className="w-full rounded-xl border border-cyan-500/40 bg-slate-950/95 p-5 md:p-6 space-y-6 font-mono text-slate-200"
      >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <ArrowRightLeft className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">
              M2M PROTOCOL INTERACTIONS &amp; BOT VALUE EXTRACTION LEDGERS
            </h2>
            <span className="px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-500/40 text-[10px] text-cyan-300 font-bold">
              REAL DATA VECTORS &amp; EFFICIENCY ONLY
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Live HTTP 402 / x402 / L402 machine-to-machine bot trapping, read-only Ethereum &amp; Solana BigQuery M2M telemetry bursts, and append-only 128-D vector efficiency ledgers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hideLedgerViewer && onOpenTool && (
            <button
              type="button"
              onClick={() => onOpenTool('ledger-viewer')}
              className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Open Ledger Viewer</span>
            </button>
          )}
          <button
            onClick={() => void loadEfficiency()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync Metrics</span>
          </button>
        </div>
      </div>

      {/* Real-Data Value Extraction & Hunting Efficiency KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="rounded-lg border border-cyan-500/40 bg-slate-900/80 p-3.5">
          <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
            <Target className="w-3.5 h-3.5 text-cyan-400" />
            <span>Toll Gate Efficiency</span>
          </div>
          <div className="text-xl font-black text-cyan-300 tabular-nums mt-1">
            {kpi.tollEnforcementEfficiencyPct.toFixed(1)}%
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
            {ext.totalTollsTriggered} / {ext.totalBotsDetected} bots gated
          </div>
        </div>

        <div className="rounded-lg border border-blue-500/40 bg-slate-900/80 p-3.5">
          <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
            <Shield className="w-3.5 h-3.5 text-blue-400" />
            <span>Bot Detection Share</span>
          </div>
          <div className="text-xl font-black text-blue-300 tabular-nums mt-1">
            {kpi.botDetectionRatePct.toFixed(1)}%
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
            {ext.totalBotsDetected} of {ext.totalHits} SQLite hits
          </div>
        </div>

        <div className="rounded-lg border border-sky-500/40 bg-slate-900/80 p-3.5">
          <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-sky-400" />
            <span>Avg SVU / Bot</span>
          </div>
          <div className="text-xl font-black text-sky-300 tabular-nums mt-1">
            {kpi.avgSvuPerIngressBot.toFixed(1)} SVU
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
            {ext.hitLogSvuTotal.toLocaleString()} SVU ingress yield
          </div>
        </div>

        <div className="rounded-lg border border-cyan-500/40 bg-slate-900/80 p-3.5">
          <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            <span>Compute Extracted</span>
          </div>
          <div className="text-xl font-black text-cyan-300 tabular-nums mt-1">
            ${ext.totalComputeDrainedUsd.toFixed(3)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
            ${kpi.avgComputeDrainUsdPerBot.toFixed(4)} / bot drained
          </div>
        </div>

        <div className="rounded-lg border border-blue-500/40 bg-slate-900/80 p-3.5">
          <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
            <Cpu className="w-3.5 h-3.5 text-blue-400" />
            <span>128-D Vectors Minted</span>
          </div>
          <div className="text-xl font-black text-blue-300 tabular-nums mt-1">
            {ext.totalVectorsMinted.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
            {ext.totalSvuExtracted.toLocaleString()} SVU total across ASNs
          </div>
        </div>

        <div className="rounded-lg border border-slate-500/40 bg-slate-900/80 p-3.5">
          <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
            <ArrowRightLeft className="w-3.5 h-3.5 text-slate-300" />
            <span>M2M Interactions</span>
          </div>
          <div className="text-xl font-black text-slate-200 tabular-nums mt-1">
            {m2m.totalInteractions.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
            {m2m.challengesIssued} 402 · {m2m.verifiedClearances} cleared ({m2m.conversionEfficiencyPct.toFixed(1)}%)
          </div>
        </div>
      </div>

      {/* Live Interactive M2M Protocol Runner */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
              <Terminal className="w-4 h-4" />
              LIVE M2M PROTOCOL INTERACTION EXECUTOR (X402 / L402 / ETH &amp; SOL TELEMETRY FEED)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Executes live backend M2M handshakes, writes to <code className="text-slate-300">data/m2m_interactions.jsonl</code> &amp; <code className="text-slate-300">security_vector_vault.jsonl</code>, and broadcasts on SSE.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
              Feed Polls: <strong className="text-sky-300">{m2m.preflightsExecuted}</strong>
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
              Tarpit Extractions: <strong className="text-blue-300">{m2m.tarpitExtractions}</strong>
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
              M2M SVU: <strong className="text-cyan-300">{m2m.totalSvuFromM2m.toLocaleString()}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[10px] text-slate-400 uppercase mb-1">M2M Protocol Mode</label>
            <select
              value={m2mMode}
              onChange={(e) => setM2mMode(e.target.value as any)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
            >
              <option value="x402_vector_probe">x402 M2M Vector Gate (402 + 128-D)</option>
              <option value="l402_macaroon_challenge">L402 HMAC Macaroon Challenge</option>
              <option value="chain_telemetry_poll">Poll ETH/SOL BigQuery M2M Telemetry Feed</option>
              <option value="verify_m2m_token">Verify X-M2M-Gate-Token / L402</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[10px] text-slate-400 uppercase mb-1">Domain</label>
            <input
              type="text"
              value={targetDomain}
              onChange={(e) => setTargetDomain(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[10px] text-slate-400 uppercase mb-1">
              {m2mMode === 'verify_m2m_token' ? 'M2M Token / L402 Proof' : 'Target Vector Path'}
            </label>
            {m2mMode === 'verify_m2m_token' ? (
              <input
                type="text"
                placeholder="m2m_sol_... or L402 macaroon:preimage"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
            ) : (
              <input
                type="text"
                value={resourcePath}
                onChange={(e) => setResourcePath(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
            )}
          </div>

          <div className="md:col-span-2">
            <label className="block text-[10px] text-slate-400 uppercase mb-1">Agent / Actor ID</label>
            <input
              type="text"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="md:col-span-2">
            <button
              onClick={() => void executeM2mInteraction()}
              disabled={runningM2m}
              className="w-full py-2 px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400 text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{runningM2m ? 'RUNNING...' : 'RUN M2M'}</span>
            </button>
          </div>
        </div>

        {lastM2mResponse && (
          <div className="rounded-lg border border-slate-800 bg-black/80 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                M2M Response: HTTP {lastM2mResponse.protocolStatus ?? (lastM2mResponse.ok ? 200 : 500)} ({lastM2mResponse.mode})
              </span>
              {lastM2mResponse.vectorCaptured && (
                <span className="text-cyan-300">
                  Minted {lastM2mResponse.vectorCaptured.vectorTokenId} ({lastM2mResponse.vectorCaptured.dimensions}-D &bull; +{lastM2mResponse.vectorCaptured.svuMined} SVU)
                </span>
              )}
              {lastM2mResponse.preflight?.recentBlockhash && (
                <span className="text-sky-300">
                  Blockhash: {lastM2mResponse.preflight.recentBlockhash.slice(0, 18)}... ({lastM2mResponse.preflight.destinationBalanceSol} SOL)
                </span>
              )}
            </div>
            <pre className="max-h-40 overflow-auto text-[10px] text-slate-300 bg-slate-950 p-2.5 rounded border border-slate-800/80">
              {JSON.stringify(
                {
                  interaction: lastM2mResponse.interaction,
                  ...(lastM2mResponse.vectorCaptured ? { vectorCaptured: lastM2mResponse.vectorCaptured } : {}),
                  ...(lastM2mResponse.preflight ? { preflight: lastM2mResponse.preflight } : {}),
                  ...(lastM2mResponse.wwwAuthenticateHeader ? { wwwAuthenticateHeader: lastM2mResponse.wwwAuthenticateHeader } : {}),
                  ...(lastM2mResponse.body?.settlement ? { settlement: lastM2mResponse.body.settlement } : {}),
                  ...(lastM2mResponse.reason ? { verified: lastM2mResponse.verified, reason: lastM2mResponse.reason } : {})
                },
                null,
                2
              )}
            </pre>
          </div>
        )}
      </div>

      {/* Strict Data Vectors & Bot Hunting Efficiency Ledger Tabs */}
      {!hideLedgerViewer && (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase">
            <Database className="w-4 h-4 text-cyan-400" />
            <span>DATA VECTORS &amp; BOT HUNTING EFFICIENCY LEDGERS (REAL DATA ONLY)</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'DOMAIN_EFFICIENCY', label: `Domain Efficiency (${data.domainEfficiency.length})` },
              { id: 'ASN_EFFICIENCY', label: `ASN Vectors (${data.asnEfficiency.length})` },
              { id: 'VECTOR_VAULT', label: `128-D Vector Vault (${data.vectorLedger.length})` },
              { id: 'M2M_LOG', label: `M2M Interactions (${data.recentM2mInteractions.length})` }
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveLedgerTab(t.id as LedgerTab)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer transition-colors ${
                  activeLedgerTab === t.id
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab 1: Domain Efficiency */}
        {activeLedgerTab === 'DOMAIN_EFFICIENCY' && (
          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900/90 border-b border-slate-800 text-[10px] text-slate-400 uppercase">
                  <th className="py-2.5 px-3">Protected Domain</th>
                  <th className="py-2.5 px-3 text-right">Hits</th>
                  <th className="py-2.5 px-3 text-right">Bots Detected</th>
                  <th className="py-2.5 px-3 text-right">402 Tolls</th>
                  <th className="py-2.5 px-3 text-right">Capture Efficiency</th>
                  <th className="py-2.5 px-3 text-right">SVU / Hit</th>
                  <th className="py-2.5 px-3 text-right">SVU Extracted</th>
                  <th className="py-2.5 px-3 text-right">Compute Drained</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.domainEfficiency.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-500">
                      No ingress domain records persisted in SQLite yet.
                    </td>
                  </tr>
                ) : (
                  data.domainEfficiency.map((row) => (
                    <tr key={row.domain} className="hover:bg-slate-900/60">
                      <td className="py-2.5 px-3 font-bold text-cyan-300">{row.domain}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{row.hits.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-blue-300">{row.bots.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{row.tolls.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-sky-300">
                        {row.captureEfficiencyPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                        {row.svuPerHit.toFixed(1)} SVU
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-cyan-300">
                        {row.svuExtracted.toLocaleString()} SVU
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-blue-300">
                        ${row.computeDrainedUsd.toFixed(4)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: ASN Vector Efficiency */}
        {activeLedgerTab === 'ASN_EFFICIENCY' && (
          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900/90 border-b border-slate-800 text-[10px] text-slate-400 uppercase">
                  <th className="py-2.5 px-3">ASN / Entity</th>
                  <th className="py-2.5 px-3">Vector Token ID</th>
                  <th className="py-2.5 px-3 text-right">Probes</th>
                  <th className="py-2.5 px-3 text-right">SVU / Probe</th>
                  <th className="py-2.5 px-3 text-right">Payload Metered</th>
                  <th className="py-2.5 px-3 text-right">Total SVU Mined</th>
                  <th className="py-2.5 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.asnEfficiency.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-900/60">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-white">{row.name}</div>
                      <div className="text-[10px] text-cyan-300">{row.primaryAsn} &bull; {row.corporateOwner}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-300">{row.tokenId}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{row.totalHits.toLocaleString()}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-sky-300 font-bold">
                      {row.svuPerHit.toFixed(2)} SVU
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                      {row.payloadMb.toFixed(2)} MB
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-cyan-300">
                      {row.totalSvuMined.toLocaleString()} SVU
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-sky-950 text-sky-300 border border-sky-500/40">
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: 128-D Vector Vault Ledger */}
        {activeLedgerTab === 'VECTOR_VAULT' && (
          <div className="overflow-x-auto border border-slate-800 rounded-lg max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-[10px] text-slate-400 uppercase">
                <tr>
                  <th className="py-2.5 px-3">Vector Token ID</th>
                  <th className="py-2.5 px-3">Target Domain &amp; Path</th>
                  <th className="py-2.5 px-3 text-right">Dims</th>
                  <th className="py-2.5 px-3 text-right">JA4 / ASN Risk</th>
                  <th className="py-2.5 px-3 text-right">SVU Extracted</th>
                  <th className="py-2.5 px-3 text-right">Compute USD</th>
                  <th className="py-2.5 px-3">SHA-256 Structural Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.vectorLedger.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No 128-D security vector vault records committed yet.
                    </td>
                  </tr>
                ) : (
                  data.vectorLedger.map((v) => (
                    <tr key={`${v.vectorTokenId}-${v.timestamp}`} className="hover:bg-slate-900/60">
                      <td className="py-2 px-3">
                        <div className="font-bold text-cyan-300">{v.vectorTokenId}</div>
                        <div className="text-[10px] text-slate-500">{new Date(v.timestamp).toLocaleTimeString()}</div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="text-white truncate max-w-xs">{v.targetDomain}{v.targetPath}</div>
                        <div className="text-[10px] text-slate-400">{v.threatCategory} &bull; {v.frozenAssetClass}</div>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-sky-300">{v.dimensions}-D</td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-300">
                        {v.ja4FingerprintComplexity} / {v.asnRiskScore}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-bold text-cyan-300">
                        +{Number(v.minedSvu || 0).toFixed(1)} SVU
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-blue-300">
                        ${Number(v.attackerComputeBurnedUsd || 0).toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-[10px] text-slate-400 font-mono">
                        {v.structuralHash?.slice(0, 18)}...
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 4: Real M2M Protocol Interactions Log */}
        {activeLedgerTab === 'M2M_LOG' && (
          <div className="overflow-x-auto border border-slate-800 rounded-lg max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-[10px] text-slate-400 uppercase">
                <tr>
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Protocol / Rail</th>
                  <th className="py-2.5 px-3">Endpoint &amp; Actor</th>
                  <th className="py-2.5 px-3 text-right">Status</th>
                  <th className="py-2.5 px-3 text-right">Extracted SVU</th>
                  <th className="py-2.5 px-3 text-right">Compute USD</th>
                  <th className="py-2.5 px-3">Disposition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.recentM2mInteractions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No M2M protocol interactions recorded yet. Use the M2M Executor above or send an automated HTTP request to <code className="text-cyan-300">/api/vector-gate</code>.
                    </td>
                  </tr>
                ) : (
                  data.recentM2mInteractions.map((m) => (
                    <tr key={m.interactionId} className="hover:bg-slate-900/60">
                      <td className="py-2 px-3 text-[10px] text-slate-400 whitespace-nowrap">
                        {new Date(m.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-bold text-cyan-300">{m.protocol}</div>
                        <div className="text-[10px] text-slate-400">{m.rail}</div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="text-white truncate max-w-xs">{m.domain}{m.endpoint}</div>
                        <div className="text-[10px] text-slate-400">{m.actorLabel} ({m.originAsn})</div>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            m.httpStatus === 200
                              ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40'
                              : 'bg-sky-950 text-sky-300 border border-sky-500/40'
                          }`}
                        >
                          {m.httpStatus}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-sky-300 font-bold">
                        +{Number(m.extractedSvu || 0).toFixed(1)} SVU
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-cyan-300">
                        ${Number(m.computeDrainedUsd || 0).toFixed(3)}
                      </td>
                      <td className="py-2 px-3 text-[10px] text-slate-300">
                        {m.disposition}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}
    </section>
    </div>
  );
};
