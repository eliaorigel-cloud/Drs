import React, { useEffect, useState } from 'react';
import {
  Shield,
  Compass,
  Gamepad2,
  Lock,
  Fingerprint,
  Sparkles,
  X,
  CheckCircle2,
  Cpu,
  Database,
  Film,
  Crosshair,
  Activity
} from 'lucide-react';
import { AXIOM_METALLIC_CYBER_LOGO_SRC } from './AxiomLogo';
import { AxiomBlackHoleVault } from '../services/AxiomBlackHoleVault';

interface AxiomFieldGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (view: string, tab?: string) => void;
  onOpenHandGate: () => void;
}

export const AxiomFieldGuideModal: React.FC<AxiomFieldGuideModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenHandGate
}) => {
  const [backendTotalSt, setBackendTotalSt] = useState<number>(0);
  const [efficiencyPct, setEfficiencyPct] = useState<number>(0);
  const [botsInterdicted, setBotsInterdicted] = useState<number>(0);
  const [totalVectors, setTotalVectors] = useState<number>(0);
  const [chainTargetsSpawned, setChainTargetsSpawned] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) return;
    Promise.all([
      fetch('/api/v1/audit/treasury', { cache: 'no-store' }),
      fetch('/api/telemetry/efficiency', { cache: 'no-store' }),
      fetch('/api/m2m-telemetry/status', { cache: 'no-store' })
    ])
      .then(async ([auditRes, effRes, chainRes]) => {
        if (auditRes.ok) {
          const data = await auditRes.json();
          setBackendTotalSt(Number(data?.internalTelemetryClaims?.totalSt ?? 0));
        }
        if (effRes.ok) {
          const eData = await effRes.json();
          const kpi = eData?.efficiencyKpis;
          const ext = eData?.extractionTotals;
          setEfficiencyPct(Number(kpi?.tollEnforcementEfficiencyPct ?? 0));
          setBotsInterdicted(Number(ext?.totalBotsDetected ?? 0));
          setTotalVectors(Number(ext?.totalVectorsMinted ?? 0));
        }
        if (chainRes.ok) {
          const cData = await chainRes.json();
          setChainTargetsSpawned(Number(cData?.stats?.totalTargetsSpawned ?? cData?.totalTargetsSpawned ?? 0));
        }
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const balances = AxiomBlackHoleVault.getBalances();
  const combinedSt = Math.max(balances.st, backendTotalSt);

  const menuSections = [
    {
      title: '🕸️ LIVE BOT ARENA & ASTROLABE HUNT',
      icon: <Gamepad2 className="w-4 h-4 text-cyan-400" />,
      description: 'Interactive 60 FPS Astrolabe bot-hunting arena & server-room spider defense committing chomps and ST/SVU telemetry to SQLite.',
      actionLabel: 'LAUNCH ASTROLABE ARENA',
      view: 'game',
      features: [
        'Robotic spiders server-room motion video backdrop',
        'Direct crawler chomp & internal ST/SVU reward economy',
        'Full 60 FPS Gyro HUD modal launcher'
      ]
    },
    {
      title: '🛡️ BOTGUARD WAF SOC & CANARY PROVENANCE',
      icon: <Shield className="w-4 h-4 text-sky-400" />,
      description: 'Live WAF triage console with Edge-to-Canary particle topology, automated ASN/mirror rules, and HTTP 402 voucher honeypot traps.',
      actionLabel: 'OPEN BOTGUARD WAF SOC',
      view: 'botguard-soc',
      features: [
        'Real-time SQLite & /stream SSE ingress triage',
        'Watermark & Vectorize downstream API mirror bots with C2PA hashes',
        'Deploy persistent Automated WAF policies with Googlebot AS15169 protection'
      ]
    },
    {
      title: '🧬 ST VECTORIZER & 402 ORIGIN BEACONS',
      icon: <Cpu className="w-4 h-4 text-cyan-400" />,
      description: 'Deterministic 64-D L2-normalized IP asset & Seyna bot telemetry vectorization with Int8 quantization and HTTP 402 beacons.',
      actionLabel: 'OPEN ST VECTORIZER',
      view: 'vector',
      features: [
        'Vectorize audio/video/provenance IP assets into SHA-256 ST packets',
        'Novelty deduplication gate against live crawler telemetry',
        'Emit live HTTP 402 Origin Provenance Beacons'
      ]
    },
    {
      title: '🧹 VECTOR SANITIZATION & HOLDING STREAM',
      icon: <Database className="w-4 h-4 text-sky-400" />,
      description: 'Real-time SQLite sanitization stream stripping raw HTTP ingress from contained jail cells and charting internal ST telemetry.',
      actionLabel: 'OPEN VECTOR SANITIZATION',
      view: 'sanitization',
      features: [
        'Hydrates live jail cells & siphoned crawlers from SQLite',
        'Auto-refreshes on SSE /stream HIT events',
        'Tracks self-contained ST & SVU extraction stream telemetry'
      ]
    },
    {
      title: '🎬 VIDEOS & ARTWORK VAULT',
      icon: <Film className="w-4 h-4 text-blue-400" />,
      description: 'Play all 14 motion defense & spider hunt videos and inspect custom 3D crests, emblems, and verification seals.',
      actionLabel: 'OPEN VIDEOS & ARTWORK',
      view: 'media-vault',
      features: [
        '14 looping high-motion Axiom emblem, shield & server-room spider reels',
        'Custom 3D logos & metallic astrolabe artwork',
        'Interactive theater player & full-resolution lightbox preview'
      ]
    },
    {
      title: '🎯 HUNTER PORTAL (VIDEO HUD)',
      icon: <Crosshair className="w-4 h-4 text-cyan-400" />,
      description: 'Full-bleed motion video HUD showing live domain hit counts, live SSE crawler recon, and internal game vault status.',
      actionLabel: 'OPEN HUNTER PORTAL',
      view: 'user',
      features: [
        'Full-screen motion backdrops per dock tab',
        'Live domain shield hit counts from SQLite hit_log',
        'Instant Optical Bot Radar & C2PA Provenance triggers'
      ]
    },
    {
      title: '🔒 ADMIN DECK (QUARANTINE & HAND GATE)',
      icon: <Lock className="w-4 h-4 text-blue-400" />,
      description: 'Live Asymmetric Ingress Quarantine Ledger, production domain telemetry hit counts, and 21-node Optical Hand Biometric Gate.',
      actionLabel: 'OPEN ADMIN DECK',
      view: 'admin',
      features: [
        'Live Black Hole Quarantine Loop telemetry records',
        'SQLite hit counts across all armed production domains',
        'Optical Hand Biometric Gate verification controls'
      ]
    }
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex items-center justify-center p-3 font-mono text-white select-none">
      <div className="w-full max-w-5xl max-h-[92vh] bg-[#030712] border-2 border-cyan-400/70 rounded-2xl shadow-[0_0_60px_rgba(0,240,255,0.3)] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#050e24] border-b border-cyan-500/40 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg overflow-hidden border border-cyan-400/60 shrink-0">
              <img src={AXIOM_METALLIC_CYBER_LOGO_SRC} alt="Axiom Metallic Logo" className="w-full h-full object-cover" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black uppercase text-cyan-300 tracking-wider flex items-center gap-2">
                <span>AXIOM M2M GAME FIELD GUIDE</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-400/50">
                  {menuSections.length} CORE MODULES
                </span>
              </h2>
              <p className="text-[10px] text-slate-400">
                Self-Contained M2M Bot-Hunting Economy &bull; Read-Only ETH/SOL BigQuery Telemetry Feed
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* LIVE TELEMETRY SUMMARY BANNER */}
          <div className="rounded-xl bg-gradient-to-r from-[#041024] via-slate-900 to-cyan-950/70 border-2 border-cyan-500/60 p-4 shadow-[0_0_25px_rgba(0,200,255,0.2)]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-cyan-500/30">
              <div className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span>LIVE BOT HUNTING EFFICIENCY &amp; INTERNAL ECONOMY TOTALS</span>
              </div>
              <span className="text-[11px] font-bold text-sky-300">
                ZERO EXTERNAL FINANCIAL CLUTTER
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-black/70 border border-sky-500/50 rounded-lg p-3">
                <div className="text-[10px] text-slate-400 uppercase font-bold">BOT HUNTING EFFICIENCY</div>
                <div className="text-xl sm:text-2xl font-black text-sky-300 mt-0.5 tabular-nums">
                  {efficiencyPct.toFixed(1)}% YIELD
                </div>
                <div className="text-[10px] text-sky-200 mt-1 tabular-nums">
                  {botsInterdicted.toLocaleString()} Bots Interdicted &bull; {totalVectors.toLocaleString()} Vectors
                </div>
              </div>

              <div className="bg-black/70 border border-cyan-500/40 rounded-lg p-3">
                <div className="text-[10px] text-slate-400 uppercase font-bold">INTERNAL GAME ST VAULT</div>
                <div className="text-xl font-black text-cyan-300 mt-0.5 tabular-nums">
                  {combinedSt.toLocaleString()} ST
                </div>
                <div className="text-[10px] text-slate-300 mt-1 tabular-nums">
                  Live SQLite Containment &amp; Arena Extraction Ledger
                </div>
              </div>

              <div className="bg-black/70 border border-blue-500/50 rounded-lg p-3">
                <div className="text-[10px] text-slate-400 uppercase font-bold">ETH / SOL BIGQUERY FEED</div>
                <div className="text-xl font-black text-cyan-200 mt-0.5 tabular-nums">
                  {chainTargetsSpawned.toLocaleString()} TARGETS
                </div>
                <div className="text-[10px] text-sky-200 mt-1 tabular-nums">
                  Read-Only Partition-Pruned M2M Gameplay Fuel
                </div>
              </div>
            </div>
          </div>

          {/* Featured Brand Identity Banner */}
          <div className="relative rounded-xl overflow-hidden bg-gradient-to-r from-[#020714] via-[#081a38] to-[#020714] border border-cyan-400/40 p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="w-full sm:w-48 aspect-[16/9] rounded-lg overflow-hidden border border-cyan-400/60 shadow-[0_0_20px_rgba(0,240,255,0.3)] shrink-0">
              <img src={AXIOM_METALLIC_CYBER_LOGO_SRC} alt="Metallic Cyber Logo" className="w-full h-full object-cover" />
            </div>
            <div className="space-y-1 text-xs">
              <div className="text-cyan-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                <span>STREAMLINED M2M SECURITY GAME ARCHITECTURE</span>
              </div>
              <p className="text-slate-300 text-[11px] leading-relaxed">
                Every core bot-hunting arena, WAF SOC console, vector engine, video reel, and artwork asset is wired directly to the self-contained internal ST/SVU economy and read-only Ethereum/Solana M2M telemetry adapter.
              </p>
              <div className="pt-1 flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => { onOpenHandGate(); onClose(); }}
                  className="px-2.5 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Fingerprint className="w-3 h-3" />
                  <span>Verify Live Hand Gate</span>
                </button>
              </div>
            </div>
          </div>

          {/* Menu Sections Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {menuSections.map((section, idx) => (
              <div key={idx} className="bg-[#040813] border border-cyan-500/30 rounded-xl p-4 flex flex-col justify-between space-y-3 hover:border-cyan-400/70 transition-all">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-cyan-300 font-bold text-xs">
                    {section.icon}
                    <span>{section.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{section.description}</p>

                  {section.features && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Live Capabilities:</div>
                      {section.features.map((feat, fIdx) => (
                        <div key={fIdx} className="text-[10px] bg-black/40 px-2 py-1 rounded border border-slate-800 flex items-start gap-1.5 text-slate-300">
                          <CheckCircle2 className="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    onNavigate(section.view);
                    onClose();
                  }}
                  className="w-full py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-300 font-black text-xs uppercase tracking-wider transition-colors cursor-pointer"
                >
                  {section.actionLabel}
                </button>
              </div>
            ))}
          </div>

          {/* Bottom Quick Reference Footer */}
          <div className="bg-[#050b18] border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-cyan-400 animate-spin" />
              <span>All {menuSections.length} live game modules are directly accessible from the header bar and this Field Guide.</span>
            </div>
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs uppercase cursor-pointer"
            >
              RESUME OPERATION
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
