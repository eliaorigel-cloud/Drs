import React, { useState, useEffect } from 'react';
import { 
  Shield, 
  Zap, 
  Globe, 
  Lock, 
  Activity, 
  RefreshCw, 
  CheckCircle2, 
  ChevronDown, 
  ChevronUp, 
  Layers,
  Radio
} from 'lucide-react';
import { TelemetryHit } from '../types';
import { AxiomDropdownVideoBanner } from './AxiomDropdownVideoBanner';

interface LivePerimeterMonitorProps {
  hits: TelemetryHit[];
  defaultOpen?: boolean;
}

export const REGISTERED_DOMAINS = [
  { domain: 'ybl250.online', label: 'Flagship Web Portal', tag: 'Core Anchor' },
  { domain: 'digitalrealmsciences.online', label: 'Primary DRS Intel Hub', tag: 'DRS Main' },
  { domain: 'digitalrealsciences.online', label: 'Defensive Variation / Honeypot', tag: 'Honeypot' },
  { domain: 'ybl250.net', label: 'Perimeter Boundary', tag: 'Network' },
  { domain: 'ybl250.com', label: 'Corporate Perimeter', tag: 'Commercial' },
  { domain: 'ybl250.org', label: 'Institutional Perimeter', tag: 'Non-Profit' },
  { domain: 'drsdairfna.online', label: 'Federal & Asset Trap', tag: 'Asset Defense' },
  { domain: 'federalnationalassets.com', label: 'Federal National Assets (.com)', tag: 'Commercial Defense' },
  { domain: 'federalnationalassets.online', label: 'Federal National Assets (.online)', tag: 'Registry Defense' },
  { domain: 'yourmobilemechanic.online', label: 'Automotive Domain / High-Scan', tag: 'Active Target' }
];

