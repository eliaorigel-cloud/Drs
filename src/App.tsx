import React, { useState, useEffect } from 'react';
import './AxiomApp.css';
import { TelemetryHit } from './types';
import { CyberVectorDefenseGame } from './components/CyberVectorDefenseGame';
import { DynamicProvenanceModal } from './components/DynamicProvenanceModal';
import { AxiomHandBiometricModal } from './components/AxiomHandBiometricModal';
import { AxiomFieldGuideModal } from './components/AxiomFieldGuideModal';
import { VectorizationEngineContainer } from './components/VectorizationEngineContainer';
import { VectorSanitizationDeck } from './components/VectorSanitizationDeck';
import { SeynaChatbot } from './components/SeynaChatbot';
import { CyberArenaMazeTracker } from './components/CyberArenaMazeTracker';
import { SeynaLearningDashboard } from './components/SeynaLearningDashboard';
import { AxiomMediaAndArtworkHub } from './components/AxiomMediaAndArtworkHub';
import { AxiomLogo } from './components/AxiomLogo';
import { RadarCanvas } from './components/RadarCanvas';
import { MetricsBar } from './components/MetricsBar';
import { HitTable } from './components/HitTable';
import { BotExtractionMeter } from './components/BotExtractionMeter';
import { BotRadarConsole } from './components/BotRadarConsole';
import { LivePerimeterMonitor } from './components/LivePerimeterMonitor';
import { GenesisVaultModal } from './components/GenesisVaultModal';
import { ForensicManifestModal } from './components/ForensicManifestModal';
import { RadarCodeModal } from './components/RadarCodeModal';
import { CloudflareDeployModal } from './components/CloudflareDeployModal';
import { AxiomM2mAndEfficiencyDeck } from './components/AxiomM2mAndEfficiencyDeck';
import { BotGuardSOC } from './components/BotGuardSOC';
import { AxiomToolsDrawer, AxiomToolId } from './components/AxiomToolsDrawer';
import { AxiomBlackHoleVault, QuarantineRecord } from './services/AxiomBlackHoleVault';
import { AxiomHandBiometricGate } from './services/axiomHandBiometricGate';

/**
 * AXIOM CYBER DEFENSE — M2M BOT-HUNTING SECURITY GAME
 * Lean, modular game shell with self-contained ST/SVU internal economy
 * and a read-only background Ethereum/Solana BigQuery M2M telemetry feed.
 */
const UI_NAV_STORAGE_KEY = 'axiom_ui_nav_state_v2';

