import React from 'react';
import { Activity, ShieldAlert, Zap, Radio, RefreshCw, ExternalLink, Coins, Lock, Flame } from 'lucide-react';

interface MetricsBarProps {
  total: number;
  bots: number;
  tolls: number;
  canaries?: number;
  tokensMinted?: number;
  svuBalance?: number;
  attackerCapitalFrozenUsd?: number;
  connected: boolean;
  onClear: () => void;
  onOpenCode: () => void;
  onOpenCyberConsole: () => void;
  onOpenGenesisVault?: () => void;
}

export const MetricsBar: React.FC<MetricsBarProps> = ({
  total,
  bots,
  tolls,
  canaries = 0,
  tokensMinted = 0,
  svuBalance = 0,
  attackerCapitalFrozenUsd = 0,
  connected,
  onClear,
  onOpenCode,
  onOpenCyberConsole,
  onOpenGenesisVault,
}) => {
  const botRatio = total > 0 ? Math.round((bots / total) * 100) : 0;

  return (
    <div className="w-full space-y-2.5">
      {/* 1. Primary Ingress & Threat Metrics Grid */}
      <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Total Requests */}
        <div id="metric-total-requests" className="bg-[#050912] border border-blue-500/30 p-4 rounded-xl relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span>TOTAL REQUESTS</span>
            <Activity className="w-4 h-4 text-blue-400" />
          </div>
          <div className="mt-2 text-3xl font-bold font-mono text-white flex items-baseline gap-2">
            <span>{total}</span>
            <span className="text-xs font-normal text-blue-400">RAW HITS</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-blue-400 animate-ping' : 'bg-slate-500'}`} />
            <span>{connected ? 'SSE STREAM SYNCED' : 'RECONNECTING...'}</span>
          </div>
        </div>

        {/* Flagged Crawlers */}
        <div id="metric-flagged-crawlers" className="bg-[#050912] border border-blue-500/30 p-4 rounded-xl relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span>FLAGGED CRAWLERS</span>
            <ShieldAlert className="w-4 h-4 text-blue-400" />
          </div>
          <div className="mt-2 text-3xl font-bold font-mono text-blue-400 flex items-baseline gap-2">
            <span>{bots}</span>
            <span className="text-xs font-normal text-slate-300">({botRatio}% OF VOL)</span>
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-400 truncate">
            <span>AI AGENTS &amp; ROGUE SCRAPERS</span>
          </div>
        </div>

        {/* Canary Tripwire Hits */}
        <div id="metric-canary-recon" className="bg-[#050912] border border-slate-500/40 p-4 rounded-xl relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span className="text-slate-200">CANARY TRIPWIRES</span>
            <Zap className="w-4 h-4 text-blue-300" />
          </div>
          <div className="mt-2 text-3xl font-bold font-mono text-slate-100 flex items-baseline gap-2">
            <span>{canaries}</span>
            <span className="text-xs font-normal text-blue-300">RECON HITS</span>
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-400 truncate">
            <span>2025 HIGH-INTENT MATCHES</span>
          </div>
        </div>

        {/* Vector Tokenized Ingress (402) */}
        <div id="metric-toll-challenges" className="bg-[#050912] border border-slate-400/35 p-4 rounded-xl relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span>VECTOR TOKEN GATE (402)</span>
            <Lock className="w-4 h-4 text-slate-200" />
          </div>
          <div className="mt-2 text-3xl font-bold font-mono text-slate-200 flex items-baseline gap-2">
            <span>{tolls}</span>
            <span className="text-xs font-normal text-blue-400">FROZEN</span>
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-400 truncate">
            <span>INTERCEPTED AT HONEYPOT PERIMETER</span>
          </div>
        </div>

        {/* Quick Actions / Console Link */}
        <div id="metric-actions-panel" className="bg-[#050912] border border-blue-500/30 p-3 rounded-xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span>PERIMETER NODE</span>
            <Radio className="w-4 h-4 text-blue-400" />
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <button
              id="btn-open-genesis-vault-bar"
              onClick={onOpenGenesisVault || onOpenCode}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-[#0a1426] hover:bg-[#10203b] text-slate-200 text-xs font-mono rounded border border-slate-400/40 transition-colors cursor-pointer"
              title="Open Genesis Evidence Vault"
            >
              <Coins className="w-3.5 h-3.5 text-blue-400" />
              <span>Vault (SVU)</span>
            </button>
            <button
              id="btn-open-cyber-console"
              onClick={onOpenCyberConsole}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-[#0a1426] hover:bg-[#10203b] text-blue-300 text-xs font-mono rounded border border-blue-500/40 transition-colors cursor-pointer"
              title="Open Embedded /radar Raw Cyber-Console"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>/radar UI</span>
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between pt-1 border-t border-slate-800">
            <span className="text-[10px] font-mono text-cyan-400">SQLITE IMMUTABLE</span>
            <button
              id="btn-sync-stream"
              onClick={onClear}
              className="flex items-center gap-1 text-[11px] font-mono text-slate-300 hover:text-blue-400 transition-colors cursor-pointer"
              title="Re-sync persisted SQLite ledger"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Sync Ledger</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Security Vector & Toll Gate Telemetry Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#04070e] border border-blue-500/30 rounded-xl p-3 font-mono">
        {/* TOTAL VECTOR TOKENS MINTED */}
        <div className="flex items-center gap-3 px-3 py-2 bg-[#08101f] border border-blue-500/30 rounded-lg">
          <div className="p-2 bg-blue-500/15 text-blue-400 rounded-lg border border-blue-500/30">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">TOTAL VECTOR TOKENS MINTED</div>
            <div className="text-xl font-bold text-white flex items-baseline gap-1.5">
              <span>{tokensMinted.toLocaleString()}</span>
              <span className="text-[10px] text-blue-400 font-normal">TOKENS</span>
            </div>
          </div>
        </div>

        {/* SECURITY VECTOR (SVU) TELEMETRY BALANCE */}
        <div className="flex items-center gap-3 px-3 py-2 bg-[#08101f] border border-slate-400/30 rounded-lg">
          <div className="p-2 bg-slate-400/15 text-slate-200 rounded-lg border border-slate-400/30">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">SECURITY VECTOR (SVU) BALANCE</div>
            <div className="text-xl font-bold text-slate-100 flex items-baseline gap-1.5">
              <span>{svuBalance.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
              <span className="text-[10px] text-blue-300 font-normal">CLOSED-LOOP SVU</span>
            </div>
          </div>
        </div>

        {/* LIVE X402 COVER CHARGES ISSUED */}
        <div className="flex items-center gap-3 px-3 py-2 bg-[#08101f] border border-emerald-400/30 rounded-lg">
          <div className="p-2 bg-emerald-500/15 text-emerald-300 rounded-lg border border-emerald-500/30">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">X402 / PAY-PER-CRAWL GATES</div>
            <div className="text-xl font-bold text-emerald-300 flex items-baseline gap-1.5">
              <span>{tolls.toLocaleString()}</span>
              <span className="text-[10px] text-slate-300 font-normal">HTTP 402 ISSUED</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
