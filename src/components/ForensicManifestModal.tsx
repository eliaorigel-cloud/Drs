import React, { useState, useEffect } from 'react';
import { X, Copy, Check, Shield, Radio, Terminal, Zap, Users, Coins } from 'lucide-react';
import { AxiomLogo } from './AxiomLogo';

interface ForensicManifestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ForensicManifestModal: React.FC<ForensicManifestModalProps> = ({ isOpen, onClose }) => {
  const [manifestData, setManifestData] = useState<any>(null);
  const [treasuryAudit, setTreasuryAudit] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'telemetry' | 'identity' | 'canaries' | 'json'>('telemetry');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      Promise.all([
        fetch('/api/forensic-manifest').then(res => res.json()),
        fetch('/api/v1/audit/treasury').then(res => res.json())
      ])
        .then(([manifest, treasury]) => {
          setManifestData(manifest);
          setTreasuryAudit(treasury);
          setLoading(false);
        })
        .catch(err => {
          console.error('Failed to load telemetry manifest or treasury state:', err);
          setLoading(false);
        });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyJson = () => {
    const target = activeTab === 'telemetry' ? treasuryAudit : manifestData;
    if (!target) return;
    navigator.clipboard.writeText(JSON.stringify(target, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const internalSt = Number(treasuryAudit?.internalTelemetryClaims?.totalSt ?? 0);
  const internalSvu = Number(treasuryAudit?.internalTelemetryClaims?.totalSvu ?? 0);
  const settledUsd = Number(treasuryAudit?.settledRealValueSummary?.availableUsd ?? 0);
  const activeHoldingCells = Number(treasuryAudit?.activeHoldingCells ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
      <div className="bg-[#040a16] border border-[#1e3a5f] rounded-xl w-full max-w-5xl h-[88vh] flex flex-col shadow-2xl overflow-hidden font-mono text-xs">
        {/* Header */}
        <div className="p-4 bg-[#030712] border-b border-[#00f0ff]/35 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AxiomLogo variant="both" size="md" hideSecondOnMobile />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white tracking-wide">
                  AXIOM SECURITY &bull; TELEMETRY MANIFEST &amp; VECTOR PROVENANCE
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  SHA-256 / C2PA v2.0
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Entity: Elia A. Martínez Contreras (Profecy) &bull; YourBestLife LLC &bull; Gary A. Couch (CISSP #92912)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyJson}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#0a2342] hover:bg-[#103666] text-[#00f0ff] border border-[#1e3a5f] transition-colors cursor-pointer"
              title="Copy Manifest JSON"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#00f0ff]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'COPIED' : 'COPY JSON'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-4 py-2 bg-[#050d1c] border-b border-[#1e3a5f] overflow-x-auto">
          {[
            { id: 'telemetry', label: 'Live Telemetry & Settlement State', icon: Coins },
            { id: 'identity', label: 'Identity Matrix & Anchors', icon: Users },
            { id: 'canaries', label: 'Canary Tripwires', icon: Zap },
            { id: 'json', label: 'Raw Manifest API', icon: Terminal },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#0a2342] text-[#00f0ff] border border-[#00f0ff]/40 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#08152b]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Modal Body */}
        <div className="flex-1 p-5 overflow-y-auto bg-[#02050b] space-y-4">
          {loading ? (
            <div className="h-full flex items-center justify-center text-slate-500">
              <Radio className="w-5 h-5 animate-spin mr-2 text-[#00f0ff]" />
              <span>Loading telemetry manifest records...</span>
            </div>
          ) : (
            <>
              {/* TAB: LIVE TELEMETRY & SETTLEMENT STATE */}
              {activeTab === 'telemetry' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="bg-[#061124] border border-cyan-500/40 p-4 rounded-xl">
                      <span className="text-cyan-400 block text-[10px]">INTERNAL TELEMETRY (ST / SVU)</span>
                      <strong className="text-2xl text-cyan-300 block mt-1 tabular-nums">
                        {internalSt.toLocaleString()} ST
                      </strong>
                      <span className="text-[10px] text-slate-400 mt-1 block tabular-nums">
                        {internalSvu.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} SVU &bull; SQLite m2m_internal_telemetry
                      </span>
                    </div>

                    <div className="bg-[#061124] border border-sky-500/40 p-4 rounded-xl">
                      <span className="text-sky-400 block text-[10px]">SETTLED LIVE BALANCE (TRUST WALLET ETH / SOL)</span>
                      <strong className="text-2xl text-sky-300 block mt-1 tabular-nums">
                        ${settledUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                      </strong>
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Verified On-Chain Trust Wallet Native ETH &amp; SOL proofs only
                      </span>
                    </div>

                    <div className="bg-[#061124] border border-blue-500/40 p-4 rounded-xl">
                      <span className="text-blue-300 block text-[10px]">M2M TOLL GATE &amp; CONTAINMENT</span>
                      <strong className="text-2xl text-blue-200 block mt-1">45 SVU / Hit</strong>
                      <span className="text-[10px] text-sky-300/80 mt-1 block">
                        Active Holding Cells: {activeHoldingCells}
                      </span>
                    </div>
                  </div>

                  <div className="bg-[#061124] border border-[#1e3a5f] p-4 rounded-xl space-y-3">
                    <div className="text-sm font-bold text-[#00f0ff] flex items-center gap-2">
                      <Shield className="w-4 h-4 text-[#00f0ff]" />
                      <span>LAYER &amp; RAIL SEPARATION INVARIANTS</span>
                    </div>
                    <div className="space-y-2 text-slate-300">
                      <p>
                        Internal game and M2M telemetry tokens (<strong>ST / SVU</strong>) increment solely on perimeter ingress challenges and arcade chomp mechanics without deriving value from archive counts or invoking payout rails.
                      </p>
                      <div className="bg-[#030814] p-3 rounded border border-[#132642] grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <span className="text-slate-500 block">CONFORMITY ARTIFACTS</span>
                          <span className="text-white font-bold">SHA-256 &amp; Merkle Roots</span>
                          <span className="text-slate-400 block text-[11px]">Binary stem &amp; payload integrity verification</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">SETTLEMENT RAIL</span>
                          <span className="text-white font-bold">On-Chain Trust Wallet Native ETH &amp; SOL</span>
                          <span className="text-slate-400 block text-[11px]">Independent of internal ST/SVU telemetry counters</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: IDENTITY */}
              {activeTab === 'identity' && (
                <div className="space-y-4">
                  <div className="bg-[#061124] border border-[#1e3a5f] p-4 rounded-xl space-y-3">
                    <div className="text-sm font-bold text-[#00f0ff]">PRIMARY ENTITY MATRIX</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-[#030814] p-3 rounded border border-[#132642]">
                        <span className="text-slate-500 text-[10px] block">OPERATOR / CREATOR</span>
                        <strong className="text-white block text-sm">Elia A. Martínez Contreras</strong>
                        <span className="text-[#00f0ff]">Eli / Profecy</span>
                      </div>
                      <div className="bg-[#030814] p-3 rounded border border-[#132642]">
                        <span className="text-slate-500 text-[10px] block">OPERATING ENTITY</span>
                        <strong className="text-white block text-sm">YourBestLife LLC</strong>
                        <span className="text-slate-400">Arizona, USA</span>
                      </div>
                      <div className="bg-[#030814] p-3 rounded border border-[#132642]">
                        <span className="text-slate-500 text-[10px] block">TECHNICAL AUDITOR</span>
                        <strong className="text-white block text-sm">Gary A. Couch</strong>
                        <span className="text-sky-300">CISSP #92912</span>
                      </div>
                    </div>
                  </div>

                  {/* Monitored Identity Matrix */}
                  <div className="bg-[#061124] border border-[#1e3a5f] p-4 rounded-xl space-y-2">
                    <div className="text-sm font-bold text-[#00f0ff]">MONITORED SOURCE TAGS (?src=)</div>
                    <div className="space-y-1.5">
                      {manifestData?.entity_profile?.monitored_identity_matrix?.map((item: any) => (
                        <div key={item.id} className="p-2 bg-[#030814] rounded border border-[#132642] flex items-center justify-between">
                          <div>
                            <strong className="text-white">{item.label}</strong>
                            <span className="text-slate-400 block text-[10px]">{item.vector}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-[#0a2342] text-[#38bdf8] border border-[#1e3a5f] text-[10px]">
                            {item.tag}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: CANARIES */}
              {activeTab === 'canaries' && (
                <div className="space-y-4">
                  <div className="bg-[#061124] border border-cyan-500/30 p-4 rounded-xl space-y-3">
                    <div className="flex items-center gap-2 text-cyan-300 text-sm font-bold">
                      <Zap className="w-4 h-4 text-cyan-400" />
                      <span>TELEMETRY CANARY TRIPWIRES</span>
                    </div>
                    <p className="text-slate-300">
                      Automated crawlers querying these canary tokens trigger an HTTP 402 M2M payment challenge and increment internal SQLite telemetry counters:
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {manifestData?.canary_tripwires?.high_intent_discovery_queries?.map((query: string) => (
                        <div key={query} className="p-3 bg-[#030814] rounded border border-cyan-500/30 flex items-center justify-between">
                          <div>
                            <span className="text-[10px] text-slate-500 block">CANARY QUERY PHRASE</span>
                            <span className="text-cyan-300 font-bold text-xs">&quot;{query}&quot;</span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] border border-cyan-500/30 font-bold">
                            TRIPWIRE
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: RAW JSON */}
              {activeTab === 'json' && (
                <div className="bg-[#040a16] border border-[#1e3a5f] rounded-xl p-4 overflow-x-auto">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#1e3a5f]">
                    <span className="text-slate-400">Endpoint: /api/forensic-manifest</span>
                    <button
                      onClick={handleCopyJson}
                      className="text-[#00f0ff] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="text-[11px] text-[#38bdf8] font-mono leading-relaxed overflow-x-auto">
                    {JSON.stringify(manifestData, null, 2)}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