function readPersistedNavState(): {
  viewMode?: string;
  mainTab?: 'COMMAND' | 'RADAR' | 'ARENA';
  activeTab?: 'home' | 'domains' | 'radar' | 'vault' | 'settings';
  selectedHitId?: string | null;
} {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(UI_NAV_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export type LiveViewMode =
  | 'master-dashboard'
  | 'botguard-soc'
  | 'vector'
  | 'sanitization'
  | 'media-vault'
  | 'user'
  | 'game'
  | 'admin';

const VALID_LIVE_VIEWS = new Set<string>([
  'master-dashboard',
  'botguard-soc',
  'vector',
  'sanitization',
  'media-vault',
  'user',
  'game',
  'admin'
]);

const VALID_MAIN_TABS = new Set<string>(['COMMAND', 'RADAR', 'ARENA']);

export default function App() {
  const initialNav = readPersistedNavState();
  const [viewMode, setViewMode] = useState<LiveViewMode>(
    initialNav.viewMode && VALID_LIVE_VIEWS.has(initialNav.viewMode)
      ? (initialNav.viewMode as LiveViewMode)
      : 'master-dashboard'
  );
  const [mainTab, setMainTab] = useState<'COMMAND' | 'RADAR' | 'ARENA'>(
    initialNav.mainTab && VALID_MAIN_TABS.has(initialNav.mainTab) ? initialNav.mainTab : 'ARENA'
  );
  const [activeTab, setActiveTab] = useState<'home' | 'domains' | 'radar' | 'vault' | 'settings'>(
    initialNav.activeTab || 'home'
  );

  // Modals & Bot Hunting Selections
  const [showFullGyroModal, setShowFullGyroModal] = useState(false);
  const [showProvenanceModal, setShowProvenanceModal] = useState(false);
  const [showHandBiometricModal, setShowHandBiometricModal] = useState(false);
  const [showFieldGuideModal, setShowFieldGuideModal] = useState(false);
  const [showBotRadarConsole, setShowBotRadarConsole] = useState(false);
  const [showGenesisVaultModal, setShowGenesisVaultModal] = useState(false);
  const [showForensicManifestModal, setShowForensicManifestModal] = useState(false);
  const [showRadarCodeModal, setShowRadarCodeModal] = useState(false);
  const [showCloudflareDeployModal, setShowCloudflareDeployModal] = useState(false);
  const [toolsDrawerOpen, setToolsDrawerOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<AxiomToolId>('vectorize');
  const [selectedHit, setSelectedHit] = useState<TelemetryHit | null>(null);

  const openToolsDrawer = (tool: AxiomToolId = activeTool) => {
    setActiveTool(tool);
    setToolsDrawerOpen(true);
  };
  const [selectedHitIdPref, setSelectedHitIdPref] = useState<string | null>(initialNav.selectedHitId || null);
  const [syncingLedger, setSyncingLedger] = useState(false);
  const [pollingChainFeed, setPollingChainFeed] = useState(false);
  const [chainFeedMeta, setChainFeedMeta] = useState<{
    totalTargetsSpawned: number;
    lastPollSource: string;
    ethHeight: number | null;
    solSlot: number | null;
  }>({
    totalTargetsSpawned: 0,
    lastPollSource: 'READY',
    ethHeight: null,
    solSlot: null
  });
  const [handLockStatus, setHandLockStatus] = useState(() => AxiomHandBiometricGate.getStoredStatus());

  // Persist active screen, tab, and selected hit across refreshes
  useEffect(() => {
    try {
      window.localStorage.setItem(
        UI_NAV_STORAGE_KEY,
        JSON.stringify({
          viewMode,
          mainTab,
          activeTab,
          selectedHitId: selectedHit?.id ?? selectedHitIdPref ?? null
        })
      );
    } catch {}
  }, [viewMode, mainTab, activeTab, selectedHit, selectedHitIdPref]);

  // --- ASYMMETRIC INGRESS VAULT (BLACK HOLE CORE) ---
  const [stBalance] = useState(() => AxiomBlackHoleVault.getBalances().st);
  const [quarantineLogs, setQuarantineLogs] = useState<QuarantineRecord[]>(() =>
    AxiomBlackHoleVault.getQuarantineLogs()
  );

  // Live incoming telemetry hits & durable SQLite stats from backend
  const [liveHits, setLiveHits] = useState<TelemetryHit[]>([]);
  const [persistedStats, setPersistedStats] = useState<{
    total: number;
    bots: number;
    tolls: number;
    canaries: number;
    tokensMinted: number;
    liveCombinedSvu: number;
    attackerCapitalFrozenUsd: number;
    domainCounts: Record<string, number>;
  }>({
    total: 0,
    bots: 0,
    tolls: 0,
    canaries: 0,
    tokensMinted: 0,
    liveCombinedSvu: 0,
    attackerCapitalFrozenUsd: 0,
    domainCounts: {}
  });
  const [connected, setConnected] = useState(false);
  const [backendTotalSt, setBackendTotalSt] = useState<number>(0);

  // --- PRODUCTION PERIMETER DOMAINS (Counts hydrated from SQLite hit_log) ---
  const productionDomains = [
    { name: 'ybl250.online', type: 'Flagship Master Vault & Audio Ingress', hits: persistedStats.domainCounts['ybl250.online'] ?? 0, status: 'ARMED' },
    { name: 'digitalrealmsciences.online', type: 'Primary Intel Hub & Research Core', hits: persistedStats.domainCounts['digitalrealmsciences.online'] ?? 0, status: 'ARMED' },
    { name: 'yourbestlife250.com', type: 'Corporate Defense Perimeter', hits: persistedStats.domainCounts['yourbestlife250.com'] ?? 0, status: 'ARMED' },
    { name: 'drsdairfna.online', type: 'Federal & Asset Trap Node', hits: persistedStats.domainCounts['drsdairfna.online'] ?? 0, status: 'ARMED' },
    { name: 'federalnationalassets.com', type: 'Commercial Defense Perimeter', hits: persistedStats.domainCounts['federalnationalassets.com'] ?? 0, status: 'ARMED' }
  ];

  const latestTargetHit = liveHits.find((h) => h.isTarget) || liveHits[0];
  const activeTargetBot = latestTargetHit
    ? {
        id: latestTargetHit.targetId || (latestTargetHit.id ? `TARGET-${latestTargetHit.id.slice(-6).toUpperCase()}` : 'AWAITING-INGRESS'),
        motive: latestTargetHit.category === 'ByteDance / Spider' ? 'UNAUTHORIZED_VOCAL_STEM_HARVESTING' : 'AUTOMATED_M2M_PERIMETER_PROBE',
        target: latestTargetHit.path || '/catalog',
        origin: `${latestTargetHit.org || 'Logged Network'} (${latestTargetHit.asn || 'AS0'})`,
        siphoned: Number(latestTargetHit.minedSvu ?? latestTargetHit.requiredSvu ?? 0),
        status: latestTargetHit.disposition || (latestTargetHit.tollTriggered ? 'HTTP 402 VECTOR GATE' : 'LOGGED IN SQLITE')
      }
    : {
        id: 'AWAITING-LIVE-INGRESS',
        motive: 'LISTENING_ON_PERIMETER',
        target: '/',
        origin: 'Perimeter Armed',
        siphoned: 0,
        status: 'STANDBY (LIVE INGRESS)'
      };

  // Sync internal game ST/SVU telemetry + read-only M2M chain feed status
  const syncChainTelemetryStatus = async () => {
    try {
      const res = await fetch('/api/m2m-telemetry/status', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        setChainFeedMeta({
          totalTargetsSpawned: Number(d?.stats?.totalTargetsSpawned ?? d?.totalTargetsSpawned ?? 0),
          lastPollSource: String(d?.stats?.lastSourceMode ?? d?.lastPollSource ?? 'READY'),
          ethHeight: null,
          solSlot: null
        });
      }
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    const syncInternalTotals = async () => {
      try {
        const auditRes = await fetch('/api/v1/audit/treasury', { cache: 'no-store' });
        if (auditRes.ok) {
          const data = await auditRes.json();
          const nextSt = Number(data?.internalTelemetryClaims?.totalSt ?? 0);
          setBackendTotalSt(nextSt);
        }
      } catch {
        // non-blocking
      }
    };

    void syncInternalTotals();
    void syncChainTelemetryStatus();
    const onRefresh = () => {
      void syncInternalTotals();
      void syncChainTelemetryStatus();
    };
    const auditTimer = window.setInterval(() => {
      void syncInternalTotals();
      void syncChainTelemetryStatus();
    }, 15000);
    window.addEventListener('axiom-arcade-updated', onRefresh);
    return () => {
      window.clearInterval(auditTimer);
      window.removeEventListener('axiom-arcade-updated', onRefresh);
    };
  }, []);

  const refreshPersistedTelemetry = async () => {
    try {
      const [hitsRes, statsRes] = await Promise.all([
        fetch('/api/telemetry/hits?limit=150', { cache: 'no-store' }),
        fetch('/api/telemetry/stats', { cache: 'no-store' })
      ]);
      if (hitsRes.ok) {
        const payload = await hitsRes.json();
        if (Array.isArray(payload?.hits)) {
          const ordered = [...payload.hits].reverse();
          setLiveHits((prev) => {
            if (prev.length === 0) return ordered.slice(0, 150);
            const seen = new Set(prev.map((h) => h.id));
            const merged = [...prev, ...ordered.filter((h) => !seen.has(h.id))];
            return merged.slice(0, 150);
          });
          if (selectedHitIdPref) {
            const restored = ordered.find((h: TelemetryHit) => h.id === selectedHitIdPref);
            if (restored) setSelectedHit((curr) => curr || restored);
          }
        }
      }
      if (statsRes.ok) {
        const s = await statsRes.json();
        setPersistedStats({
          total: Number(s?.total ?? 0),
          bots: Number(s?.bots ?? 0),
          tolls: Number(s?.tolls ?? 0),
          canaries: Number(s?.canaries ?? 0),
          tokensMinted: Number(s?.tokensMinted ?? 0),
          liveCombinedSvu: Number(s?.liveCombinedSvu ?? s?.svuBalance ?? 0),
          attackerCapitalFrozenUsd: Number(s?.attackerCapitalFrozenUsd ?? 0),
          domainCounts: s?.domainCounts && typeof s.domainCounts === 'object' ? s.domainCounts : {}
        });
      }
    } catch {
      // non-blocking
    }
  };

  // Hydrate persisted historical hitLog + maintain live SSE connection
  useEffect(() => {
    void refreshPersistedTelemetry();

    let es: EventSource | null = null;
    try {
      es = new EventSource('/stream');
      es.onopen = () => setConnected(true);
      es.onerror = () => setConnected(false);
      es.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.type === 'INIT' && Array.isArray(data.history)) {
            const ordered = [...data.history].reverse();
            setLiveHits((prev) => {
              if (prev.length === 0) return ordered.slice(0, 150);
              const seen = new Set(ordered.map((h: TelemetryHit) => h.id));
              return [...ordered, ...prev.filter((h) => !seen.has(h.id))].slice(0, 150);
            });
          } else if (data.type === 'CHAIN_TICK' && data.stats) {
            setPersistedStats({
              total: Number(data.stats.total ?? 0),
              bots: Number(data.stats.bots ?? 0),
              tolls: Number(data.stats.tolls ?? 0),
              canaries: Number(data.stats.canaries ?? 0),
              tokensMinted: Number(data.stats.tokensMinted ?? 0),
              liveCombinedSvu: Number(data.stats.liveCombinedSvu ?? data.stats.svuBalance ?? 0),
              attackerCapitalFrozenUsd: Number(data.stats.attackerCapitalFrozenUsd ?? 0),
              domainCounts:
                data.stats.domainCounts && typeof data.stats.domainCounts === 'object'
                  ? data.stats.domainCounts
                  : {}
            });
            const liveCombined = Number(data.stats.liveCombinedSvu);
            if (Number.isFinite(liveCombined)) {
              setBackendTotalSt(liveCombined);
            }
          } else if (data.type === 'M2M_INTERACTION') {
            window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
            void refreshPersistedTelemetry();
          } else if (data.type === 'HIT' && data.hit) {
            setLiveHits((prev) => [data.hit, ...prev.filter((h) => h.id !== data.hit.id)].slice(0, 150));
            window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
            void refreshPersistedTelemetry();
            if (data.hit.isTarget) {
              const signature = data.hit.id ? `TARGET-${data.hit.id.slice(-6).toUpperCase()}` : 'CRAWLER-INGRESS';
              const target = data.hit.path || '/stems/master';
              const originAsn = `${data.hit.org || 'Datacenter'} (${data.hit.asn || 'AS0'})`;
              AxiomBlackHoleVault.interceptUnauthorizedProbe(signature, target, originAsn);
              setQuarantineLogs(AxiomBlackHoleVault.getQuarantineLogs());
            }
          }
        } catch {}
      };
    } catch {}

    const telemetryTimer = window.setInterval(() => {
      void refreshPersistedTelemetry();
    }, 10000);

    return () => {
      window.clearInterval(telemetryTimer);
      if (es) es.close();
    };
  }, []);

  // Listen for custom navigation events from SeynaChatbot / FieldGuide
  useEffect(() => {
    const handleAxiomNavigate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ view?: string; tab?: string }>).detail || {};
      const targetView = detail.view;
      const targetTab = detail.tab;

      if (targetTab && VALID_MAIN_TABS.has(targetTab)) {
        setMainTab(targetTab as 'COMMAND' | 'RADAR' | 'ARENA');
      }

      if (!targetView) {
        if (targetTab && VALID_MAIN_TABS.has(targetTab)) {
          setViewMode('master-dashboard');
        }
        return;
      }

      switch (targetView) {
        case 'debtors-jail':
        case 'arena-media':
          setViewMode('master-dashboard');
          setMainTab('ARENA');
          break;
        case 'live-radar':
          setViewMode('master-dashboard');
          setMainTab('RADAR');
          break;
        case 'treasury-overview':
          setViewMode('master-dashboard');
          setMainTab('COMMAND');
          break;
        case 'vault-upload':
        case 'ocr-upload':
        case 'vector-resolution':
        case 'vector':
          setActiveTool('vectorize');
          setToolsDrawerOpen(true);
          break;
        case 'sanitization':
          setActiveTool('sanitization');
          setToolsDrawerOpen(true);
          break;
        case 'media-vault':
          setViewMode('media-vault');
          break;
        default:
          if (VALID_LIVE_VIEWS.has(targetView)) {
            setViewMode(targetView as LiveViewMode);
          }
          break;
      }
    };

    window.addEventListener('axiom-navigate', handleAxiomNavigate);
    return () => window.removeEventListener('axiom-navigate', handleAxiomNavigate);
  }, []);

  // Dynamic Video Context Engine (verified existing assets only)
  const getVideoSource = () => {
    switch (activeTab) {
      case 'domains': return '/assets/axiom-emblem-flagship.mp4';
      case 'radar': return '/assets/video-radar-intercept.mp4';
      case 'vault': return '/assets/axiom-emblem-flagship.mp4';
      case 'settings': return '/assets/axiom-emblem-flagship.mp4';
      case 'home':
      default: return '/assets/axiom-emblem-flagship.mp4';
    }
  };

  const handleTabSelect = (tabName: 'domains' | 'radar' | 'vault' | 'settings') => {
    setActiveTab(activeTab === tabName ? 'home' : tabName);
  };

  // Bot Harvest Action in Arcade Mode (committed directly to internal SQLite game economy)
  const handleSiphonBot = (stAmount = 45, botName = 'Target Crawler', hitId?: string) => {
    void fetch('/api/arcade/chomp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hitId: hitId || `manual_${Date.now()}`,
        botId: botName.toLowerCase().replace(/\s+/g, '_'),
        svuEarned: stAmount,
        scoreEarned: Math.round(stAmount * 10),
        waveNumber: 1
      })
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success) {
          window.dispatchEvent(new CustomEvent('axiom-arcade-updated', { detail: data }));
        }
      })
      .catch(() => {});
  };

  const handleSyncPersistedHits = async () => {
    setSyncingLedger(true);
    try {
      await refreshPersistedTelemetry();
      window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
    } finally {
      setSyncingLedger(false);
    }
  };

  const handlePollChainTelemetryFeed = async () => {
    setPollingChainFeed(true);
    try {
      const res = await fetch('/api/m2m-telemetry/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ windowMinutes: 15, limit: 6 })
      });
      if (res.ok) {
        await Promise.all([syncChainTelemetryStatus(), refreshPersistedTelemetry()]);
        window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
      }
    } finally {
      setPollingChainFeed(false);
    }
  };

  const handleSelectForensicHit = (hit: TelemetryHit | null) => {
    setSelectedHit(hit);
    setSelectedHitIdPref(hit?.id ?? null);
  };

  const totalHitsCount = Math.max(persistedStats.total, liveHits.length);
  const botHitsCount = Math.max(
    persistedStats.bots,
    liveHits.filter((h) => h.isTarget || h.category !== 'Human/Browser').length
  );
  const tollHitsCount = Math.max(persistedStats.tolls, liveHits.filter((h) => h.tollTriggered).length);
  const canaryHitsCount = Math.max(persistedStats.canaries, liveHits.filter((h) => h.isCanaryHit).length);

  return (
    <div className="axiom-root flex flex-col min-h-screen w-full bg-slate-950 overflow-x-hidden font-mono">
      {/* SINGLE-ROW TOP NAVIGATION BAR (MAX 5 TABS + COLLAPSIBLE TOOLS DRAWER) */}
      <header className="w-full bg-slate-950 border-b border-slate-800 px-4 sm:px-6 py-3 shrink-0 flex items-center justify-between gap-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            setViewMode('master-dashboard');
            setMainTab('ARENA');
          }}
          className="text-base font-bold tracking-tight text-white hover:text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Axiom Defense
        </button>

        {/* Zone 2: 5 Concise Single-Line Navigation Tabs */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-5 sm:gap-7 overflow-x-auto text-xs sm:text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => {
              setViewMode('master-dashboard');
              setMainTab('ARENA');
            }}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'master-dashboard' && mainTab === 'ARENA'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100 hover:border-slate-700'
            }`}
          >
            Bot Arena
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('master-dashboard');
              setMainTab('RADAR');
            }}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'master-dashboard' && mainTab === 'RADAR'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100 hover:border-slate-700'
            }`}
          >
            Live Radar
          </button>

          <button
            type="button"
            onClick={() => setViewMode('botguard-soc')}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'botguard-soc'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100 hover:border-slate-700'
            }`}
          >
            BotGuard SOC
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('master-dashboard');
              setMainTab('COMMAND');
            }}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'master-dashboard' && mainTab === 'COMMAND'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100 hover:border-slate-700'
            }`}
          >
            M2M Command
          </button>

          <button
            type="button"
            onClick={() => setViewMode('media-vault')}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              viewMode === 'media-vault'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100 hover:border-slate-700'
            }`}
          >
            Media Vault
          </button>
        </nav>

        {/* Zone 3: Single Primary Action — Collapsible Tools Drawer Toggle */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            aria-expanded={toolsDrawerOpen}
            onClick={() => setToolsDrawerOpen((open) => !open)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
              toolsDrawerOpen
                ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                : 'bg-slate-900 hover:bg-slate-800 text-cyan-200 border-slate-700'
            }`}
          >
            {toolsDrawerOpen ? 'Hide Tools' : 'Tools'}
          </button>
        </div>
      </header>

      {/* QUIET WORKSPACE TELEMETRY TOOLBAR (UNBOXED TABULAR METADATA + FEED ACTION) */}
      <div className="w-full bg-slate-950/90 border-b border-slate-900 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <AxiomLogo
            variant="cyber"
            size="xs"
            onClickCyber={() => setViewMode('media-vault')}
            cyberTitle="Open Media Vault"
          />
          <span>
            Game ST: <strong className="text-cyan-300">{Math.max(stBalance, backendTotalSt).toLocaleString()} ST</strong>
          </span>
          <span aria-hidden="true">&middot;</span>
          <span>
            Extraction: <strong className="text-sky-300">{Number(persistedStats.tokensMinted ?? 0).toLocaleString()} Vectors</strong>
          </span>
          <span aria-hidden="true">&middot;</span>
          <span>
            Yield: <strong className="text-cyan-200">{Number(persistedStats.liveCombinedSvu ?? 0).toLocaleString()} SVU</strong>
          </span>
          <span aria-hidden="true">&middot;</span>
          <span>
            ETH/SOL Feed: <strong className="text-slate-200">{chainFeedMeta.totalTargetsSpawned.toLocaleString()} M2M Targets</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePollChainTelemetryFeed()}
            disabled={pollingChainFeed}
            className="px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-sky-300 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {pollingChainFeed ? 'Polling Feed...' : 'Spawn M2M Targets'}
          </button>
          <button
            type="button"
            onClick={() => openToolsDrawer('ledger-viewer')}
            className="px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            Ledger Viewer
          </button>
        </div>
      </div>

      {/* 1. HUNTER PORTAL (Video-First Single Panel View) */}
      {viewMode === 'user' && (
        <div className="user-portal-shell">
          <div className="video-background-container">
            <video key={activeTab} autoPlay loop muted playsInline className="hero-video">
              <source src={getVideoSource()} type="video/mp4" />
            </video>
            <div className="video-overlay-gradient"></div>
          </div>

          <div className="floating-hud">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setViewMode('master-dashboard')}
                className="px-2.5 py-1 rounded bg-slate-900/90 border border-slate-700 text-[10px] font-mono text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                ← Back to Dashboard
              </button>
              <div className="hud-status">CONTAINMENT GRID // ACTIVE</div>
            </div>
            <div className="hud-vault">
              <button
                onClick={() => setShowBotRadarConsole(true)}
                className="hidden sm:inline-block px-2.5 py-1 text-[10px] font-bold bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-300 rounded cursor-pointer mr-1"
              >
                OPTICAL VIDEO MONITOR
              </button>
              <button
                onClick={() => setShowProvenanceModal(true)}
                className="hidden sm:inline-block px-2.5 py-1 text-[10px] font-bold bg-[#00f0ff]/10 hover:bg-[#00f0ff]/25 border border-[#00f0ff]/40 text-[#00f0ff] rounded cursor-pointer mr-1"
                title="C2PA Dynamic Provenance Injection Console"
              >
                PROVENANCE C2PA
              </button>
              <span className="usd">{Number(persistedStats.liveCombinedSvu ?? 0).toLocaleString()} SVU</span>
              <span className="st">{Math.max(stBalance, backendTotalSt).toLocaleString()} ST</span>
            </div>
          </div>

          <main className="single-panel-container">
            {activeTab === 'home' && (
              <div className="hero-splash-card">
                <h1>AXIOM CYBER DEFENSE</h1>
                <p>Zero-Trust M2M Bot-Hunting Containment Grid</p>
                <button className="cta-launch-game" onClick={() => setViewMode('game')}>
                  ENTER ASTROLABE BOT HUNT →
                </button>
              </div>
            )}

            {activeTab === 'domains' && (
              <div className="dock-panel-card">
                <div className="panel-header">
                  <h3>PRODUCTION DOMAIN SHIELDS</h3>
                  <span className="rate-tag">{totalHitsCount.toLocaleString()} SQLITE HITS</span>
                </div>
                {productionDomains.map((dom) => (
                  <div className="card-row" key={dom.name}>
                    <div>
                      <span className="dom-title">{dom.name}</span>
                      <span className="dom-sub">{dom.type}</span>
                    </div>
                    <span className="badge-active">{dom.hits.toLocaleString()} HITS &bull; {dom.status}</span>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'radar' && (
              <div className="dock-panel-card">
                <div className="panel-header">
                  <h3>LIVE CRAWLER RECON</h3>
                  <span className="live-tag">{connected ? 'SSE LIVE' : 'SQLITE SYNC'}</span>
                </div>
                {liveHits.length === 0 ? (
                  <div className="card-row">
                    <span>Awaiting live ingress telemetry</span>
                    <span className="badge-active">LISTENING</span>
                  </div>
                ) : (
                  liveHits.slice(0, 5).map((h) => (
                    <div key={h.id} className="card-row warn">
                      <span>[{h.asn || h.org || 'DATACENTER_INGRESS'}]</span>
                      <span>{h.path} &bull; {h.disposition || (h.tollTriggered ? '402 GATE' : 'LOGGED')}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'vault' && (
              <div className="dock-panel-card">
                <div className="panel-header">
                  <h3>INTERNAL GAME ECONOMY VAULT</h3>
                  <span className="rate-tag">SELF-CONTAINED ST/SVU</span>
                </div>
                <div className="vault-split">
                  <div>
                    <span className="lbl">VECTOR EXTRACTION YIELD</span>
                    <span className="val">{Number(persistedStats.liveCombinedSvu ?? 0).toLocaleString()} SVU</span>
                  </div>
                  <div>
                    <span className="lbl">SECURITY TOKENS MINTED</span>
                    <span className="val">{Math.max(stBalance, backendTotalSt).toLocaleString()} ST</span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'settings' && (
              <div className="dock-panel-card">
                <div className="panel-header">
                  <h3>SYSTEM PROTOCOLS</h3>
                  <span className="rate-tag">M2M ENGINE</span>
                </div>
                <div className="card-row">
                  <span>Non-Terminating Stream Tarpit</span>
                  <span className="badge-active">ENABLED</span>
                </div>
                <div className="card-row">
                  <span>C2PA Vector Provenance Injection</span>
                  <span className="badge-active">ENFORCED</span>
                </div>
                <div className="card-row">
                  <span>Read-Only ETH/SOL BigQuery Feed</span>
                  <span className="badge-active">{chainFeedMeta.totalTargetsSpawned} TARGETS</span>
                </div>
              </div>
            )}
          </main>

          <nav className="collapsed-bottom-dock">
            <button className={activeTab === 'domains' ? 'active' : ''} onClick={() => handleTabSelect('domains')}>🛡️ Domains</button>
            <button className={activeTab === 'radar' ? 'active' : ''} onClick={() => handleTabSelect('radar')}>🎬 Video Recon</button>
            <button className={activeTab === 'vault' ? 'active' : ''} onClick={() => handleTabSelect('vault')}>💎 Vault</button>
            <button className={activeTab === 'settings' ? 'active' : ''} onClick={() => handleTabSelect('settings')}>⚙️ Settings</button>
          </nav>
        </div>
      )}

      {/* 2. GAME ARENA (Interactive Astrolabe Bot Hunt) */}
      {viewMode === 'game' && (
        <div className="game-arena-shell-full">
          <div className="game-arena-video-background">
            <video autoPlay loop muted playsInline className="game-arena-video">
              <source src="/assets/video-radar-intercept.mp4" type="video/mp4" />
            </video>
            <div className="game-arena-video-overlay"></div>
          </div>

          <div className="game-header-banner">
            <div>
              <h2>ASTROLABE CYBER DEFENSE ARENA</h2>
              <p>Active M2M Ingress Intercept &amp; Vector Extraction Grid</p>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                onClick={() => setViewMode('master-dashboard')}
                className="px-3 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs rounded cursor-pointer"
              >
                ← DASHBOARD
              </button>
              <button
                onClick={() => setShowBotRadarConsole(true)}
                className="px-3 py-1 bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/60 text-cyan-200 font-bold text-xs rounded cursor-pointer"
              >
                🎬 OPTICAL VIDEO MONITOR
              </button>
              <button
                onClick={() => setShowFullGyroModal(true)}
                className="px-3 py-1 bg-[#00f0ff] hover:bg-white text-black font-black text-xs rounded transition-colors cursor-pointer"
              >
                OPEN FULL GYRO HUD
              </button>
              <div className="arena-vault-score">
                <span>{Number(persistedStats.tokensMinted ?? 0).toLocaleString()} VECTORS</span>
                <span className="st-score">{Math.max(stBalance, backendTotalSt).toLocaleString()} ST</span>
              </div>
            </div>
          </div>

          <div className="astrolabe-arena-workspace">
            <div className="bot-telemetry-box">
              <div className="box-title">BOT FORENSIC STRIP &amp; SVU EXTRACTION</div>
              <div className="bot-detail">
                <span className="b-label">TARGET SPIDER:</span>
                <span className="b-val">{activeTargetBot.id}</span>
              </div>
              <div className="bot-detail">
                <span className="b-label">MOTIVE:</span>
                <span className="b-val warn">{activeTargetBot.motive}</span>
              </div>
              <div className="bot-detail">
                <span className="b-label">TARGET PATH:</span>
                <span className="b-val">{activeTargetBot.target}</span>
              </div>
              <div className="bot-detail">
                <span className="b-label">ORIGIN:</span>
                <span className="b-val">{activeTargetBot.origin}</span>
              </div>
              <div className="bot-detail">
                <span className="b-label">STATUS:</span>
                <span className="b-val active">{activeTargetBot.status}</span>
              </div>
              <button className="strip-cash-btn" onClick={() => handleSiphonBot(45, activeTargetBot.id)}>
                ⚡ COMMIT BOT CHOMP (+45 ST TELEMETRY)
              </button>
            </div>

            <div className="interactive-radar-hub">
              <div className="video-radar-viewport">
                <video
                  autoPlay
                  loop
                  muted
                  playsInline
                  src="/assets/axiom-emblem-flagship.mp4"
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#02050b]/90 via-transparent to-[#02050b]/45 pointer-events-none" />
                <div className="absolute top-2.5 left-3 px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-400/50 text-[10px] font-mono font-bold text-cyan-300">
                  LIVE INGRESS VIDEO FEED // {liveHits.length} RECORDS
                </div>
                {liveHits.length === 0 ? (
                  <div className="target-node spider-2">
                    Awaiting live SQLite / M2M crawler targets
                  </div>
                ) : (
                  liveHits.slice(0, 3).map((hit, idx) => {
                    const stVal = Math.max(10, Math.round(Number(hit.minedSvu || hit.requiredSvu || 15)));
                    const label = hit.org || hit.category || hit.ip || 'Ingress Node';
                    const slotCls = idx === 0 ? 'spider-1' : idx === 1 ? 'spider-2' : 'spider-3';
                    return (
                      <button
                        type="button"
                        key={hit.id}
                        className={`target-node ${slotCls}`}
                        onClick={() => {
                          handleSelectForensicHit(hit);
                          handleSiphonBot(stVal, label, hit.id);
                        }}
                      >
                        {label.slice(0, 26)} (+{stVal} ST)
                      </button>
                    );
                  })
                )}
              </div>
              <div className="hub-footer-note">
                CLICK LIVE TARGETS ON VIDEO MONITOR TO RECORD ST TELEMETRY &amp; CONTAIN IN LEDGER
              </div>
            </div>
          </div>

          <button className="exit-game-btn" onClick={() => setViewMode('user')}>
            ← EXIT TO PORTAL
          </button>
        </div>
      )}

      {/* 3. ADMIN DECK (Live SQLite Telemetry, Quarantine Ledger & Hand Gate) */}
      {viewMode === 'admin' && (
        <div className="admin-console-shell flex-1 overflow-y-auto p-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <button
              onClick={() => setViewMode('master-dashboard')}
              className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              ← Back to Dashboard
            </button>
            <button
              onClick={() => void handleSyncPersistedHits()}
              disabled={syncingLedger}
              className="px-3 py-1.5 rounded bg-cyan-950 border border-cyan-500/50 text-xs text-cyan-300 hover:bg-cyan-900 cursor-pointer disabled:opacity-50"
            >
              {syncingLedger ? 'Syncing Live SQLite...' : '🔄 Sync Live Telemetry'}
            </button>
          </div>
          <div className="admin-header">
            <div>
              <h2>SECURITY ENGINEERING CONSOLE &amp; LIVE TELEMETRY</h2>
              <div className="text-[11px] text-slate-400 mt-1">
                Asymmetric Ingress Quarantine &bull; Self-Contained ST/SVU Game Engine
              </div>
            </div>
            <span>{connected ? 'SSE STREAM: LIVE' : 'SQLITE SYNC: ACTIVE'}</span>
          </div>

          <div className="admin-logs-grid">
            <div className="log-block" style={{ gridColumn: '1 / -1' }}>
              <div className="flex items-center justify-between pb-2 border-b border-cyan-500/30 mb-2">
                <h4 className="text-cyan-400 font-mono tracking-wider text-xs flex items-center gap-2 m-0">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping"></span>
                  ASYMMETRIC INGRESS QUARANTINE LEDGER (BLACK HOLE TRAP)
                </h4>
                <span className="text-[10px] font-mono text-slate-400">
                  {quarantineLogs.length} PROBES RECORDED
                </span>
              </div>
              <div className="overflow-x-auto max-h-48 overflow-y-auto">
                <table className="w-full text-[11px] font-mono text-left text-slate-300">
                  <thead>
                    <tr className="border-b border-slate-700 text-slate-400 text-[10px]">
                      <th className="pb-1">TIMESTAMP</th>
                      <th className="pb-1">ATTACKER SIGNATURE</th>
                      <th className="pb-1">TARGET PATH</th>
                      <th className="pb-1">ORIGIN ASN</th>
                      <th className="pb-1">TRAP STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {quarantineLogs.map((log, idx) => (
                      <tr key={idx} className="hover:bg-cyan-950/20">
                        <td className="py-1 text-slate-400">{log.timestamp.slice(11, 19)}</td>
                        <td className="py-1 text-sky-300 font-semibold">{log.signature}</td>
                        <td className="py-1 text-cyan-300">{log.target || '/stems/master'}</td>
                        <td className="py-1 text-slate-400">{log.originAsn || 'AS0'}</td>
                        <td className="py-1">
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-blue-950/80 border border-blue-500/50 text-blue-200">
                            {log.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="log-block">
              <h4>Live SQLite Perimeter Hit Totals</h4>
              <div className="grid grid-cols-2 gap-2 text-xs mt-2">
                <div className="p-2 rounded bg-black/50 border border-slate-800">
                  <div className="text-[10px] text-slate-400">TOTAL EVENTS</div>
                  <div className="text-base font-bold text-cyan-300 tabular-nums">{totalHitsCount.toLocaleString()}</div>
                </div>
                <div className="p-2 rounded bg-black/50 border border-slate-800">
                  <div className="text-[10px] text-slate-400">BOT DETECTIONS</div>
                  <div className="text-base font-bold text-sky-300 tabular-nums">{botHitsCount.toLocaleString()}</div>
                </div>
                <div className="p-2 rounded bg-black/50 border border-slate-800">
                  <div className="text-[10px] text-slate-400">402 TOLL GATES</div>
                  <div className="text-base font-bold text-blue-300 tabular-nums">{tollHitsCount.toLocaleString()}</div>
                </div>
                <div className="p-2 rounded bg-black/50 border border-slate-800">
                  <div className="text-[10px] text-slate-400">VECTOR TOKENS MINTED</div>
                  <div className="text-base font-bold text-white tabular-nums">{persistedStats.tokensMinted.toLocaleString()}</div>
                </div>
              </div>
            </div>

            <div className="log-block">
              <h4>Armed Production Domain Telemetry</h4>
              <ul>
                {productionDomains.map((d) => (
                  <li key={d.name}>
                    <strong>{d.name}</strong> &mdash; {d.hits.toLocaleString()} hits [{d.status}]
                  </li>
                ))}
              </ul>
            </div>

            <div className="log-block" style={{ gridColumn: '1 / -1' }}>
              <div className="flex items-center justify-between pb-2 border-b border-cyan-500/30 mb-2">
                <h4 className="text-cyan-400 font-mono tracking-wider text-xs flex items-center gap-2 m-0">
                  <span className={`w-2 h-2 rounded-full ${handLockStatus.unlocked ? 'bg-cyan-400' : 'bg-blue-400 animate-pulse'}`}></span>
                  UNIVERSAL BUILD &amp; DEPLOYMENT ENFORCER (LIVE HAND OPTICAL GATE)
                </h4>
                <button
                  onClick={() => setShowHandBiometricModal(true)}
                  className="px-2.5 py-1 text-[10px] font-bold bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-300 rounded cursor-pointer"
                >
                  {handLockStatus.unlocked ? 'RE-VALIDATE HAND PROVENANCE' : 'LAUNCH OPTICAL HAND CHALLENGE'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1.5 bg-black/40 p-2.5 rounded border border-slate-800">
                  <div className="text-slate-400 text-[11px]">
                    Status:{' '}
                    <strong className={handLockStatus.unlocked ? 'text-cyan-300' : 'text-sky-300'}>
                      {handLockStatus.unlocked ? 'LIVE_HAND_LOCKED' : 'CHALLENGE_REQUIRED'}
                    </strong>
                  </div>
                  <div className="text-slate-400 text-[11px]">
                    Cryptographic Hash: <span className="text-cyan-300 font-mono text-[10px]">{handLockStatus.hash || 'AWAITING_LIVE_CHALLENGE'}</span>
                  </div>
                </div>
                <div className="bg-black/60 p-2.5 rounded border border-slate-800 font-mono text-[10px] text-slate-300">
                  <div className="text-cyan-400 font-bold mb-1">// LIVE OPTICAL GATE ENFORCEMENT:</div>
                  <code>enforceLiveHandBuildDirective(manifest, camera, meta)</code>
                  <div className="text-slate-400 mt-1">
                    Requires live 21-node optical hand vitality signature before authorizing protected provenance release.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. VECTORIZATION & ORIGIN BEACON ENGINE */}
      {viewMode === 'vector' && (
        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-4">
            <button onClick={() => setViewMode('master-dashboard')} className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer">
              ← Back to Dashboard
            </button>
          </div>
          <VectorizationEngineContainer
            onNavigateView={(v) => {
              if (VALID_LIVE_VIEWS.has(v)) setViewMode(v as LiveViewMode);
            }}
            onOpenFieldGuide={() => setShowFieldGuideModal(true)}
          />
        </div>
      )}

      {/* 5. VECTOR SANITIZATION & HOLDING STREAM */}
      {viewMode === 'sanitization' && (
        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-4">
            <button onClick={() => setViewMode('master-dashboard')} className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer">
              ← Back to Dashboard
            </button>
          </div>
          <VectorSanitizationDeck />
        </div>
      )}

      {/* 6. VIDEOS & ARTWORK HUB */}
      {viewMode === 'media-vault' && (
        <div className="flex-1 overflow-y-auto p-4 bg-slate-950">
          <AxiomMediaAndArtworkHub
            hideDriveArchiver={true}
            onOpenDriveArchiver={() => openToolsDrawer('drive-archiver')}
          />
        </div>
      )}

      {/* 7. BOTGUARD WAF SOC & CANARY PROVENANCE CONSOLE */}
      {viewMode === 'botguard-soc' && (
        <div className="flex-1 p-4 bg-slate-950">
          <BotGuardSOC
            onTelemetryEvent={() => {
              void refreshPersistedTelemetry();
              window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
            }}
          />
        </div>
      )}

      {/* 8. MASTER DASHBOARD (ARENA / RADAR / COMMAND) */}
      {viewMode === 'master-dashboard' && (
        <div className="flex-1 flex flex-col bg-slate-950">
          {mainTab === 'ARENA' && (
            <div className="p-3 sm:p-4 flex flex-col gap-6 bg-slate-950">
              <div className="w-full shrink-0">
                <CyberVectorDefenseGame
                  isOpen={true}
                  embedded={true}
                  onClose={() => setMainTab('COMMAND')}
                  onRewardSvu={(amount) => {
                    setBackendTotalSt((prev) => Number((prev + amount).toFixed(4)));
                    void refreshPersistedTelemetry();
                    window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
                  }}
                />
              </div>
              <div className="w-full shrink-0">
                <CyberArenaMazeTracker
                  hideStackedTools={true}
                  onOpenTool={(tool) => openToolsDrawer(tool)}
                />
              </div>
            </div>
          )}

          {mainTab === 'RADAR' && (
            <div className="flex-1 flex flex-col gap-6 p-4">
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                    LIVE BOT HUNTING RADAR &amp; VECTOR EXTRACTION MATRIX
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void handlePollChainTelemetryFeed()}
                      disabled={pollingChainFeed}
                      className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/60 text-sky-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {pollingChainFeed ? '⚡ POLLING ETH/SOL FEED...' : '⚡ POLL ETH/SOL M2M FEED'}
                    </button>
                    <button
                      onClick={() => void handleSyncPersistedHits()}
                      disabled={syncingLedger}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/60 text-cyan-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {syncingLedger ? 'SYNCING SQLITE...' : '🔄 SYNC TELEMETRY'}
                    </button>
                    <button
                      onClick={() => setShowBotRadarConsole(true)}
                      className="px-3 py-1.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/35 border border-blue-400/60 text-blue-200 text-xs font-bold cursor-pointer"
                    >
                      🎬 OPTICAL VIDEO MONITOR
                    </button>
                  </div>
                </div>

                <MetricsBar
                  total={totalHitsCount}
                  bots={botHitsCount}
                  tolls={tollHitsCount}
                  canaries={canaryHitsCount}
                  tokensMinted={persistedStats.tokensMinted}
                  svuBalance={backendTotalSt}
                  attackerCapitalFrozenUsd={persistedStats.attackerCapitalFrozenUsd}
                  connected={connected}
                  onClear={() => void handleSyncPersistedHits()}
                  onOpenCode={() => setShowRadarCodeModal(true)}
                  onOpenCyberConsole={() => setShowBotRadarConsole(true)}
                  onOpenGenesisVault={() => setShowGenesisVaultModal(true)}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-5 min-h-[380px]">
                  <RadarCanvas
                    hits={liveHits}
                    onSelectHit={(hit) => handleSelectForensicHit(hit)}
                    selectedHitId={selectedHit?.id ?? null}
                  />
                </div>
                <div className="lg:col-span-7 flex flex-col justify-between gap-4">
                  <BotExtractionMeter
                    selectedHit={selectedHit}
                    hits={liveHits}
                    onSelectHit={(hit) => handleSelectForensicHit(hit)}
                  />
                </div>
              </div>

              <HitTable
                hits={liveHits}
                selectedHitId={selectedHit?.id}
                onSelectHit={(hit) => handleSelectForensicHit(hit)}
                onChompBot={(hit) =>
                  handleSiphonBot(
                    Math.max(10, Math.round(Number(hit.minedSvu || hit.requiredSvu || 45))),
                    hit.org || hit.category || 'ScraperNode',
                    hit.id
                  )
                }
              />

              <LivePerimeterMonitor hits={liveHits} defaultOpen={false} />
            </div>
          )}

          {mainTab === 'COMMAND' && (
            <div className="flex-1 flex flex-col gap-6 p-4">
              <AxiomM2mAndEfficiencyDeck
                hideLedgerViewer={true}
                onOpenTool={(tool) => openToolsDrawer(tool)}
              />
              <SeynaLearningDashboard />
            </div>
          )}
        </div>
      )}

      {/* Collapsible Secondary Tools Drawer (Vectorize, Sanitization, Manifest, Edge Snippet, Cloudflare Kit, Drive Archiver, Multi-Hop Router, Ledger Viewer) */}
      <AxiomToolsDrawer
        isOpen={toolsDrawerOpen}
        activeTool={activeTool}
        onSelectTool={(tool) => setActiveTool(tool)}
        onClose={() => setToolsDrawerOpen(false)}
        onOpenProvenanceModal={() => setShowProvenanceModal(true)}
        onOpenGenesisVaultModal={() => setShowGenesisVaultModal(true)}
        onOpenOpticalMonitor={() => setShowBotRadarConsole(true)}
        onOpenFieldGuide={() => setShowFieldGuideModal(true)}
        onOpenHandGate={() => setShowHandBiometricModal(true)}
      />

      {/* Full 60 FPS Gyroscope Astrolabe Defense Engine Modal */}
      <CyberVectorDefenseGame isOpen={showFullGyroModal} onClose={() => setShowFullGyroModal(false)} />

      {/* Dynamic Provenance C2PA Modal */}
      <DynamicProvenanceModal isOpen={showProvenanceModal} onClose={() => setShowProvenanceModal(false)} />

      {/* Axiom Hand Biometric Optical Challenge Modal */}
      <AxiomHandBiometricModal
        isOpen={showHandBiometricModal}
        onClose={() => setShowHandBiometricModal(false)}
        onVerified={() => {
          setHandLockStatus(AxiomHandBiometricGate.getStoredStatus());
        }}
      />

      {/* Axiom Field Guide & Menu Navigator Modal */}
      <AxiomFieldGuideModal
        isOpen={showFieldGuideModal}
        onClose={() => setShowFieldGuideModal(false)}
        onNavigate={(v) => {
          if (v === 'vector') {
            openToolsDrawer('vectorize');
          } else if (v === 'sanitization') {
            openToolsDrawer('sanitization');
          } else if (VALID_LIVE_VIEWS.has(v)) {
            setViewMode(v as LiveViewMode);
          }
        }}
        onOpenHandGate={() => setShowHandBiometricModal(true)}
      />

      {/* Bot Hunting Consoles & Modals */}
      <BotRadarConsole
        isOpen={showBotRadarConsole}
        onClose={() => setShowBotRadarConsole(false)}
        activeTelemetry={selectedHit}
      />
      <GenesisVaultModal isOpen={showGenesisVaultModal} onClose={() => setShowGenesisVaultModal(false)} />
      <ForensicManifestModal isOpen={showForensicManifestModal} onClose={() => setShowForensicManifestModal(false)} />
      <RadarCodeModal isOpen={showRadarCodeModal} onClose={() => setShowRadarCodeModal(false)} />
      <CloudflareDeployModal
        isOpen={showCloudflareDeployModal}
        onClose={() => setShowCloudflareDeployModal(false)}
      />

      {/* Seyna Core Game Intelligence Assistant */}
      <SeynaChatbot />
    </div>
  );
}
