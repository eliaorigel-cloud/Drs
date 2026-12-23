import React, { useState } from 'react';
import {
  ShieldAlert,
  Zap,
  Globe,
  Filter,
  Search,
  Eye,
  ChevronDown,
  ChevronRight,
  Shield,
  Coins,
  Flame,
  Lock,
  Crosshair
} from 'lucide-react';
import { TelemetryHit, HitCategory } from '../types';

interface HitTableProps {
  hits: TelemetryHit[];
  selectedHitId?: string;
  onSelectHit: (hit: TelemetryHit) => void;
  onChompBot?: (hit: TelemetryHit) => void;
}

export const HitTable: React.FC<HitTableProps> = ({
  hits,
  selectedHitId,
  onSelectHit,
  onChompBot
}) => {
  const [filter, setFilter] = useState<'ALL' | HitCategory | 'TOLL'>('ALL');
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const availableDomains = Array.from(new Set(hits.map(h => h.domain).filter(Boolean))) as string[];

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedId(prev => (prev === id ? null : id));
  };

  const filteredHits = hits.filter((hit) => {
    if (domainFilter !== 'ALL' && hit.domain !== domainFilter) return false;
    if (filter === 'TOLL' && !hit.tollTriggered) return false;
    if (filter !== 'ALL' && filter !== 'TOLL' && hit.category !== filter) return false;

    if (search.trim()) {
      const q = search.toLowerCase();
      const targetId = (hit.targetId || '').toLowerCase();
      const threatCategory = (hit.threatCategory || '').toLowerCase();
      return (
        targetId.includes(q) ||
        threatCategory.includes(q) ||
        (hit.domain && hit.domain.toLowerCase().includes(q)) ||
        hit.path.toLowerCase().includes(q) ||
        (hit.vectorTokenId && hit.vectorTokenId.toLowerCase().includes(q)) ||
        (hit.org && hit.org.toLowerCase().includes(q)) ||
        (hit.asn && hit.asn.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const getThreatCategoryBadge = (threatCategory?: string, category?: HitCategory, isCanary?: boolean) => {
    const label = threatCategory || (isCanary ? 'Canary Tripwire Recon' : (category === 'ByteDance / Spider' || category === 'Commercial AI Agent' ? 'Automated Crawler' : 'JA4 Fingerprint Match'));
    
    if (label.includes('Canary') || isCanary) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded font-bold bg-blue-500/20 text-blue-300 border border-blue-400/50">
          <Zap className="w-3 h-3" />
          <span>CANARY RECON</span>
        </span>
      );
    }
    if (label.includes('Credential')) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded font-bold bg-slate-700/60 text-slate-100 border border-slate-400/50">
          <ShieldAlert className="w-3 h-3" />
          <span>CREDENTIAL STUFFER</span>
        </span>
      );
    }
    if (label.includes('JA4')) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded font-bold bg-slate-800 text-slate-200 border border-slate-500/50">
          <Crosshair className="w-3 h-3" />
          <span>JA4 SPOOF MATCH</span>
        </span>
      );
    }
    if (label.includes('Crawler')) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded font-semibold bg-blue-900/40 text-blue-300 border border-blue-500/40">
          <ShieldAlert className="w-3 h-3" />
          <span>AUTOMATED CRAWLER</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded font-semibold bg-slate-800/80 text-slate-300 border border-slate-600/50">
        <Shield className="w-3 h-3" />
        <span>INTERACTIVE SESSION</span>
      </span>
    );
  };

  const getStatusBadge = (hit: TelemetryHit) => {
    const isIntercepted = hit.tollTriggered || hit.threatStatus === 'INTERCEPTED';
    if (isIntercepted) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-blue-950/90 border border-blue-400/60 text-blue-200">
          <Lock className="w-3 h-3 text-blue-400" />
          <span>INTERCEPTED</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-slate-900 border border-slate-500/50 text-slate-200">
        <Shield className="w-3 h-3 text-blue-400" />
        <span>VAULTED</span>
      </span>
    );
  };

  return (
    <div id="telemetry-hit-log-panel" className="bg-[#050912] border border-blue-500/40 rounded-xl flex flex-col overflow-hidden shadow-[0_0_25px_rgba(37,99,235,0.2)]">
      {/* Controls Bar */}
      <div className="p-3 bg-[#081020] border-b border-blue-500/30 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-blue-400" />
          <span className="text-xs font-mono font-bold text-white uppercase tracking-wider">
            AXIOM LIVE INTERCEPT STREAM ({filteredHits.length})
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 bg-blue-950 text-blue-300 border border-blue-500/40 rounded">
            AIRGAPPED VAULT
          </span>
        </div>

        {/* Domain Filter Dropdown */}
        {availableDomains.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs font-mono">
            <Globe className="w-3.5 h-3.5 text-blue-400" />
            <select
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="bg-black border border-blue-500/40 text-slate-200 text-[11px] px-2 py-1 rounded focus:outline-none focus:border-blue-400"
            >
              <option value="ALL">All 10 Protected Domains ({availableDomains.length})</option>
              {availableDomains.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        )}

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1 text-[11px] font-mono">
          {[
            { key: 'ALL', label: 'All Ingress' },
            { key: 'TOLL', label: 'Vector Token Gate (402)' },
            { key: 'Targeted Subject Recon (Canary Hit)', label: 'Canaries' },
            { key: 'ByteDance / Spider', label: 'ByteDance' },
            { key: 'Commercial AI Agent', label: 'AI Scrapers' },
            { key: 'Meta / Facebook Crawler', label: 'Meta/FB' },
            { key: 'Human/Browser', label: 'Interactive' },
          ].map((pill) => (
            <button
              key={pill.key}
              onClick={() => setFilter(pill.key as any)}
              className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                filter === pill.key
                  ? 'bg-blue-600 text-white border border-blue-400 font-bold'
                  : 'text-slate-400 hover:text-white bg-black/80 border border-slate-800'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative min-w-[170px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            id="input-search-log"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Target ID, route, ASN..."
            className="w-full bg-black border border-slate-700 text-white text-xs font-mono pl-8 pr-2.5 py-1 rounded focus:outline-none focus:border-blue-400"
          />
        </div>
      </div>

      {/* Table Content */}
      <div className="overflow-x-auto max-h-[460px] overflow-y-auto bg-[#03060d]">
        <table className="w-full border-collapse text-left font-mono text-xs">
          <thead>
            <tr className="bg-[#070e1c] text-blue-300 border-b border-slate-800 sticky top-0 z-10 select-none">
              <th className="py-2.5 px-3 w-8"></th>
              <th className="py-2.5 px-3 w-32">TARGET ID</th>
              <th className="py-2.5 px-3 w-40">THREAT CATEGORY</th>
              <th className="py-2.5 px-3 w-28">STATUS</th>
              <th className="py-2.5 px-3 w-36">ATTACKER BURNED</th>
              <th className="py-2.5 px-3 w-32">MINED YIELD</th>
              <th className="py-2.5 px-3">TARGET ROUTE &amp; DOMAIN</th>
              <th className="py-2.5 px-3 w-24 text-right">ACTION</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {filteredHits.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500 font-mono text-xs">
                  No telemetry hits matching current filter. Intercepting live traffic on perimeter node...
                </td>
              </tr>
            ) : (
              filteredHits.map((hit) => {
                const isSelected = hit.id === selectedHitId;
                const isExpanded = hit.id === expandedId;
                const targetId = hit.targetId || (hit.isTarget ? 'Bot-01' : 'Target-Alpha-01');
                const threatCategory = hit.threatCategory || (hit.isCanaryHit ? 'Canary Tripwire Recon' : (hit.isTarget ? 'Automated Crawler' : 'Verified Interactive Session'));
                const computeBurned = hit.attackerComputeBurnedFormatted || `$${(hit.attackerComputeBurnedUsd || 0.008).toFixed(3)}`;
                const minedSvu = hit.minedSvu || (hit.tollTriggered ? 45.0 : 15.0);

                let rowBg = 'hover:bg-[#091326]/70';
                if (isSelected) rowBg = 'bg-[#0d1f3d] border-l-2 border-l-blue-400';
                else if (hit.isCanaryHit) rowBg = 'bg-blue-950/30 hover:bg-blue-950/45 border-l-2 border-l-slate-300';
                else if (hit.tollTriggered) rowBg = 'bg-[#070f1f] hover:bg-[#0c1830]';
                else if (hit.isTarget) rowBg = 'bg-[#050b16] hover:bg-[#0a1428]';

                return (
                  <React.Fragment key={hit.id}>
                    <tr
                      id={`hit-row-${hit.id}`}
                      onClick={() => onSelectHit(hit)}
                      className={`cursor-pointer transition-colors ${rowBg}`}
                    >
                      <td className="py-2 px-3 text-center">
                        <button
                          onClick={(e) => toggleExpand(hit.id, e)}
                          className="text-slate-400 hover:text-blue-400 cursor-pointer"
                          title="View Anonymized Forensic Telemetry & Provenance"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-blue-400" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </td>

                      {/* TARGET ID */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white text-xs bg-black/70 px-2 py-0.5 rounded border border-slate-700">
                            {targetId}
                          </span>
                          {hit.isCanaryHit && (
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-ping" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{hit.timestamp}</div>
                      </td>

                      {/* THREAT CATEGORY */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        {getThreatCategoryBadge(threatCategory, hit.category, hit.isCanaryHit)}
                      </td>

                      {/* STATUS */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        {getStatusBadge(hit)}
                      </td>

                      {/* ATTACKER COMPUTE BURNED */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-blue-300 font-bold font-mono">
                          <Flame className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
                          <span>{computeBurned}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">Exhausted Compute</div>
                      </td>

                      {/* MINED SVU */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-slate-200 font-bold font-mono">
                          <Coins className="w-3.5 h-3.5 text-blue-400" />
                          <span>+{minedSvu.toFixed(1)} SVU</span>
                        </div>
                        <div className="text-[10px] text-slate-400">Vault Tokenized</div>
                      </td>

                      {/* TARGET ROUTE & DOMAIN */}
                      <td className="py-2 px-3 truncate max-w-[280px]">
                        <div className="flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          <span className="text-slate-200 font-bold text-xs">
                            {hit.domain || 'ybl250.online'}
                          </span>
                        </div>
                        <code className="text-[11px] text-blue-300 truncate block" title={hit.path}>
                          {hit.path}
                        </code>
                      </td>

                      {/* ACTION: CHOMP & MINE */}
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        {hit.isTarget ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onChompBot) onChompBot(hit);
                              else onSelectHit(hit);
                            }}
                            className="text-[11px] font-mono px-2.5 py-1 rounded font-bold bg-blue-600/30 hover:bg-blue-600/50 text-slate-100 border border-blue-400/60 flex items-center gap-1 ml-auto transition-transform active:scale-95 cursor-pointer"
                            title="Chomp and Tokenize this Bot into Security Vector Units"
                          >
                            <Coins className="w-3 h-3 text-blue-300" />
                            <span>CHOMP</span>
                          </button>
                        ) : (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectHit(hit);
                            }}
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
                          >
                            LOCK
                          </button>
                        )}
                      </td>
                    </tr>

                    {/* Forensic Details Dropdown (Zero IP Leakage) */}
                    {isExpanded && (
                      <tr className="bg-black border-y border-slate-800">
                        <td colSpan={8} className="p-4 text-[11px] font-mono">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#060c18] p-4 rounded-xl border border-blue-500/30">
                            <div className="space-y-2">
                              <div className="text-blue-400 font-bold flex items-center gap-2">
                                <Eye className="w-4 h-4" />
                                <span>AIRGAPPED FORENSIC SPECIFICATION</span>
                              </div>
                              <div className="space-y-1 text-slate-300">
                                <div><span className="text-slate-500">Target Designation:</span> <strong className="text-white bg-black/70 px-1.5 py-0.5 rounded border border-slate-800">{targetId}</strong></div>
                                <div><span className="text-slate-500">Vector Token ID:</span> <code className="text-slate-200">{hit.vectorTokenId || `TOKEN-VECTOR-${hit.id.slice(-6).toUpperCase()}`}</code></div>
                                <div><span className="text-slate-500">Threat Category:</span> <span className="text-blue-400 font-bold">{threatCategory}</span></div>
                                <div><span className="text-slate-500">Target Ingress Port:</span> <code className="text-blue-300">HTTPS 443 (TLS 1.3)</code></div>
                                <div>
                                  <span className="text-slate-500">Target Domain:</span>{' '}
                                  <strong className="text-blue-400">{hit.domain || 'ybl250.online'}</strong>
                                </div>
                                <div>
                                  <span className="text-slate-500">Client Ingress Node:</span>{' '}
                                  <span className="text-blue-300 font-mono bg-blue-950/60 px-1 rounded border border-blue-700">
                                    [REDACTED_NODE_SECURE]
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500">Observed Fingerprint:</span>{' '}
                                  <span className="text-slate-400 font-mono">
                                    [CLASSIFIED_CRAWLER_FINGERPRINT]
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500">TLS JA4 Isolation:</span>{' '}
                                  <span className="text-slate-200 font-mono">
                                    [JA4_VAULT_ISOLATED]
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <div className="text-slate-200 font-bold flex items-center gap-2">
                                <Coins className="w-4 h-4 text-blue-400" />
                                <span>SOVEREIGN VECTOR VAULT MINT RECORD</span>
                              </div>
                              <pre className="p-3 bg-black rounded-lg border border-slate-800 text-[10px] text-blue-300 overflow-x-auto max-h-56">
{JSON.stringify({
  provenance: "SHA-256 / C2PA v2.0 Multi-Dimensional Vector Token",
  target_id: targetId,
  threat_category: threatCategory,
  threat_status: hit.threatStatus || (hit.tollTriggered ? "INTERCEPTED" : "VAULTED"),
  vector_token_id: hit.vectorTokenId || `TOKEN-VECTOR-${hit.id.slice(-6).toUpperCase()}`,
  mined_svu_yield: `+${minedSvu.toFixed(1)} SVU`,
  attacker_compute_burned: computeBurned,
  vault_reference: hit.vaultReferenceId || "VAULT-SECURE-AIRGAPPED",
  target_domain: hit.domain || "ybl250.online",
  requested_path: hit.path,
  security_isolation: "ZERO_TRUST_AIRGAPPED (Raw IP & JA4 Locked in vault_telemetry.jsonl)"
}, null, 2)}
                              </pre>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
