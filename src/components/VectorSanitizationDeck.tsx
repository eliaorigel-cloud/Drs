import React, { useState, useEffect, useCallback } from 'react';
import { Trash2, Cpu, RefreshCw, Database, CheckCircle2, Zap } from 'lucide-react';
import {
  processIncomingCapture,
  treasuryLedger,
  vaultStorage,
  sanitizationPipeline,
  IncomingBotPayload
} from '../services/axiomVectorSanitizationPipeline';
import { AxiomTreasuryChartUI } from './AxiomTreasuryChartUI';

interface JailCellEntry {
  cellId: string;
  ip: string;
  userAgent: string;
  hitCount: number;
  bailRequiredSt: number;
  status: string;
}

interface VerifiedCryptoTotals {
  totalConfirmedTxs: number;
  ethTxCount: number;
  solTxCount: number;
  totalEthFormatted: string;
  totalSolFormatted: string;
}

export const VectorSanitizationDeck: React.FC = () => {
  const [treasuryIndex] = useState<number>(() => treasuryLedger.getBalance());
  const [sanitizedLogs, setSanitizedLogs] = useState<
    Array<{ payload: IncomingBotPayload; result: any; stLogged: number; cellId: string }>
  >([]);
  const [cryptoTotals, setCryptoTotals] = useState<VerifiedCryptoTotals>({
    totalConfirmedTxs: 0,
    ethTxCount: 0,
    solTxCount: 0,
    totalEthFormatted: '0.000000 ETH',
    totalSolFormatted: '0.000000 SOL'
  });
  const [loading, setLoading] = useState<boolean>(false);

  const hydrateFromSqliteM2MLedger = useCallback(async () => {
    setLoading(true);
    try {
      const [jailRes, auditRes, hashesRes] = await Promise.all([
        fetch('/api/jail/status'),
        fetch('/api/v1/audit/treasury'),
        fetch('/api/m2m-router/live-hashes', { cache: 'no-store' })
      ]);
      const cells: JailCellEntry[] = jailRes.ok ? ((await jailRes.json()).cells || []) : [];
      const auditJson = auditRes.ok ? await auditRes.json() : null;
      const bots: any[] = Array.isArray(auditJson?.siphonedBots) ? auditJson.siphonedBots : [];
      if (hashesRes.ok) {
        const hashesJson = await hashesRes.json();
        if (hashesJson?.totals) {
          setCryptoTotals({
            totalConfirmedTxs: Number(hashesJson.totals.totalConfirmedTxs ?? 0),
            ethTxCount: Number(hashesJson.totals.ethTxCount ?? 0),
            solTxCount: Number(hashesJson.totals.solTxCount ?? 0),
            totalEthFormatted: String(hashesJson.totals.totalEthFormatted || '0.000000 ETH'),
            totalSolFormatted: String(hashesJson.totals.totalSolFormatted || '0.000000 SOL')
          });
        }
      }

      const sourceRows =
        cells.length > 0
          ? cells.slice(0, 8).map((c) => ({
              key: c.cellId,
              label: `${c.ip}`,
              ua: c.userAgent,
              st: c.bailRequiredSt || 250,
              cellId: c.cellId
            }))
          : bots.slice(0, 8).map((b) => ({
              key: b.botKey,
              label: `${b.corporateEntity} (${b.sourceIp})`,
              ua: b.asn || 'Automated Scraper',
              st: b.siphonedSecurityTokensST || 250,
              cellId: b.jailCellId || 'CONTAINMENT'
            }));

      const mapped = sourceRows.map((row, idx) => {
        const rawWireHeader = `GET /stems/master HTTP/1.1\r\nHost: ybl250.online\r\nUser-Agent: ${row.ua}\r\nX-DRS-Jail-Cell: ${row.cellId}`;
        const deterministicVector = Array.from({ length: 8 }, (_, d) =>
          Number((((row.key.charCodeAt(d % row.key.length) + idx * 17) % 200) / 100 - 1).toFixed(4))
        );
        const payload: IncomingBotPayload = {
          botId: row.label,
          siphonedCapitalUSD: 0,
          rawHttpBody: rawWireHeader,
          zeroDaySignature: `VEC-${row.cellId}`,
          vectorEmbedding: deterministicVector
        };
        const result = processIncomingCapture(payload);
        const stLogged = Math.max(0, Math.round(row.st));

        sanitizationPipeline.emitSanitizedEvent({
          timestamp: new Date().toLocaleTimeString(),
          botId: payload.botId,
          siphonedUSD: 0,
          siphonedST: stLogged,
          bytesPurgedMB: Number((rawWireHeader.length / 1024).toFixed(4)),
          vaultUsedTB: Number((vaultStorage.getVectors().length * 0.001).toFixed(3))
        });

        return {
          payload,
          result,
          stLogged,
          cellId: row.cellId
        };
      });

      setSanitizedLogs(mapped);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void hydrateFromSqliteM2MLedger();
  }, [hydrateFromSqliteM2MLedger]);

  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource('/stream');
      es.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'HIT' && msg.hit?.isTarget) {
            void hydrateFromSqliteM2MLedger();
          }
        } catch {}
      };
    } catch {}
    return () => {
      if (es) es.close();
    };
  }, [hydrateFromSqliteM2MLedger]);

  const totalStInStream = sanitizedLogs.reduce((s, i) => s + i.stLogged, 0);

  return (
    <div className="w-full h-full bg-slate-950 text-cyan-400 p-6 font-mono select-none flex flex-col gap-6 overflow-y-auto">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center border-b border-cyan-800/50 pb-4 gap-4">
        <div>
          <div className="text-xs text-cyan-400 font-bold tracking-widest uppercase flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            AXIOM VECTOR SANITIZATION &amp; SECURITY TELEMETRY INGESTION DECK
          </div>
          <div className="text-sm text-slate-400 mt-1">
            Live M2M Security Token (ST / SVU) telemetry sanitization strictly separated from verified on-chain ETH &amp; SOL transactions.
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-[10px] text-slate-400">SECURITY TOKEN STREAM</div>
            <div className="text-sm text-emerald-400 font-bold">
              {totalStInStream.toLocaleString()} ST &bull; {cryptoTotals.totalConfirmedTxs} ON-CHAIN TXS
            </div>
          </div>
          <button
            onClick={() => void hydrateFromSqliteM2MLedger()}
            disabled={loading}
            className="px-3 py-1.5 text-xs font-bold uppercase rounded border bg-cyan-950/60 border-cyan-500 text-cyan-300 hover:bg-cyan-900 cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync Security Stream</span>
          </button>
        </div>
      </div>

      {/* Pipeline Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 border border-emerald-800/60 bg-slate-900/80 rounded-xl">
          <div className="text-[10px] text-slate-400 uppercase mb-1 flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-emerald-400" />
            <span>Internal Security Telemetry (ST)</span>
          </div>
          <div className="text-2xl font-bold text-emerald-400">{totalStInStream.toLocaleString()} ST</div>
          <div className="text-[10px] text-slate-400 mt-2">
            Pipeline Reserve Index: {treasuryIndex.toLocaleString()} (Non-Crypto Security Counter)
          </div>
        </div>

        <div className="p-4 border border-cyan-700/60 bg-slate-900/80 rounded-xl">
          <div className="text-[10px] text-slate-400 uppercase mb-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
            <span>Verified On-Chain Mainnet Totals</span>
          </div>
          <div className="text-base font-bold text-cyan-200 tabular-nums">
            {cryptoTotals.totalEthFormatted} &bull; {cryptoTotals.totalSolFormatted}
          </div>
          <div className="text-[10px] text-cyan-300 mt-2">
            {cryptoTotals.totalConfirmedTxs} Confirmed Mainnet Txs ({cryptoTotals.ethTxCount} ETH / {cryptoTotals.solTxCount} SOL)
          </div>
        </div>

        <div className="p-4 border border-cyan-800/60 bg-slate-900/80 rounded-xl">
          <div className="text-[10px] text-slate-400 uppercase mb-1">Security Vault Vector Persistence</div>
          <div className="text-2xl font-bold text-cyan-300">{vaultStorage.getVectors().length} VECTORS</div>
          <div className="text-[10px] text-cyan-400 mt-2">Raw HTTP headers stripped &amp; discarded</div>
        </div>
      </div>

      <AxiomTreasuryChartUI />

      {/* Collapsible Live Pipeline Log Stream */}
      <details className="group border border-slate-800 bg-slate-900/70 rounded-xl overflow-hidden">
        <summary className="px-5 py-4 cursor-pointer list-none flex items-center justify-between hover:bg-slate-900 select-none">
          <div className="text-xs font-semibold text-cyan-300 tracking-wide uppercase flex items-center gap-2">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <span>Containment Sanitization &amp; Security Vector Logs ({sanitizedLogs.length} records)</span>
          </div>
          <span className="text-xs font-mono text-slate-400">Expand / Collapse</span>
        </summary>

        <div className="p-5 border-t border-slate-800 space-y-3 max-h-96 overflow-y-auto">
          {sanitizedLogs.map((item, idx) => (
            <div key={idx} className="p-4 border border-slate-800 bg-black/60 rounded-xl space-y-2 text-xs">
              <div className="flex flex-wrap justify-between items-center border-b border-slate-800 pb-2 gap-2">
                <span className="font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400" />
                  <span>{item.payload.botId}</span>
                  <span className="text-[10px] text-cyan-300">[{item.cellId}]</span>
                </span>
                <span className="text-emerald-400 font-bold tabular-nums">
                  +{item.stLogged.toLocaleString()} ST
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="bg-rose-950/20 p-2.5 rounded-lg border border-rose-500/30 space-y-1">
                  <div className="text-[10px] text-rose-400 font-bold flex items-center gap-1">
                    <Trash2 className="w-3 h-3" />
                    <span>RAW INGRESS JUNK PURGED:</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {item.payload.rawHttpBody.substring(0, 60)}... ({item.result.purgedBytes} bytes dropped)
                  </div>
                </div>

                <div className="bg-cyan-950/30 p-2.5 rounded-lg border border-cyan-500/40 space-y-1">
                  <div className="text-[10px] text-cyan-300 font-bold flex items-center gap-1">
                    <Database className="w-3 h-3" />
                    <span>SECURITY VECTOR TOKEN SAVED:</span>
                  </div>
                  <div className="text-[10px] text-slate-300">
                    <div>
                      Token: <strong className="text-cyan-200">{item.result.sanitizedAsset.signature}</strong>
                    </div>
                    <div className="truncate">
                      Vector: [{item.result.sanitizedAsset.vector.slice(0, 4).join(', ')}...]
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
};
