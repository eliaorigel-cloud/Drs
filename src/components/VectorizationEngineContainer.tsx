import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  ShieldAlert,
  FileCode2,
  Radio,
  RefreshCw,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import type {
  SecurityTokenPacket,
  UnpaidOriginBeacon
} from '../lib/securityTokenEngine';
import { AxiomBlackHoleVault } from '../services/AxiomBlackHoleVault';

interface VectorizationEngineContainerProps {
  onNavigateView?: (view: 'user' | 'game' | 'admin' | 'battery' | 'query' | 'vector') => void;
  onOpenFieldGuide?: () => void;
}

interface SecurityTokenInventoryResponse {
  summary: {
    totalPackets: number;
    ipVectorCount: number;
    seynaIntelCount: number;
    totalIpStWeight: number;
    totalIntelStWeight: number;
    totalStWeight: number;
    totalQuotedUsd: number;
    beaconCount: number;
    int8VectorCount?: number;
    noveltyGateCeiling?: number;
    suppressedDuplicatesCount?: number;
  };
  paymentRails: {
    ethereumConfigured: boolean;
    ethereumReceiver: string | null;
    solanaConfigured: boolean;
    solanaReceiver: string | null;
    verifyEndpoint: string;
  };
  packets: SecurityTokenPacket[];
  recentBeacons: UnpaidOriginBeacon[];
}

