import React, { useEffect, useState, useCallback } from 'react';
import { TelemetryHit } from '../types';
import { AxiomLogo } from './AxiomLogo';

export interface ScraperLifecycleMetric {
  sessionId: string;
  botIdentity: string;
  originASN: string;
  departedHomeCompute: string;
  arrivedIngressSize: string;
  dwellLabel: string;
  extractedSVU: number;
  egressPayloadSize: string;
  netAttackerBurnUSD: string;
  whyMission: string;
  whatTarget: string;
  whereOrigin: string;
  remainingCashUSD: string;
}

interface LiveExtractionEfficiency {
  totalBotsDetected: number;
  totalTollsTriggered: number;
  tollEnforcementEfficiencyPct: number;
  botDetectionRatePct: number;
  avgSvuPerIngressBot: number;
  totalComputeDrainedUsd: number;
  hitLogSvuTotal: number;
}

interface BotExtractionMeterProps {
  selectedHit?: TelemetryHit | null;
  hits?: TelemetryHit[];
  onSelectHit?: (hit: TelemetryHit) => void;
}

export const BotExtractionMeter: React.FC<BotExtractionMeterProps> = ({
  selectedHit,
  hits = [],
  onSelectHit,
}) => {
  const [eff, setEff] = useState<LiveExtractionEfficiency | null>(null);

  const fetchEfficiency = useCallback(async () => {
    try {
      const res = await fetch('/api/telemetry/efficiency?limit=20', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setEff({
        totalBotsDetected: Number(data?.extractionTotals?.totalBotsDetected ?? 0),
        totalTollsTriggered: Number(data?.extractionTotals?.totalTollsTriggered ?? 0),
        tollEnforcementEfficiencyPct: Number(data?.efficiencyKpis?.tollEnforcementEfficiencyPct ?? 0),
        botDetectionRatePct: Number(data?.efficiencyKpis?.botDetectionRatePct ?? 0),
        avgSvuPerIngressBot: Number(data?.efficiencyKpis?.avgSvuPerIngressBot ?? 0),
        totalComputeDrainedUsd: Number(data?.extractionTotals?.totalComputeDrainedUsd ?? 0),
        hitLogSvuTotal: Number(data?.extractionTotals?.hitLogSvuTotal ?? 0),
      });
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    void fetchEfficiency();
    let es: EventSource | null = null;
    try {
      es = new EventSource('/stream');
      es.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === 'CHAIN_TICK' && msg?.efficiencyKpis && msg?.extractionTotals) {
            setEff({
              totalBotsDetected: Number(msg.extractionTotals.totalBotsDetected ?? 0),
              totalTollsTriggered: Number(msg.extractionTotals.totalTollsTriggered ?? 0),
              tollEnforcementEfficiencyPct: Number(msg.efficiencyKpis.tollEnforcementEfficiencyPct ?? 0),
              botDetectionRatePct: Number(msg.efficiencyKpis.botDetectionRatePct ?? 0),
              avgSvuPerIngressBot: Number(msg.efficiencyKpis.avgSvuPerIngressBot ?? 0),
              totalComputeDrainedUsd: Number(msg.extractionTotals.totalComputeDrainedUsd ?? 0),
              hitLogSvuTotal: Number(msg.extractionTotals.hitLogSvuTotal ?? 0),
            });
          } else if (msg?.type === 'HIT' || msg?.type === 'M2M_INTERACTION' || msg?.type === 'FOUR_BUCKET_EVENT') {
            void fetchEfficiency();
          }
        } catch {}
      };
    } catch {}
    return () => {
      if (es) es.close();
    };
  }, [fetchEfficiency]);

  const isBotHit = (h: TelemetryHit): boolean =>
    Boolean(h.isTarget || (h as any).is_bot === 1 || h.tollTriggered || (h.category && h.category !== 'Human/Browser'));

  const botHits = hits.filter(isBotHit);
  const activeBotHit = selectedHit && isBotHit(selectedHit) ? selectedHit : (botHits[0] ?? null);

  const burnNum = activeBotHit
    ? Number(activeBotHit.attackerComputeBurnedUsd ?? 0)
    : 0;
  const minedNum = activeBotHit
    ? Number(activeBotHit.minedSvu ?? (activeBotHit as any).svu_earned ?? activeBotHit.requiredSvu ?? 0)
    : 0;

  const activeSession: ScraperLifecycleMetric | null = activeBotHit
    ? {
        sessionId:
          activeBotHit.vectorTokenId ||
          (activeBotHit as any).vector_fingerprint ||
          activeBotHit.targetId ||
          `HIT-${activeBotHit.id}`,
        botIdentity:
          (activeBotHit as any).worker_type ||
          activeBotHit.threatCategory ||
          activeBotHit.category ||
          activeBotHit.org ||
          'Automated Scraper Node',
        originASN: `${activeBotHit.asn || activeBotHit.org || 'AS0'} (${activeBotHit.ip})`,
        departedHomeCompute: (activeBotHit.asn || activeBotHit.org || '').toLowerCase().includes('bytedance')
          ? 'AS138699 Datacenter Cluster'
          : `${activeBotHit.clientType || 'Automated Ingress Node'}`,
        arrivedIngressSize: `${activeBotHit.method || 'GET'} ${activeBotHit.path || '/'}`,
        dwellLabel: (activeBotHit as any).hold_duration_ms
          ? `${Number(((activeBotHit as any).hold_duration_ms / 1000).toFixed(1))}s Tarpit Hold`
          : activeBotHit.disposition || (activeBotHit.tollTriggered ? '402 Vector Gate Enforced' : 'Logged'),
        extractedSVU: minedNum,
        egressPayloadSize: activeBotHit.tollTriggered
          ? 'HTTP 402 Challenge / 0 Raw Media'
          : '0 Raw Media Delivered',
        netAttackerBurnUSD: burnNum > 0 ? `$${burnNum.toFixed(3)} Compute Drain` : 'Tarpit Contained',
        whyMission: (activeBotHit as any).why_intent || activeBotHit.threatCategory || 'Automated Ingress Extraction',
        whatTarget: `${activeBotHit.domain || 'ybl250.online'}${activeBotHit.path || '/'}`,
        whereOrigin: `${activeBotHit.org || activeBotHit.asn || 'Logged ASN'} (${activeBotHit.ip})`,
        remainingCashUSD: 'CONTAINED',
      }
    : null;

  return (
    <div className="p-5 bg-[#040812] border border-blue-500/40 rounded-xl font-mono text-xs text-slate-200 mb-2 shadow-[0_0_25px_rgba(37,99,235,0.18)]">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-3">
          <AxiomLogo variant="cyber" size="sm" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-blue-400 tracking-wide">
                REAL-DATA BOT VALUE EXTRACTION &amp; HUNTING EFFICIENCY
              </h3>
              <span className="text-[10px] text-slate-400">
                SESSION: <strong className="text-slate-200">{activeSession ? activeSession.sessionId : 'AWAITING_INGRESS'}</strong>
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              Live SQLite &amp; Vector Vault Extraction Metrics &bull; Zero Synthetic Baselines
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {botHits.length > 0 && onSelectHit && (
            <select
              value={activeBotHit ? activeBotHit.id : ''}
              onChange={(e) => {
                const val = e.target.value;
                const found = botHits.find((b) => String(b.id) === val);
                if (found) onSelectHit(found);
              }}
              className="bg-black border border-blue-500/40 text-slate-200 rounded px-2.5 py-1 text-[10px] focus:outline-none focus:border-blue-400"
            >
              {botHits.slice(0, 20).map((b) => (
                <option key={b.id} value={String(b.id)}>
                  Live #{String(b.id).slice(-6)}: {b.threatCategory || b.category} ({b.domain || 'node'}) &bull; +{Number(b.minedSvu ?? (b as any).svu_earned ?? b.requiredSvu ?? 0).toFixed(1)} SVU
                </option>
              ))}
            </select>
          )}
          <span className="px-2.5 py-1 bg-cyan-950/80 text-cyan-300 border border-cyan-500/50 rounded text-[10px] font-bold">
            LIVE TELEMETRY ONLY
          </span>
        </div>
      </div>

      {/* Aggregate Real-Data Extraction Efficiency Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
        <div className="p-2.5 bg-slate-950/90 border border-cyan-500/30 rounded-lg">
          <div className="text-[9px] text-slate-400 uppercase">TOLL CAPTURE EFFICIENCY</div>
          <div className="text-base font-black text-cyan-300 tabular-nums">
            {eff ? `${eff.tollEnforcementEfficiencyPct.toFixed(1)}%` : '0.0%'}
          </div>
          <div className="text-[10px] text-slate-500 tabular-nums">
            {eff ? `${eff.totalTollsTriggered} / ${eff.totalBotsDetected} bots gated` : 'Syncing SQLite...'}
          </div>
        </div>
        <div className="p-2.5 bg-slate-950/90 border border-blue-500/30 rounded-lg">
          <div className="text-[9px] text-slate-400 uppercase">BOT DETECTION SHARE</div>
          <div className="text-base font-black text-blue-300 tabular-nums">
            {eff ? `${eff.botDetectionRatePct.toFixed(1)}%` : '0.0%'}
          </div>
          <div className="text-[10px] text-slate-500 tabular-nums">
            {eff ? `${eff.totalBotsDetected} automated actors` : 'Syncing SQLite...'}
          </div>
        </div>
        <div className="p-2.5 bg-slate-950/90 border border-sky-500/30 rounded-lg">
          <div className="text-[9px] text-slate-400 uppercase">AVG VALUE / HUNTED BOT</div>
          <div className="text-base font-black text-sky-300 tabular-nums">
            {eff ? `${eff.avgSvuPerIngressBot.toFixed(1)} SVU` : '0.0 SVU'}
          </div>
          <div className="text-[10px] text-slate-500 tabular-nums">
            {eff ? `${eff.hitLogSvuTotal.toLocaleString()} SVU ingress total` : 'Syncing SQLite...'}
          </div>
        </div>
        <div className="p-2.5 bg-slate-950/90 border border-slate-500/35 rounded-lg">
          <div className="text-[9px] text-slate-400 uppercase">COMPUTE DRAINED (REAL)</div>
          <div className="text-base font-black text-slate-100 tabular-nums">
            ${eff ? eff.totalComputeDrainedUsd.toFixed(3) : '0.000'} USD
          </div>
          <div className="text-[10px] text-slate-500 tabular-nums">
            Committed SQLite + Vault
          </div>
        </div>
      </div>

      {activeSession ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
            <div className="p-3 bg-black/80 rounded border border-slate-800">
              <span className="text-slate-400 block text-[10px] uppercase">1. Origin Actor</span>
              <p className="font-bold text-white mt-1">{activeSession.botIdentity}</p>
              <p className="text-[11px] text-slate-400">{activeSession.originASN}</p>
              <span className="mt-2 block text-[10px] text-slate-300">
                {activeSession.departedHomeCompute}
              </span>
            </div>

            <div className="p-3 bg-black/80 rounded border border-slate-800">
              <span className="text-slate-400 block text-[10px] uppercase">2. Targeted Route</span>
              <p className="font-bold text-blue-400 mt-1 truncate" title={activeSession.arrivedIngressSize}>
                {activeSession.arrivedIngressSize}
              </p>
              <p className="text-[11px] text-slate-400 truncate">{activeSession.whatTarget}</p>
              <span className="mt-2 block text-[10px] text-slate-400 truncate" title={activeSession.whyMission}>
                WHY: {activeSession.whyMission}
              </span>
            </div>

            <div className="p-3 bg-[#071326] rounded border border-blue-500/50">
              <span className="text-blue-400 block text-[10px] uppercase">3. Value Extracted</span>
              <p className="font-bold text-slate-200 mt-1 truncate">{activeSession.dwellLabel}</p>
              <p className="text-sm font-extrabold text-blue-300 mt-0.5 tabular-nums">
                +{activeSession.extractedSVU.toFixed(1)} SVU Mined
              </p>
              <span className="mt-1 block text-[10px] text-slate-300">
                128-D Vector Token Minted
              </span>
            </div>

            <div className="p-3 bg-[#090e18] rounded border border-slate-600/60">
              <span className="text-slate-300 block text-[10px] uppercase">4. Egress Containment</span>
              <p className="font-bold text-white mt-1">{activeSession.egressPayloadSize}</p>
              <p className="text-[11px] text-slate-400">Raw Media Delivered: 0 Bytes</p>
              <span className="mt-2 block text-[10px] text-blue-400 font-bold tabular-nums">
                {activeSession.netAttackerBurnUSD} &bull; {activeSession.remainingCashUSD}
              </span>
            </div>
          </div>

          <div className="p-2.5 bg-black/90 rounded border border-slate-800 flex flex-wrap justify-between items-center gap-2 text-[11px]">
            <span>
              <strong className="text-blue-400">STATUS:</strong> {activeSession.dwellLabel} &bull;{' '}
              {activeSession.netAttackerBurnUSD}.
            </span>
            <span className="text-slate-200 font-bold tabular-nums">
              0 Bytes Raw Media &bull; +{activeSession.extractedSVU.toFixed(1)} SVU Logged
            </span>
          </div>
        </>
      ) : (
        <div className="p-6 bg-black/60 rounded border border-dashed border-slate-800 text-center text-slate-400">
          No automated bot ingress hit selected yet. Execute an M2M Vector Gate probe or intercept a bot in the Live Arena to inspect real per-bot value extraction.
        </div>
      )}
    </div>
  );
};
