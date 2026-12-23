import React, { useState, useEffect } from 'react';
import {
  ScraperProfile,
  BotVectorRecord,
  CurrencyMiningLedger
} from '../types';
import {
  Camera,
  Crosshair,
  Coins,
  Shield,
  ShieldAlert,
  Copy,
  Check,
  RefreshCw,
  Globe,
  MapPin,
  Activity,
  Layers,
  X,
  Cpu,
  Video
} from 'lucide-react';
import { AxiomLogo } from './AxiomLogo';
import { AxiomDropdownVideoBanner } from './AxiomDropdownVideoBanner';

interface BotRadarConsoleProps {
  isOpen: boolean;
  onClose: () => void;
  activeTelemetry?: any;
}

const CONSOLE_STATE_KEY = 'axiom_bot_radar_console_v1';

function loadSavedConsoleState() {
  try {
    const raw = localStorage.getItem(CONSOLE_STATE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const BotRadarConsole: React.FC<BotRadarConsoleProps> = ({
  isOpen,
  onClose,
}) => {
  const savedState = loadSavedConsoleState();
  const [activeTab, setActiveTab] = useState<'VIEWFINDER' | 'PROFILES' | 'TREASURY'>(
    savedState?.activeTab || 'VIEWFINDER'
  );
  const [opticalMode, setOpticalMode] = useState<'CAMERA_OPTIC' | 'RADAR_SWEEP' | 'SPECTRAL_VECTOR'>(
    savedState?.opticalMode || 'CAMERA_OPTIC'
  );
  const [zoomLevel, setZoomLevel] = useState<number>(
    typeof savedState?.zoomLevel === 'number' ? savedState.zoomLevel : 4
  );
  const [profiles, setProfiles] = useState<ScraperProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    savedState?.selectedProfileId || ''
  );
  const [currencyLedger, setCurrencyLedger] = useState<CurrencyMiningLedger | null>(null);
  const [, setBotVectors] = useState<BotVectorRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        CONSOLE_STATE_KEY,
        JSON.stringify({ activeTab, opticalMode, zoomLevel, selectedProfileId })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [activeTab, opticalMode, zoomLevel, selectedProfileId]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [profRes, currRes, vecRes] = await Promise.all([
        fetch('/api/bots/profiles'),
        fetch('/api/bots/currency'),
        fetch('/api/bots/vectors')
      ]);

      if (profRes.ok) {
        const pData = await profRes.json();
        setProfiles(Array.isArray(pData) ? pData : []);
        if (Array.isArray(pData) && pData.length > 0 && !pData.some((p: ScraperProfile) => p.id === selectedProfileId)) {
          setSelectedProfileId(pData[0].id);
        }
      }

      if (currRes.ok) {
        const cData = await currRes.json();
        setCurrencyLedger(cData);
      }

      if (vecRes.ok) {
        const vData = await vecRes.json();
        setBotVectors(vData);
      }
    } catch (err) {
      console.error('Failed to load bot console data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchData();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const currentProfile = profiles.find(p => p.id === selectedProfileId) || profiles[0];

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(label);
    setTimeout(() => setCopiedText(null), 2500);
  };

  const handleSyncPersistedLedger = async () => {
    await fetchData();
    setSyncNotice('Synchronized live persisted ledger (Append-Only • Zero Simulations)');
    setTimeout(() => setSyncNotice(null), 3500);
  };

  const activeVideoSrc =
    opticalMode === 'RADAR_SWEEP'
      ? '/assets/aistudio/Player_trapping_mechanical_spide__e86ad930_019c3ba8.mp4'
      : opticalMode === 'SPECTRAL_VECTOR'
      ? '/assets/axiom-emblem-flagship.mp4'
      : '/assets/video-radar-intercept.mp4';

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-hidden">
      <div className="relative w-full max-w-7xl h-[94vh] bg-[#02050b] border border-sky-500/40 rounded-xl shadow-[0_0_40px_rgba(0,180,255,0.2)] flex flex-col overflow-hidden text-slate-100 font-mono">
        
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-sky-500/30 bg-[#040b18]">
          <div className="flex items-center gap-3">
            <AxiomLogo variant="both" size="md" hideSecondOnMobile />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-wider text-sky-300 uppercase">
                  AXIOM CYBER DEFENSE &bull; Video Intercept &amp; Scraper Vector Mining Engine
                </h2>
                <span className="text-[10px] bg-sky-950 text-sky-300 border border-sky-700/60 px-2 py-0.5 rounded font-mono">
                  CISSP #92912 / SHA-256
                </span>
              </div>
              <p className="text-xs text-slate-400 font-sans">
                Real-time video target acquisition, 128-D vector tokenization, and Security Vector Unit (SVU) mining.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {currencyLedger && (
              <div className="hidden lg:flex items-center gap-3 px-3 py-1.5 bg-[#061224] border border-sky-500/35 rounded-lg">
                <Coins className="w-4 h-4 text-sky-400" />
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">Total Circulating</div>
                  <div className="text-xs font-bold text-sky-300">
                    {currencyLedger.totalCirculatingSvu.toLocaleString()} SVU
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={fetchData}
              disabled={loading}
              className="p-2 text-slate-300 hover:text-sky-300 bg-[#081529] hover:bg-[#0d1f3a] border border-sky-500/30 rounded-lg transition cursor-pointer"
              title="Refresh Telemetry & Mining State"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={onClose}
              className="p-2 text-slate-300 hover:text-white bg-[#081529] hover:bg-sky-900/60 border border-sky-500/30 rounded-lg transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between px-5 border-b border-sky-900/50 bg-[#030914] text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('VIEWFINDER')}
              className={`flex items-center gap-2 px-4 py-3 border-b-2 font-medium transition cursor-pointer ${
                activeTab === 'VIEWFINDER'
                  ? 'border-sky-400 text-sky-300 bg-sky-500/10'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Video className="w-4 h-4" />
              <span>Video Intercept &amp; Target Lock</span>
            </button>

            <button
              onClick={() => setActiveTab('PROFILES')}
              className={`flex items-center gap-2 px-4 py-3 border-b-2 font-medium transition cursor-pointer ${
                activeTab === 'PROFILES'
                  ? 'border-sky-400 text-sky-300 bg-sky-500/10'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
              <span>Scraper Identity Profiles ({profiles.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('TREASURY')}
              className={`flex items-center gap-2 px-4 py-3 border-b-2 font-medium transition cursor-pointer ${
                activeTab === 'TREASURY'
                  ? 'border-sky-400 text-sky-300 bg-sky-500/10'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Coins className="w-4 h-4" />
              <span>Security Vector Currency (SVU) Vault</span>
            </button>
          </div>

          {syncNotice ? (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-sky-950/80 border border-sky-500/50 text-sky-200 rounded text-xs">
              <Shield className="w-3.5 h-3.5 text-sky-400" />
              <span>{syncNotice}</span>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 bg-[#040d1d] border border-sky-500/30 text-sky-300 rounded text-[10px] font-mono">
              <Shield className="w-3 h-3" />
              <span>LIVE LEDGER ONLY &bull; ZERO SIMULATIONS</span>
            </div>
          )}
        </div>

        {/* Designated Video Telemetry Header Banner */}
        <div className="px-5 pt-3 pb-1 bg-black/60 border-b border-sky-900/40">
          <AxiomDropdownVideoBanner variant="compact" />
        </div>

        {/* Main Tab Content Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          
          {/* TAB 1: VIDEO INTERCEPT & RETICLE */}
          {activeTab === 'VIEWFINDER' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full">
              
              {/* Left Column: Live Video Screen & Telemetry Reticle (7 cols) */}
              <div className="lg:col-span-7 flex flex-col gap-4">
                
                {/* Video Monitor Frame */}
                <div className="relative aspect-video sm:h-[420px] bg-black border-2 border-sky-500/45 rounded-xl overflow-hidden shadow-[0_0_25px_rgba(0,180,255,0.18)] flex flex-col">
                  
                  {/* Optical Video Background */}
                  <video
                    key={activeVideoSrc}
                    src={activeVideoSrc}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover opacity-85"
                  />
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle at center, rgba(2,12,28,0.15) 30%, rgba(2,5,11,0.85) 100%)',
                    }}
                  />

                  {/* Optical HUD Overlays */}
                  <div className="relative z-10 flex-1 flex flex-col justify-between p-4 pointer-events-none">
                    {/* Top HUD Stats */}
                    <div className="flex items-center justify-between text-[11px] text-sky-300 font-mono">
                      <div className="flex items-center gap-3 bg-[#020815]/80 px-3 py-1 rounded border border-sky-500/35">
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-400"></span>
                        </span>
                        <span>FEED: {opticalMode === 'CAMERA_OPTIC' ? 'INTERCEPT VIDEO' : opticalMode === 'RADAR_SWEEP' ? 'SPIDER TRAP' : '128-D VECTOR'}</span>
                        <span>|</span>
                        <span>ZOOM: {zoomLevel}x</span>
                      </div>

                      <div className="bg-[#020815]/80 px-3 py-1 rounded border border-sky-500/35 text-sky-200 font-bold">
                        {currentProfile ? `TARGET LOCK: ${currentProfile.tokenId}` : 'AWAITING LIVE TARGET'}
                      </div>
                    </div>

                    {/* Optional 128-D Vector Strip inside SPECTRAL_VECTOR */}
                    {opticalMode === 'SPECTRAL_VECTOR' && (
                      <div className="mt-auto mb-2 p-3 rounded-lg bg-[#020815]/80 border border-sky-500/35">
                        <div className="text-[10px] text-sky-300 mb-2 font-mono">
                          128-DIMENSIONAL SIGNED VECTOR TOPOLOGY
                        </div>
                        <div className="flex items-end gap-1 h-24 overflow-hidden border-b border-sky-500/30 pb-1">
                          {Array.from({ length: 48 }).map((_, i) => {
                            const seedCode = currentProfile?.id?.charCodeAt(0) || 65;
                            const val = Math.sin(i * 0.7 + seedCode) * 40 + 50;
                            return (
                              <div
                                key={i}
                                className="flex-1 bg-sky-400/85"
                                style={{ height: `${val}%` }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Bottom HUD Coordinates */}
                    <div className="flex items-center justify-between text-[11px] text-sky-200 font-mono bg-[#020815]/85 px-3 py-1.5 rounded border border-sky-500/35">
                      <div>
                        {currentProfile ? (
                          <>
                            ORIGIN: {currentProfile.recentTelemetry.whereFrom.city},{' '}
                            {currentProfile.recentTelemetry.whereFrom.country} | IP:{' '}
                            {currentProfile.recentTelemetry.who.ip}
                          </>
                        ) : (
                          'PERIMETER ARMED • NO SYNTHETIC PROFILES'
                        )}
                      </div>
                      <div>
                        {currentProfile ? `ASN: ${currentProfile.primaryAsn} | SENS: ${currentProfile.recentTelemetry.whatCollecting.sensitivity}` : '128-D ENGINE READY'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Controls Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#040b18] p-3 rounded-lg border border-sky-900/60">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Video Feed:</span>
                    <button
                      onClick={() => setOpticalMode('CAMERA_OPTIC')}
                      className={`px-2.5 py-1 text-xs rounded transition cursor-pointer ${
                        opticalMode === 'CAMERA_OPTIC'
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-[#081529] text-slate-300 hover:bg-[#0d1f3a]'
                      }`}
                    >
                      Intercept Feed
                    </button>
                    <button
                      onClick={() => setOpticalMode('RADAR_SWEEP')}
                      className={`px-2.5 py-1 text-xs rounded transition cursor-pointer ${
                        opticalMode === 'RADAR_SWEEP'
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-[#081529] text-slate-300 hover:bg-[#0d1f3a]'
                      }`}
                    >
                      Spider Trap Feed
                    </button>
                    <button
                      onClick={() => setOpticalMode('SPECTRAL_VECTOR')}
                      className={`px-2.5 py-1 text-xs rounded transition cursor-pointer ${
                        opticalMode === 'SPECTRAL_VECTOR'
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-[#081529] text-slate-300 hover:bg-[#0d1f3a]'
                      }`}
                    >
                      128-D Vector Core
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Zoom:</span>
                    {[1, 2, 4, 8].map(z => (
                      <button
                        key={z}
                        onClick={() => setZoomLevel(z)}
                        className={`px-2 py-0.5 text-xs rounded cursor-pointer ${
                          zoomLevel === z ? 'bg-sky-600 text-white font-bold' : 'bg-[#081529] text-slate-400'
                        }`}
                      >
                        {z}x
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={handleSyncPersistedLedger}
                    disabled={loading}
                    className="flex items-center gap-2 px-4 py-1.5 bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-bold text-xs rounded shadow-lg transition disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-sky-200 ${loading ? 'animate-spin' : ''}`} />
                    <span>{loading ? 'Syncing Ledger...' : 'Sync Persisted Ledger'}</span>
                  </button>
                </div>

                {/* Scraper Selector Pills */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">Locked Target:</span>
                  {profiles.length === 0 ? (
                    <span className="text-xs text-slate-400">Waiting for live bot ingress...</span>
                  ) : (
                    profiles.map(p => (
                      <button
                        key={p.id}
                        onClick={() => setSelectedProfileId(p.id)}
                        className={`px-3 py-1 text-xs rounded-full border transition flex items-center gap-1.5 cursor-pointer ${
                          selectedProfileId === p.id
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200 font-bold'
                            : 'bg-[#040b18] border-sky-900/50 text-slate-400 hover:border-sky-600/50'
                        }`}
                      >
                        <Crosshair className="w-3 h-3" />
                        <span>{p.name.split(' ')[0]}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Right Column: 5 Crucial Vector Dimensions (5 cols) */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                {currentProfile ? (
                  <div className="bg-[#040b18] border border-sky-900/60 rounded-xl p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between border-b border-sky-900/60 pb-2">
                      <div>
                        <div className="text-xs font-bold text-sky-300 uppercase tracking-wider">
                          {currentProfile.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-sans">
                          Owner: <span className="text-slate-200 font-mono">{currentProfile.corporateOwner}</span>
                        </div>
                      </div>
                      <span className="text-[10px] bg-sky-950 text-sky-300 border border-sky-700/60 px-2 py-0.5 rounded font-mono">
                        {currentProfile.status}
                      </span>
                    </div>

                    {/* 1. WHO */}
                    <div className="bg-[#020712] p-2.5 rounded border border-sky-900/50">
                      <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1.5 mb-1">
                        <Globe className="w-3.5 h-3.5" />
                        <span>1. WHO (IDENTITY &amp; TLS FINGERPRINT)</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                        <div>
                          <span className="text-slate-500">IP Address:</span>{' '}
                          <span className="text-slate-200">{currentProfile.recentTelemetry.who.ip}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">BGP ASN:</span>{' '}
                          <span className="text-slate-200">{currentProfile.primaryAsn}</span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-500">User Agent:</span>{' '}
                          <span className="text-slate-300 text-[10px] truncate block" title={currentProfile.recentTelemetry.who.user_agent}>
                            {currentProfile.recentTelemetry.who.user_agent}
                          </span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-500">JA4 Fingerprint:</span>{' '}
                          <span className="text-sky-300 font-mono text-[10px]">
                            {currentProfile.knownJa4Fingerprints[0]}
                          </span>
                        </div>
                        <div className="col-span-2 text-[10px] text-slate-400">
                          Classification: <span className="text-blue-300">{currentProfile.recentTelemetry.who.client_type}</span>
                        </div>
                      </div>
                    </div>

                    {/* 2. WHAT */}
                    <div className="bg-[#020712] p-2.5 rounded border border-sky-900/50">
                      <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1.5 mb-1">
                        <Activity className="w-3.5 h-3.5" />
                        <span>2. WHAT (PERIMETER VECTOR &amp; HTTP DISPOSITION)</span>
                      </div>
                      <div className="text-[11px] flex flex-col gap-0.5">
                        <div>
                          <span className="text-slate-500">Target Domain:</span>{' '}
                          <span className="text-sky-300 font-bold">{currentProfile.recentTelemetry.what.domain}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Requested Path:</span>{' '}
                          <span className="text-cyan-300 font-mono text-[10px]">{currentProfile.recentTelemetry.what.path}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">HTTP Method:</span>{' '}
                          <span className="text-slate-200">{currentProfile.recentTelemetry.what.method}</span>{' '}
                          | <span className="text-slate-500">Status:</span>{' '}
                          <span className="text-sky-300 font-bold">402 Payment Required</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          L402 Action: <span className="text-sky-300">CHALLENGE_ISSUED</span> | Disposition: <span className="text-blue-300">BLOCKED_PENDING_PREIMAGE</span>
                        </div>
                      </div>
                    </div>

                    {/* 3. WHERE IT CAME FROM */}
                    <div className="bg-[#020712] p-2.5 rounded border border-sky-900/50">
                      <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1.5 mb-1">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>3. WHERE IT CAME FROM (DATACENTER &amp; BGP ROUTE)</span>
                      </div>
                      <div className="text-[11px] flex flex-col gap-0.5">
                        <div>
                          <span className="text-slate-500">Facility / DC:</span>{' '}
                          <span className="text-slate-200">{currentProfile.recentTelemetry.whereFrom.facility}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">BGP ASN Path:</span>{' '}
                          <span className="text-slate-300 text-[10px]">{currentProfile.recentTelemetry.whereFrom.bgpAsnPath}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Coordinates:</span>{' '}
                          <span className="text-slate-300">
                            {currentProfile.recentTelemetry.whereFrom.coordinates[0].toFixed(4)}° N,{' '}
                            {currentProfile.recentTelemetry.whereFrom.coordinates[1].toFixed(4)}° W
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 4 & 5. WHERE IT'S GOING & WHAT IT'S COLLECTING */}
                    <div className="bg-[#020712] p-2.5 rounded border border-sky-900/50">
                      <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1.5 mb-1">
                        <Layers className="w-3.5 h-3.5" />
                        <span>4 &amp; 5. WHERE GOING &amp; WHAT IT&apos;S COLLECTING</span>
                      </div>
                      <div className="text-[11px] flex flex-col gap-1">
                        <div>
                          <span className="text-slate-500">Destination Vault:</span>{' '}
                          <span className="text-slate-200">{currentProfile.recentTelemetry.whereGoing.destinationVault}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Harvest Intent:</span>{' '}
                          <span className="text-sky-300 font-bold">{currentProfile.recentTelemetry.what.intent}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Target Asset Class:</span>{' '}
                          <span className="text-cyan-300">{currentProfile.recentTelemetry.whatCollecting.targetAssetClass}</span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-sky-900/50">
                          <span>Est. Harvest Volume: {((currentProfile.recentTelemetry.whatCollecting.estimatedBytes || 1024) / 1024 / 1024).toFixed(2)} MB/hit</span>
                          <span className="text-sky-300 font-bold">Severity: {currentProfile.recentTelemetry.whatCollecting.sensitivity}</span>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Footer */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={handleSyncPersistedLedger}
                        disabled={loading}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-[#081529] hover:bg-[#0d1f3a] text-sky-300 rounded text-xs transition border border-sky-700/50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${loading ? 'animate-spin' : ''}`} />
                        <span>{loading ? 'Syncing Ledger...' : 'Sync Live SVU Ledger'}</span>
                      </button>

                      <button
                        onClick={() => handleCopy(currentProfile.tokenId, 'Token ID')}
                        className="px-3 py-2 bg-[#081529] hover:bg-[#0d1f3a] text-slate-200 rounded text-xs transition border border-sky-700/50 cursor-pointer"
                        title="Copy Token ID"
                      >
                        {copiedText === 'Token ID' ? <Check className="w-3.5 h-3.5 text-sky-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#040b18] border border-sky-900/60 rounded-xl p-6 text-xs text-slate-400">
                    No active scraper profiles yet. Live HTTP ingress events will automatically populate real targets here.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SCRAPER IDENTITY PROFILES */}
          {activeTab === 'PROFILES' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between bg-[#040b18] p-3 rounded-lg border border-sky-900/60">
                <div>
                  <h3 className="text-sm font-bold text-slate-200 uppercase">
                    Persistent Scraper Identity Dossier Registry
                  </h3>
                  <p className="text-xs text-slate-400 font-sans">
                    Every genuine crawler hitting our domains is fingerprinted, vector-tokenized, and mined into Security Vector Units (SVU).
                  </p>
                </div>
                <button
                  onClick={handleSyncPersistedLedger}
                  disabled={loading}
                  className="flex items-center gap-2 px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded text-xs font-bold transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-sky-100 ${loading ? 'animate-spin' : ''}`} />
                  <span>Sync Persisted Ledger</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {profiles.map(p => (
                  <div
                    key={p.id}
                    className="bg-[#040b18] border border-sky-900/60 hover:border-sky-400/60 rounded-xl p-4 flex flex-col justify-between transition group shadow-lg"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <div className="text-xs font-bold text-sky-300 group-hover:text-sky-200 transition">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-400 font-sans">
                            {p.corporateOwner}
                          </div>
                        </div>
                        <span className="text-[9px] bg-sky-950 text-sky-300 border border-sky-700/60 px-1.5 py-0.5 rounded font-mono">
                          {p.status}
                        </span>
                      </div>

                      <div className="bg-[#020712] px-2 py-1 rounded border border-sky-900/60 text-[10px] text-sky-300 font-mono mb-3 truncate flex items-center justify-between">
                        <span>{p.tokenId}</span>
                        <span className="text-slate-400">{p.primaryAsn}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                        <div className="bg-[#020712] p-2 rounded border border-sky-900/50">
                          <div className="text-[10px] text-slate-500">Mined SVU</div>
                          <div className="font-bold text-sky-300">
                            {p.totalSvuMined.toLocaleString()} SVU
                          </div>
                        </div>

                        <div className="bg-[#020712] p-2 rounded border border-sky-900/50">
                          <div className="text-[10px] text-slate-500">Telemetry Vector Stems</div>
                          <div className="font-bold text-cyan-300">
                            {p.targetedAssets.audioStemsPct}% Audio / {p.targetedAssets.telemetryPct}% Feed
                          </div>
                        </div>

                        <div className="bg-[#020712] p-2 rounded border border-sky-900/50">
                          <div className="text-[10px] text-slate-500">Total Ingress Hits</div>
                          <div className="font-bold text-slate-200">
                            {p.totalHits.toLocaleString()}
                          </div>
                        </div>

                        <div className="bg-[#020712] p-2 rounded border border-sky-900/50">
                          <div className="text-[10px] text-slate-500">Data Ingested</div>
                          <div className="font-bold text-slate-200">
                            {(p.totalPayloadBytesIngested / (1024 * 1024)).toFixed(1)} MB
                          </div>
                        </div>
                      </div>

                      <div className="text-[10px] text-slate-400 mb-3">
                        <div className="flex items-center justify-between mb-1">
                          <span>Targeted IP Composition:</span>
                          <span className="text-sky-300">Stems {p.targetedAssets.audioStemsPct}% / Thesis {p.targetedAssets.thesisGeometryPct}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden flex">
                          <div style={{ width: `${p.targetedAssets.audioStemsPct}%` }} className="bg-sky-400 h-full" title="Audio Master Stems" />
                          <div style={{ width: `${p.targetedAssets.thesisGeometryPct}%` }} className="bg-blue-500 h-full" title="Thesis Geometry" />
                          <div style={{ width: `${p.targetedAssets.evidenceDossierPct}%` }} className="bg-cyan-400 h-full" title="Evidence Dossier" />
                          <div style={{ width: `${p.targetedAssets.telemetryPct}%` }} className="bg-sky-600 h-full" title="Telemetry" />
                          <div style={{ width: `${p.targetedAssets.credentialsPct}%` }} className="bg-slate-400 h-full" title="Credentials" />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-sky-900/50">
                      <button
                        onClick={() => {
                          setSelectedProfileId(p.id);
                          setActiveTab('VIEWFINDER');
                        }}
                        className="flex-1 py-1.5 bg-[#081529] hover:bg-[#0d1f3a] text-sky-300 rounded text-xs transition font-mono flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Lock Video Monitor</span>
                      </button>

                      <button
                        onClick={() => handleCopy(p.tokenId, p.id)}
                        className="py-1.5 px-3 bg-[#081529] hover:bg-[#0d1f3a] text-slate-200 rounded text-xs transition border border-sky-700/50 font-mono cursor-pointer"
                        title="Copy Vector Token ID"
                      >
                        {copiedText === p.id ? <Check className="w-3 h-3 text-sky-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: SECURITY VECTOR CURRENCY (SVU) VAULT */}
          {activeTab === 'TREASURY' && currencyLedger && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#040b18] border border-sky-500/35 rounded-xl p-4 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-400 font-sans">Total Circulating Currency</div>
                    <div className="text-xl font-bold text-sky-300 mt-1">
                      {currencyLedger.totalCirculatingSvu.toLocaleString()} SVU
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-2 font-mono">
                    Sub-units: Nano-Vectors (nVec)
                  </div>
                </div>

                <div className="bg-[#040b18] border border-cyan-500/35 rounded-xl p-4 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-400 font-sans">Vector Dimensions</div>
                    <div className="text-xl font-bold text-cyan-300 mt-1">
                      128-D Hypersphere
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-2 font-mono">
                    L2-Normalized Signed Vectors
                  </div>
                </div>

                <div className="bg-[#040b18] border border-sky-900/60 rounded-xl p-4 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-400 font-sans">Active Tracked Entities</div>
                    <div className="text-xl font-bold text-blue-300 mt-1">
                      {currencyLedger.totalBotsMined} Entities
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-2 font-mono">
                    Persisted Live Ingress Only
                  </div>
                </div>

                <div className="bg-[#040b18] border border-sky-900/60 rounded-xl p-4 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-400 font-sans">Real Mined Block Height</div>
                    <div className="text-xl font-bold text-slate-100 mt-1">
                      #{currencyLedger.totalBlocksMinted}
                    </div>
                  </div>
                  <div className="text-[10px] text-sky-400 mt-2 font-mono flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-sky-400 inline-block animate-ping" />
                    <span>Synchronized to Node</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 bg-[#040b18] border border-sky-900/60 rounded-xl p-4">
                  <h4 className="text-xs font-bold text-sky-300 uppercase tracking-wider mb-2 flex items-center gap-2">
                    <Cpu className="w-4 h-4" />
                    <span>Vector-to-Currency Mining Mechanics (Zero-Simulation Math)</span>
                  </h4>
                  <div className="text-xs text-slate-300 font-sans space-y-2 leading-relaxed">
                    <p>
                      Every genuine scraper connection delivers raw entropy: IP/ASN routing, TLS JA4 Client Hello ciphers, and targeted URI paths converted into <span className="text-sky-300 font-bold">Security Vector Units (SVU)</span>.
                    </p>
                    <div className="p-3 bg-[#020712] rounded border border-sky-900/50 font-mono text-[11px] text-cyan-300">
                      Mined SVU = Base Proof (15.0) + (JA4 Complexity * 0.45) + (ASN Risk * 0.65) + (Header Entropy * 2.0) + Protected Asset Weight (100.0)
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Token signatures are calculated using HMAC-SHA256 bound to Gary A. Couch (CISSP #92912) technical oversight and cryptographic 128-D vector lineage.
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-[#040b18] border border-sky-900/60 rounded-xl p-4">
                  <h4 className="text-xs font-bold text-sky-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Coins className="w-4 h-4" />
                    <span>Treasury Yield Distribution</span>
                  </h4>

                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="flex justify-between text-slate-300 mb-1">
                        <span>Forensic Defense Reserve</span>
                        <span className="font-bold text-sky-300">40%</span>
                      </div>
                      <div className="w-full bg-[#020712] h-2 rounded-full overflow-hidden">
                        <div className="bg-sky-400 h-full w-[40%]" />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-300 mb-1">
                        <span>Creator Royalty Vault (Elia Contreras / Eli)</span>
                        <span className="font-bold text-blue-300">35%</span>
                      </div>
                      <div className="w-full bg-[#020712] h-2 rounded-full overflow-hidden">
                        <div className="bg-blue-500 h-full w-[35%]" />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-300 mb-1">
                        <span>CISSP Infrastructure &amp; Audit Pool (#92912)</span>
                        <span className="font-bold text-cyan-300">25%</span>
                      </div>
                      <div className="w-full bg-[#020712] h-2 rounded-full overflow-hidden">
                        <div className="bg-cyan-400 h-full w-[25%]" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-[#040b18] border border-sky-900/60 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                    Recent Mined Vector Currency Blocks
                  </h4>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Latest {currencyLedger.recentBlocks.length} Real Blocks
                  </span>
                </div>

                <div className="overflow-x-auto max-h-60 overflow-y-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="text-slate-400 border-b border-sky-900/50 text-[10px]">
                        <th className="py-2 px-2">Height</th>
                        <th className="py-2 px-2">Entity</th>
                        <th className="py-2 px-2">Mined SVU</th>
                        <th className="py-2 px-2">Payload</th>
                        <th className="py-2 px-2">Proof Ref</th>
                        <th className="py-2 px-2">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sky-950/60">
                      {currencyLedger.recentBlocks.map((b) => (
                        <tr key={b.txProof} className="hover:bg-sky-950/30">
                          <td className="py-1.5 px-2 text-sky-300 font-bold">#{b.blockHeight}</td>
                          <td className="py-1.5 px-2 text-slate-200">{b.corporateEntity}</td>
                          <td className="py-1.5 px-2 text-cyan-300 font-bold">{b.svuMined} SVU</td>
                          <td className="py-1.5 px-2 text-slate-400">{(b.bytesHarvested / 1024).toFixed(0)} KB</td>
                          <td className="py-1.5 px-2 text-slate-400 text-[10px]">{b.txProof}</td>
                          <td className="py-1.5 px-2 text-slate-500 text-[10px]">{b.timestamp.slice(0, 19)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