export const VectorizationEngineContainer: React.FC<VectorizationEngineContainerProps> = () => {
  const balances = AxiomBlackHoleVault.getBalances();
  const [vaultST, setVaultST] = useState<number>(balances.st || 0);
  const [vaultUsedTB, setVaultUsedTB] = useState<number>(0);

  const [inventory, setInventory] = useState<SecurityTokenInventoryResponse | null>(null);
  const [busy, setBusy] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; title: string; detail: string } | null>(null);
  const [activeBeacon, setActiveBeacon] = useState<UnpaidOriginBeacon | null>(null);

  // IP Vectorizer form
  const [ipAssetId, setIpAssetId] = useState('CBEYJ2589683');
  const [ipTitle, setIpTitle] = useState('Luz de Humanidad Master Stem');
  const [ipMediaType, setIpMediaType] = useState<'VIDEO_MASTER' | 'AUDIO_STEM' | 'LYRIC_MANUSCRIPT' | 'PROVENANCE_LEDGER'>('AUDIO_STEM');
  const [ipSize, setIpSize] = useState('48128');

  // Seyna Intel Vectorizer form
  const [intelUa, setIntelUa] = useState('GPTBot/1.0 (+https://openai.com/gptbot)');
  const [intelOrigin, setIntelOrigin] = useState('AS14061 / 198.51.100.42');
  const [intelPath, setIntelPath] = useState('/api/arena/consume/CBEYJ2589683');
  const [intelRpm, setIntelRpm] = useState('30');

  const loadAll = useCallback(async () => {
    try {
      const [vaultRes, treasuryRes, invRes] = await Promise.all([
        fetch('/api/vault-upload/status'),
        fetch('/api/v1/audit/treasury'),
        fetch('/api/security-tokens/inventory')
      ]);
      if (vaultRes.ok) {
        const vData = await vaultRes.json();
        const tb = Number(vData?.capacityMetrics?.vault20TbUtilizedTB ?? 0);
        if (Number.isFinite(tb)) setVaultUsedTB(tb);
      }
      if (treasuryRes.ok) {
        const tData = await treasuryRes.json();
        const st = Number(tData?.internalTelemetryClaims?.totalSt ?? 0);
        if (Number.isFinite(st)) setVaultST(st);
      }
      if (invRes.ok) {
        const invData: SecurityTokenInventoryResponse = await invRes.json();
        setInventory(invData);
        if (!activeBeacon && invData.recentBeacons?.[0]) {
          setActiveBeacon(invData.recentBeacons[0]);
        }
      }
    } catch {}
  }, [activeBeacon]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleVectorizeIp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('ip');
    setStatusMsg(null);
    try {
      const res = await fetch('/api/security-tokens/vectorize-ip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId: ipAssetId.trim(),
          title: ipTitle.trim(),
          mediaType: ipMediaType,
          durationOrByteLength: Number(ipSize)
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ ok: false, title: data.error || 'IP Vectorization Failed', detail: data.message || 'Check inputs.' });
      } else {
        setInventory(data);
        setStatusMsg({
          ok: true,
          title: `Vectorized ${data.packet.st_id} (${data.packet.st_unit_weight} ST)`,
          detail: `SHA-256: ${data.packet.source_sha256} • x402 Quote: $${data.packet.usd_quote} USD (Trust Wallet ETH/SOL)`
        });
      }
    } catch (err: any) {
      setStatusMsg({ ok: false, title: 'Request Error', detail: err?.message || 'Network failure' });
    } finally {
      setBusy('');
    }
  };

  const handleVectorizeIntel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('intel');
    setStatusMsg(null);
    try {
      const res = await fetch('/api/security-tokens/vectorize-intel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          crawlerUserAgent: intelUa.trim(),
          sourceIpOrAsn: intelOrigin.trim(),
          targetPath: intelPath.trim(),
          requestRatePerMin: Number(intelRpm),
          headersFingerprint: 'accept:application/json;sec-fetch-mode:cors'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ ok: false, title: data.error || 'Intel Vectorization Failed', detail: data.message || 'Check inputs.' });
      } else {
        setInventory(data);
        const novelty = data.novelty;
        const wasMinted = data.minted !== false;
        setStatusMsg({
          ok: true,
          title: wasMinted
            ? `Minted Novel Intel ${data.packet.st_id} (${data.packet.st_unit_weight} ST)`
            : `Skipped Duplicate Intel (Similarity ${novelty?.maxSimilarity ?? '≥0.94'} ≥ 0.94)`,
          detail: wasMinted
            ? `Cosine Max Sim: ${novelty?.maxSimilarity ?? 0} • Int8 Quantized (64B) • x402 Quote: $${data.packet.usd_quote} USD (Trust Wallet ETH/SOL)`
            : `Existing pattern matched ${data.packet.st_id}; no duplicate ST packet minted.`
        });
      }
    } catch (err: any) {
      setStatusMsg({ ok: false, title: 'Request Error', detail: err?.message || 'Network failure' });
    } finally {
      setBusy('');
    }
  };

  const handleEmitUnpaidBeacon = async (stId?: string) => {
    setBusy('beacon');
    setStatusMsg(null);
    try {
      const res = await fetch('/api/security-tokens/unpaid-beacon?preview=true', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stId,
          crawlerUserAgent: intelUa.trim() || 'AutonomousScraper/1.0',
          preview: true
        })
      });
      const data = await res.json();
      if (res.ok && data.beacon) {
        setInventory(data);
        setActiveBeacon(data.beacon);
        setStatusMsg({
          ok: true,
          title: `Generated HTTP 402 Origin Beacon ${data.beacon.tracking_id}`,
          detail: `Bound to Trust Wallet ETH & SOL receivers ($${data.beacon.licensed_st_quote_usd} USD x402 quote)`
        });
      } else {
        setStatusMsg({ ok: false, title: data.error || 'Beacon Failed', detail: data.message || 'Could not issue beacon.' });
      }
    } catch (err: any) {
      setStatusMsg({ ok: false, title: 'Beacon Error', detail: err?.message || 'Network error' });
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-slate-950 text-cyan-400 font-mono p-6 overflow-y-auto space-y-6">
      <header className="flex flex-wrap justify-between items-center gap-4 border-b border-cyan-900/50 pb-4 shrink-0">
        <div>
          <h1 className="text-lg font-bold text-white tracking-wider flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
            AXIOM SECURITY TOKEN VECTORIZATION &amp; ORIGIN BEACON ENGINE
          </h1>
          <p className="text-xs text-slate-400">
            Deterministic 64-Dim L2-Normalized IP &amp; Seyna Intel Packets &bull; HTTP 402 Trust Wallet ETH &amp; SOL Origin Beacons
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-sm font-bold text-emerald-400">{vaultST.toLocaleString()} ST INTERNAL TELEMETRY</div>
            <div className="text-xs text-cyan-300">
              {vaultUsedTB.toFixed(6)} TB INDEXED &bull; {inventory?.summary.totalPackets ?? 0} ST PACKETS
            </div>
          </div>
          <button
            onClick={loadAll}
            className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>REFRESH</span>
          </button>
        </div>
      </header>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-3 ${
            statusMsg.ok
              ? 'bg-emerald-950/60 border-emerald-500/70 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/70 text-rose-200'
          }`}
        >
          {statusMsg.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <div className="break-all">
            <div className="font-bold">{statusMsg.title}</div>
            <div className="text-[11px] opacity-90">{statusMsg.detail}</div>
          </div>
        </div>
      )}

      {/* Vault & Inventory KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="border border-cyan-800/60 rounded-xl bg-slate-900/80 p-4 space-y-2">
          <div className="text-[10px] font-bold text-amber-400 tracking-wider uppercase">
            20 TB Persistent Storage Vault
          </div>
          <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden border border-slate-700">
            <div
              className="bg-gradient-to-r from-cyan-400 to-emerald-400 h-full transition-all duration-500"
              style={{ width: `${Math.min(100, (vaultUsedTB / 20.0) * 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>20.0 TB Capacity</span>
            <span className="text-cyan-300 font-bold">{((vaultUsedTB / 20.0) * 100).toFixed(4)}% Used</span>
          </div>
        </div>

        <div className="border border-emerald-800/60 rounded-xl bg-slate-900/80 p-4 space-y-1">
          <div className="text-[10px] font-bold text-emerald-300 uppercase">Metered ST Vector Inventory</div>
          <div className="text-xl font-black text-emerald-400">
            {(inventory?.summary.totalStWeight ?? 0).toLocaleString()} ST WEIGHT
          </div>
          <div className="text-[11px] text-slate-400">
            IP: <strong className="text-white">{inventory?.summary.ipVectorCount ?? 0}</strong> &bull; Seyna Intel:{' '}
            <strong className="text-white">{inventory?.summary.seynaIntelCount ?? 0}</strong> &bull; Dedup Skipped:{' '}
            <strong className="text-amber-300">{inventory?.summary.suppressedDuplicatesCount ?? 0}</strong>
          </div>
          <div className="text-[10px] text-cyan-300">
            Int8 (-127..127) Quantized: {inventory?.summary.int8VectorCount ?? 0}/{inventory?.summary.totalPackets ?? 0} &bull; Novelty Ceiling: {inventory?.summary.noveltyGateCeiling ?? 0.94}
          </div>
        </div>

        <div className="border border-indigo-800/60 rounded-xl bg-slate-900/80 p-4 space-y-1">
          <div className="text-[10px] font-bold text-indigo-300 uppercase">x402 Quoted Rails (Trust Wallet ETH &amp; SOL)</div>
          <div className="text-xl font-black text-white">
            ${(inventory?.summary.totalQuotedUsd ?? 0).toFixed(4)} USD
          </div>
          <div className="text-[11px] text-slate-400">
            ETH: <strong className={inventory?.paymentRails.ethereumConfigured ? 'text-emerald-400' : 'text-amber-300'}>
              {inventory?.paymentRails.ethereumConfigured ? 'ARMED' : 'NOT SET'}
            </strong>{' '}
            &bull; SOL:{' '}
            <strong className={inventory?.paymentRails.solanaConfigured ? 'text-emerald-400' : 'text-amber-300'}>
              {inventory?.paymentRails.solanaConfigured ? 'ARMED' : 'NOT SET'}
            </strong>{' '}
            &bull; Beacons: <strong className="text-cyan-300">{inventory?.summary.beaconCount ?? 0}</strong>
          </div>
        </div>
      </div>

      {/* Vectorizer Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. IP Asset Vectorizer */}
        <form onSubmit={handleVectorizeIp} className="border border-cyan-800/60 rounded-xl bg-slate-900/80 p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-cyan-300 uppercase">
            <FileCode2 className="w-4 h-4" />
            <span>1. Vectorize Intellectual Property &rarr; ST Packet</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Asset / ISRC ID</label>
              <input
                type="text"
                value={ipAssetId}
                onChange={(e) => setIpAssetId(e.target.value)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Media Type</label>
              <select
                value={ipMediaType}
                onChange={(e) => setIpMediaType(e.target.value as any)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
              >
                <option value="AUDIO_STEM">AUDIO_STEM</option>
                <option value="VIDEO_MASTER">VIDEO_MASTER</option>
                <option value="LYRIC_MANUSCRIPT">LYRIC_MANUSCRIPT</option>
                <option value="PROVENANCE_LEDGER">PROVENANCE_LEDGER</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Title</label>
              <input
                type="text"
                value={ipTitle}
                onChange={(e) => setIpTitle(e.target.value)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Byte Length / Duration</label>
              <input
                type="number"
                min="1"
                value={ipSize}
                onChange={(e) => setIpSize(e.target.value)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy === 'ip'}
            className="w-full py-2.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/70 text-cyan-200 font-bold cursor-pointer disabled:opacity-50"
          >
            {busy === 'ip' ? 'VECTORIZING IP...' : 'VECTORIZE IP ASSET INTO ST PACKET'}
          </button>
        </form>

        {/* 2. Seyna Security Intel Vectorizer */}
        <form onSubmit={handleVectorizeIntel} className="border border-rose-900/60 rounded-xl bg-slate-900/80 p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-rose-400 uppercase">
            <ShieldAlert className="w-4 h-4" />
            <span>2. Vectorize Seyna Bot Telemetry &rarr; ST Intel Packet</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Crawler User-Agent</label>
              <input
                type="text"
                value={intelUa}
                onChange={(e) => setIntelUa(e.target.value)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Source IP / ASN</label>
              <input
                type="text"
                value={intelOrigin}
                onChange={(e) => setIntelOrigin(e.target.value)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Target Path</label>
              <input
                type="text"
                value={intelPath}
                onChange={(e) => setIntelPath(e.target.value)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">Observed Req/Min</label>
              <input
                type="number"
                min="1"
                value={intelRpm}
                onChange={(e) => setIntelRpm(e.target.value)}
                className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy === 'intel'}
            className="w-full py-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/70 text-rose-200 font-bold cursor-pointer disabled:opacity-50"
          >
            {busy === 'intel' ? 'VECTORIZING TELEMETRY...' : 'VECTORIZE SEYNA BOT INTEL INTO ST PACKET'}
          </button>
        </form>
      </div>

      {/* Persisted Packets + Unpaid Origin Provenance Beacon */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="border border-slate-800 rounded-xl bg-slate-900/80 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-white uppercase flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-400" />
              <span>Persisted ST Vector Packets ({inventory?.packets?.length || 0})</span>
            </div>
          </div>
          {!inventory?.packets?.length ? (
            <div className="text-xs text-slate-500">
              No ST vector packets generated yet. Vectorize an IP Asset or Seyna Bot Telemetry event above, or send a probe to <code className="text-cyan-300">/api/vector-gate</code>.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {inventory.packets.map((pkt) => (
                <div key={pkt.st_id} className="p-3 border border-slate-800 bg-black/60 rounded-lg text-[11px] space-y-1.5">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-bold text-white">
                      {pkt.st_id} <span className="text-cyan-300">[{pkt.st_class}]</span>
                    </span>
                    <span className="text-emerald-400 font-bold">
                      {pkt.st_unit_weight} ST &bull; ${pkt.usd_quote} USD
                    </span>
                  </div>
                  <div className="text-slate-300">{pkt.title}</div>
                  <div className="flex flex-wrap justify-between items-center gap-2 text-[10px] text-slate-400">
                    <span className="truncate max-w-[320px]">SHA-256: {pkt.source_sha256}</span>
                    <button
                      type="button"
                      onClick={() => handleEmitUnpaidBeacon(pkt.st_id)}
                      className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold cursor-pointer"
                    >
                      Emit 402 Beacon
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    Int8[-127..127] (64B): [{(pkt.embedding_int8 || []).slice(0, 8).join(', ')} ...]
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border border-amber-900/60 rounded-xl bg-slate-900/80 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-amber-300 uppercase flex items-center gap-2">
              <Radio className="w-4 h-4 text-amber-400" />
              <span>Unpaid Bot HTTP 402 Origin Provenance Beacon</span>
            </div>
            <button
              type="button"
              onClick={() => handleEmitUnpaidBeacon()}
              disabled={busy === 'beacon'}
              className="px-3 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/70 text-amber-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
            >
              {busy === 'beacon' ? 'GENERATING...' : 'GENERATE 402 BEACON'}
            </button>
          </div>
          {!activeBeacon ? (
            <div className="text-xs text-slate-500">
              Generate a 402 Origin Provenance Beacon from any ST packet to inspect the unpaid crawler response bound to your Trust Wallet ETH &amp; SOL receivers.
            </div>
          ) : (
            <pre className="p-3 rounded-lg bg-black/70 border border-slate-800 text-[10px] text-cyan-200 overflow-x-auto max-h-80">
              {JSON.stringify(activeBeacon, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
