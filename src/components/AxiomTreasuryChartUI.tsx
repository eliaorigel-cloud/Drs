import React, { useState, useEffect } from 'react';
import { sanitizationPipeline, SanitizationTelemetryEvent } from '../services/axiomVectorSanitizationPipeline';

interface ChartDataPoint {
  time: string;
  cumulativeSt: number;
  eventDeltaSt: number;
  vaultTB: number;
}

export const AxiomTreasuryChartUI: React.FC = () => {
  const [cumulativeSt, setCumulativeSt] = useState<number>(0);
  const [chartHistory, setChartHistory] = useState<ChartDataPoint[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/audit/treasury', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const totalSt = Number(data?.internalTelemetryClaims?.totalSt ?? 0);
        setCumulativeSt(totalSt);
      })
      .catch(() => {});

    // Subscribe directly to live vector sanitization events
    const unsubscribe = sanitizationPipeline.subscribe((event: SanitizationTelemetryEvent) => {
      const deltaSt = Math.max(1, Math.round(event.siphonedUSD * 20));
      setCumulativeSt((prevSt) => {
        const updatedSt = prevSt + deltaSt;

        const newPoint: ChartDataPoint = {
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          cumulativeSt: updatedSt,
          eventDeltaSt: deltaSt,
          vaultTB: event.vaultUsedTB
        };

        setChartHistory((prevHistory) => [...prevHistory.slice(-19), newPoint]);
        return updatedSt;
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <div className="border border-cyan-500/40 rounded-xl bg-[#040b18] p-5 font-mono text-cyan-400 shadow-[0_0_25px_rgba(0,200,255,0.15)]">
      <div className="flex justify-between items-center mb-4 border-b border-cyan-500/30 pb-2">
        <h3 className="text-xs font-bold text-cyan-300 tracking-wider uppercase">
          LIVE VECTOR LEDGER // PIPELINE SYNCHRONIZED
        </h3>
        <div className="text-sm font-bold text-white tabular-nums">
          VECTOR TOKENS: <span className="text-sky-300">{cumulativeSt.toLocaleString()} ST</span>
        </div>
      </div>

      {/* Real-time Ledger Stream Feed */}
      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
        {chartHistory.length === 0 ? (
          <div className="text-center py-6 text-slate-400 text-xs">
            Waiting for live bot sanitization events from pipeline...
          </div>
        ) : (
          chartHistory.slice().reverse().map((point, index) => (
            <div key={index} className="flex justify-between items-center text-[11px] bg-[#02050b] border border-cyan-500/20 p-2 rounded-lg">
              <span className="text-slate-400">{point.time}</span>
              <span className="text-cyan-300 font-bold tabular-nums">+{point.eventDeltaSt.toLocaleString()} ST</span>
              <span className="text-sky-300 font-mono tabular-nums">{point.cumulativeSt.toLocaleString()} ST TOTAL</span>
              <span className="text-blue-300 text-[10px] tabular-nums">{point.vaultTB.toFixed(6)} TB VAULT</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