export const LivePerimeterMonitor: React.FC<LivePerimeterMonitorProps> = ({ 
  hits,
  defaultOpen = true 
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [nodeStatus, setNodeStatus] = useState<{
    status: string;
    name?: string;
    ethReceiver?: string;
    solReceiver?: string;
    domains_protected?: number;
  }>({
    status: 'checking',
    name: 'YourBestLife LLC // DRS Security Vector Vault',
    ethReceiver: '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05',
    solReceiver: '5hJCwTRzcY7wChfpdHppK36sz39tvdq6S19UYNZpmKCP',
    domains_protected: 10
  });

  const [ledgerStats, setLedgerStats] = useState<{ totalEntries: number; fileSizeBytes: number } | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchStatus = async () => {
    setIsRefreshing(true);
    try {
      const [nodeRes, ledgerRes] = await Promise.all([
        fetch('/api/node/status').catch(() => null),
        fetch('/api/telemetry/ledger').catch(() => null)
      ]);

      if (nodeRes && nodeRes.ok) {
        const nodeData = await nodeRes.json();
        setNodeStatus(nodeData);
      }

      if (ledgerRes && ledgerRes.ok) {
        const ledgerData = await ledgerRes.json();
        setLedgerStats({
          totalEntries: ledgerData.totalEntries || 0,
          fileSizeBytes: ledgerData.fileSizeBytes || 0
        });
      }
    } catch {
      // Keep existing state on silent network glitch
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, []);

  const domainStats = REGISTERED_DOMAINS.map((d) => {
    const domainHits = hits.filter((h) => h.domain === d.domain);
    const tolls = domainHits.filter((h) => h.tollTriggered).length;
    const canaries = domainHits.filter((h) => h.isCanaryHit).length;
    return {
      ...d,
      totalHits: domainHits.length,
      tolls,
      canaries,
      lastSeen: domainHits.length > 0 ? domainHits[0].timestamp : 'Armed'
    };
  });

  return (
    <div 
      id="live-domain-perimeter-dropdown"
      className="bg-[#050912] border-2 border-blue-500/40 rounded-xl p-4 text-xs font-mono flex flex-col gap-4 shadow-xl transition-all"
    >
      {/* Interactive Dropdown Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-800 flex-wrap gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-blue-950/80 border border-blue-500/40 text-blue-400">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-white font-black text-sm tracking-wide">
                LIVE 10-DOMAIN DEFENSE PERIMETER
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/15 text-blue-300 border border-blue-500/40">
                DROPDOWN
              </span>
            </div>
            <span className="text-[10px] text-slate-400">
              Zero Simulations &bull; Strictly Real-Time Ingress &amp; Forensic Ledger
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchStatus}
            disabled={isRefreshing}
            className="flex items-center gap-1 px-2.5 py-1 bg-[#0a1426] hover:bg-[#10203b] text-blue-300 text-[11px] rounded border border-blue-500/40 transition-colors cursor-pointer"
            title="Refresh Node & Ledger Status"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          {/* Dropdown Toggle Button */}
          <button
            onClick={() => setIsOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-lg border border-blue-300/40 transition-all cursor-pointer shadow-[0_0_12px_rgba(59,130,246,0.3)]"
            title={isOpen ? 'Collapse Domain Perimeter Dropdown' : 'Expand Domain Perimeter Dropdown'}
          >
            <span>{isOpen ? 'COLLAPSE' : 'EXPAND WITH VIDEO'}</span>
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Dropdown Expanded Body: Featuring Designated Axiom Cyber Video Showcase */}
      {isOpen && (
        <div className="space-y-4">
          {/* Designated Axiom Cyber Defense Emblem Video Banner */}
          <AxiomDropdownVideoBanner variant="expanded" />

          {/* Settlement Node Card */}
          <div className="bg-black/80 border border-slate-800 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-blue-400" />
                <span className="text-white font-bold">VECTOR TOKEN GATEWAY NODE</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/15 text-blue-300 border border-blue-500/40 flex items-center gap-1">
                <CheckCircle2 className="w-2.5 h-2.5" />
                <span>LIVE &amp; ARMED</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
              <div>
                <span className="text-slate-500 block text-[10px]">RECIPIENT NODE</span>
                <span className="text-slate-200 font-bold">{nodeStatus.name || 'YourBestLife LLC // DRS'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">TRUST WALLET RECEIVERS</span>
                <span className="text-emerald-300 truncate block" title={nodeStatus.ethReceiver}>
                  ETH: {(nodeStatus.ethReceiver || '0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05').slice(0, 12)}...
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">SETTLEMENT PROTOCOL</span>
                <span className="text-slate-200">x402 v2 Direct Native ETH / SOL</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">FORENSIC AUDIT LEDGER</span>
                <span className="text-blue-400">
                  {ledgerStats ? `${ledgerStats.totalEntries} Events (${(ledgerStats.fileSizeBytes / 1024).toFixed(1)} KB)` : 'Syncing...'}
                </span>
              </div>
            </div>
          </div>

          {/* 10 Protected Domains Status Grid */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold text-slate-300 flex items-center justify-between">
              <span>PROTECTED DOMAINS ({domainStats.length})</span>
              <span className="text-blue-400 text-[10px]">ALL INGRESS ROUTED TO AIRGAPPED LEDGER</span>
            </div>

            <div className="grid grid-cols-1 gap-2 max-h-96 overflow-y-auto pr-1">
              {domainStats.map((d) => (
                <div
                  key={d.domain}
                  className="p-2.5 rounded bg-black/60 border border-slate-800 hover:border-blue-500/50 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-white font-bold truncate flex items-center gap-1.5">
                        <span>{d.domain}</span>
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
                          {d.tag}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{d.label}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-right">
                    <div>
                      <span className="text-slate-400 block text-[9px]">TOTAL HITS</span>
                      <span className="text-slate-200 font-bold">{d.totalHits}</span>
                    </div>
                    {d.tolls > 0 && (
                      <div>
                        <span className="text-amber-400 block text-[9px]">TOLLS</span>
                        <span className="text-amber-300 font-bold">{d.tolls}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500 block text-[9px]">STATUS</span>
                      <span className="text-emerald-400 font-bold text-[10px]">ARMED</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Multi-Dimensional Vector Toll Schedule */}
          <div className="bg-black/60 border border-slate-800 rounded-lg p-2.5 space-y-1.5 text-[11px]">
            <div className="text-slate-300 font-bold flex items-center justify-between">
              <span>VECTOR INGRESS TOLL SCHEDULE</span>
              <span className="text-blue-400 text-[10px]">CONVERTIBLE 1 SVU = $0.01 USD</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
              <div className="bg-[#060c18] p-1.5 rounded border border-slate-800">
                <div className="text-slate-400">/stems/preview/*</div>
                <div className="text-blue-400 font-bold text-xs mt-0.5">45 SVU</div>
                <div className="text-slate-500">$0.45 USD</div>
              </div>
              <div className="bg-[#060c18] p-1.5 rounded border border-slate-800">
                <div className="text-slate-400">/stems/master/*</div>
                <div className="text-slate-200 font-bold text-xs mt-0.5">150 SVU</div>
                <div className="text-slate-500">$1.50 USD</div>
              </div>
              <div className="bg-[#060c18] p-1.5 rounded border border-slate-800">
                <div className="text-slate-400">/.env &bull; /admin</div>
                <div className="text-blue-300 font-bold text-xs mt-0.5">500 SVU</div>
                <div className="text-slate-500">$5.00 USD</div>
              </div>
            </div>
            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800 flex items-center justify-between">
              <span>Enterprise Surcharge ASNs: ByteDance, AWS, Microsoft/OpenAI, DigitalOcean, Meta</span>
              <span className="text-blue-400 font-bold">2x SVU MULTIPLIER</span>
            </div>
          </div>

          {/* Real-time Forensic Ingress Log Notice */}
          <div className="p-2.5 rounded bg-[#060d1b] border border-blue-500/30 text-[11px] text-slate-300 flex items-start gap-2">
            <Activity className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-blue-300 font-bold">LIVE TELEMETRY INGRESS ACTIVE</div>
              <p className="text-[10px] leading-relaxed text-slate-400">
                All requests hitting any of the 10 monitored domains trigger real-time ASN enrichment, canary evaluations, and L402 Vector Token challenges. Logs stream live via SSE and are committed to the disk ledger.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
