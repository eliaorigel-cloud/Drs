import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Shield,
  Zap,
  Coins,
  Cpu,
  FastForward,
  Clock,
  Volume2,
  VolumeX,
  X,
  Flame,
  Crosshair,
  ChevronLeft,
  ChevronRight,
  Globe,
  DollarSign,
  Eye,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { PlayerArcadeEconomy } from '../types';
import { AxiomLogo } from './AxiomLogo';
import { AxiomDropdownVideoBanner } from './AxiomDropdownVideoBanner';
import { AxiomCinematicEngine, InterfaceEvolutionDirective } from '../services/axiomCinematicEngine';
import { AxiomProductionFiatLedger, VERIFIED_GAME_BILLING_PROFILE } from '../services/AxiomProductionFiatLedger';
import { AxiomBlackHoleVault } from '../services/AxiomBlackHoleVault';

interface CyberVectorDefenseGameProps {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
  playerEconomy?: PlayerArcadeEconomy;
  onRewardSvu?: (amount: number, botsChomped: number) => void;
}

export interface DefenseDomainNode {
  id: string;
  sector: string;
  name: string;
  role: string;
  primaryRoute: string;
  accentColor: string;
  secondaryColor: string;
  metricBadge: string;
}

export const DEFENSE_DOMAINS: DefenseDomainNode[] = [
  {
    id: 'ybl250.online',
    sector: 'SECTOR 01/10',
    name: 'ybl250.online',
    role: 'FLAGSHIP MASTER VAULT & AUDIO ORIGIN',
    primaryRoute: '/stems/master/ybl-session-01.wav',
    accentColor: '#38bdf8',
    secondaryColor: '#e2e8f0',
    metricBadge: 'MASTER AUDIO SECTOR'
  },
  {
    id: 'digitalrealmsciences.online',
    sector: 'SECTOR 02/10',
    name: 'digitalrealmsciences.online',
    role: 'CIVIC RESEARCH & TELEMETRY CORE',
    primaryRoute: '/vectors/drs-core-index.json',
    accentColor: '#60a5fa',
    secondaryColor: '#cbd5e1',
    metricBadge: 'VECTOR CORE NODE'
  },
  {
    id: 'yourbestlife250.com',
    sector: 'SECTOR 03/10',
    name: 'yourbestlife250.com',
    role: 'CREATOR IDENTITY & PROVENANCE',
    primaryRoute: '/catalog/stem-index.json',
    accentColor: '#cbd5e1',
    secondaryColor: '#38bdf8',
    metricBadge: 'CATALOG ORIGIN'
  },
  {
    id: 'eli-music.com',
    sector: 'SECTOR 04/10',
    name: 'eli-music.com',
    role: 'UNRELEASED ACOUSTIC & VOCAL STEMS',
    primaryRoute: '/audio/vocal-stem-04.flac',
    accentColor: '#3b82f6',
    secondaryColor: '#94a3b8',
    metricBadge: 'FLAC STEM PERIMETER'
  },
  {
    id: 'drs-telemetry.net',
    sector: 'SECTOR 05/10',
    name: 'drs-telemetry.net',
    role: 'JA4 FINGERPRINT & NETWORK INGRESS',
    primaryRoute: '/telemetry/ja4-raw-wire.jsonl',
    accentColor: '#00b4ff',
    secondaryColor: '#e2e8f0',
    metricBadge: 'JA4 SENSOR STREAM'
  },
  {
    id: 'axiom-defense.org',
    sector: 'SECTOR 06/10',
    name: 'axiom-defense.org',
    role: 'CISSP #92912 ZERO-TRUST PERIMETER',
    primaryRoute: '/gateway/vector-token-vault',
    accentColor: '#93c5fd',
    secondaryColor: '#3b82f6',
    metricBadge: 'ZERO-TRUST GATEWAY'
  },
  {
    id: 'fnat-trust.org',
    sector: 'SECTOR 07/10',
    name: 'fnat-trust.org',
    role: 'M2M PERIMETER GOVERNANCE NODE',
    primaryRoute: '/governance/m2m-protocol-spec.json',
    accentColor: '#e2e8f0',
    secondaryColor: '#60a5fa',
    metricBadge: 'TRUST GOVERNANCE'
  },
  {
    id: 'ybl-vector-node.com',
    sector: 'SECTOR 08/10',
    name: 'ybl-vector-node.com',
    role: 'HIGH-THROUGHPUT TRAP MATRIX',
    primaryRoute: '/vectors/benchmark-node.json',
    accentColor: '#2563eb',
    secondaryColor: '#cbd5e1',
    metricBadge: 'VECTOR TRAP MATRIX'
  },
  {
    id: 'profecy-records.com',
    sector: 'SECTOR 09/10',
    name: 'profecy-records.com',
    role: 'ISRC & ROYALTY ATTRIBUTION VAULT',
    primaryRoute: '/catalog/gold-crown-ybl250.wav',
    accentColor: '#94a3b8',
    secondaryColor: '#38bdf8',
    metricBadge: 'ISRC AUDIO VAULT'
  },
  {
    id: 'seyna-intelligence.io',
    sector: 'SECTOR 10/10',
    name: 'seyna-intelligence.io',
    role: 'HIGH-DIMENSIONAL HNSW VECTOR MATRIX',
    primaryRoute: '/vectors/genesis-128d-embeddings.bin',
    accentColor: '#60a5fa',
    secondaryColor: '#e2e8f0',
    metricBadge: '128-D HNSW ENGINE'
  }
];

// Real external telemetry filter for the read-only Arena visualizer
const ARENA_EXCLUDED_IP_RE =
  /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|::1|0\.0\.0\.0|localhost|169\.254\.\d{1,3}\.\d{1,3}|198\.51\.100\.\d{1,3}|203\.0\.113\.\d{1,3}|192\.0\.2\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;
const ARENA_EXCLUDED_ID_RE = /^(?:hunter_|m2m_eth_|m2m_sol_|manual_|lane2_beacon_)/i;
const ARENA_EXCLUDED_ASN_RE = /^(?:ETH-BLK-|SOL-SLOT-|ETH-MAINNET-HOP|SOL-MAINNET-HOP|BIGQUERY-M2M-ADAPTER|AS-LOCAL)/i;
const ARENA_EXCLUDED_DOMAIN_RE = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|::1|\[::1\])(?::\d+)?$/i;
const ARENA_EXCLUDED_ACTOR_RE =
  /(?:ETHEREUM-HopBot|SOLANA-HopBot|0xabc12300|AxiomHunterTarget|M2M-EVMHopAgent|M2M-SolanaHopAgent|ETH Multi-Hop Bot|SOL Multi-Hop Bot|Bot Hunter Vector Capture)/i;

function isRealExternalArenaHit(h: any): boolean {
  if (!h || typeof h !== 'object') return false;
  if (h.isRealExternal === false) return false;
  const id = String(h.id || h.event_id || '').trim();
  if (ARENA_EXCLUDED_ID_RE.test(id)) return false;

  const ip = String(h.ip || h.client_ip || h.who?.ip || '').trim().replace(/^::ffff:/i, '');
  if (ip && ip !== '[REDACTED_NODE_SECURE]' && ARENA_EXCLUDED_IP_RE.test(ip)) return false;

  const domain = String(h.domain || h.what?.target_domain || '').trim().split(',')[0].trim().toLowerCase();
  if (domain && ARENA_EXCLUDED_DOMAIN_RE.test(domain)) return false;

  const asn = String(h.asn || h.origin_asn || h.who?.asn || '').trim();
  if (ARENA_EXCLUDED_ASN_RE.test(asn) || /\b(?:ETH-BLK-\d+|SOL-SLOT-\d+)\b/i.test(asn)) return false;

  const actorFields = [h.ua, h.user_agent, h.org, h.origin_org, h.clientType, h.who?.user_agent];
  for (const field of actorFields) {
    if (field && ARENA_EXCLUDED_ACTOR_RE.test(String(field))) return false;
  }
  return true;
}

// Scraper spider bot with full WHY / WHAT / WHERE & Capital Siphon telemetry
interface ScraperSpider {
  id: string;
  type: 'BYTEDANCE' | 'TIKTOK' | 'AWS_HEADLESS' | 'META' | 'OPENAI' | 'GOOGLE_SERP' | 'AMAZON' | 'SPOTIFY';
  name: string;
  asn: string;
  lane: number;           // 0 to 4 (5 perspective rails)
  distance: number;       // 1.0 (far) to 0.12 (reached vault core)
  speed: number;
  legPhase: number;
  // Financial & Siphon Metrics
  startingCapitalUsd: number;
  remainingCapitalUsd: number;
  svuReward: number;
  status: 'CRAWLING' | 'TARPITTED' | 'CHOMPED';
  tarpitRemainingMs: number;
  // Stripped Forensic Metadata (WHY / WHAT / WHERE)
  whyMotive: string;
  whyObjective: string;
  whatEngine: string;
  whatTargetRoute: string;
  whereOrigin: string;
  whereTargetDomain: string;
  ja4: string;
  color: string;
}

interface StrippedBotRecord {
  id: string;
  name: string;
  whyMotive: string;
  whyObjective: string;
  whatEngine: string;
  whatTargetRoute: string;
  ja4: string;
  whereOrigin: string;
  whereTargetDomain: string;
  startingCapitalUsd: number;
  siphonedCapitalUsd: number;
  remainingCapitalUsd: number;
  extractedEnergySvu: number;
  timestamp: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  text?: string;
}

interface LaserBeam {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  alpha: number;
  color: string;
}

export const CyberVectorDefenseGame: React.FC<CyberVectorDefenseGameProps> = ({
  isOpen,
  onClose,
  embedded = false,
  onRewardSvu
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Active Domain State (User can move from domain to domain)
  const [activeDomainIdx, setActiveDomainIdx] = useState<number>(0);
  const [warpFlashAlpha, setWarpFlashAlpha] = useState<number>(0);
  const activeDomain = DEFENSE_DOMAINS[activeDomainIdx];
  const activeDomainRef = useRef<DefenseDomainNode>(DEFENSE_DOMAINS[0]);

  useEffect(() => {
    activeDomainRef.current = DEFENSE_DOMAINS[activeDomainIdx];
  }, [activeDomainIdx]);

  // Game UI State (hydrated strictly from persistent economy API)
  const [score, setScore] = useState<number>(0);
  const [sessionSvuMined, setSessionSvuMined] = useState<number>(0);
  const [sessionCapitalSiphonedUsd, setSessionCapitalSiphonedUsd] = useState<number>(0);
  const [sessionBotsChomped, setSessionBotsChomped] = useState<number>(0);
  const [waveNumber, setWaveNumber] = useState<number>(1);
  const waveNumberRef = useRef<number>(1);
  const [countdown, setCountdown] = useState<number>(8);
  const [isFastForward, setIsFastForward] = useState<boolean>(false);
  const [isTimeSlow, setIsTimeSlow] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [coreCharge, setCoreCharge] = useState<number>(30);
  const [superDischargeReady, setSuperDischargeReady] = useState<boolean>(false);
  const [showGameBriefingVideo, setShowGameBriefingVideo] = useState<boolean>(!embedded);
  const [isFullscreenArena, setIsFullscreenArena] = useState<boolean>(false);
  const [showFloatingHud, setShowFloatingHud] = useState<boolean>(true);
  const [activeCinematicClip, setActiveCinematicClip] = useState<keyof typeof AxiomCinematicEngine.clips>('domeSiphon60Pct');
  const [sessionTelemetry, setSessionTelemetry] = useState<{ latency: number; timestamp: number; action: string }[]>([]);
  const [aiDirective, setAiDirective] = useState<InterfaceEvolutionDirective>({
    layoutMode: 'ANALYTICAL_CONTAINMENT_HUD',
    hologramDensity: 'STANDARD_VECTOR',
    laserColor: 'STABLE_CYAN',
    directive: 'AI adaptation: Baseline telemetry active.'
  });

  const [liveRates, setLiveRates] = useState<{
    window1m: { hitsPerMinute: number; stPerMinute: number; svuPerMinute: number; scorePerMinute: number };
    window1h: { hitsLastHour: number; stLastHour: number; svuLastHour: number; scoreLastHour: number };
    uncappedRunRatePerHour: { hitsPerHour: number; stPerHour: number; svuPerHour: number; scorePerHour: number };
  } | null>(null);
  const [chainPulse, setChainPulse] = useState<{ ethBlock?: number; solSlot?: number } | null>(null);

  const coreChargeRef = useRef<number>(coreCharge);
  const superDischargeReadyRef = useRef<boolean>(superDischargeReady);
  const isFastForwardRef = useRef<boolean>(isFastForward);
  const isTimeSlowRef = useRef<boolean>(isTimeSlow);
  const onRewardSvuRef = useRef<CyberVectorDefenseGameProps['onRewardSvu']>(onRewardSvu);

  useEffect(() => { coreChargeRef.current = coreCharge; }, [coreCharge]);
  useEffect(() => { superDischargeReadyRef.current = superDischargeReady; }, [superDischargeReady]);
  useEffect(() => { isFastForwardRef.current = isFastForward; }, [isFastForward]);
  useEffect(() => { isTimeSlowRef.current = isTimeSlow; }, [isTimeSlow]);
  useEffect(() => { onRewardSvuRef.current = onRewardSvu; }, [onRewardSvu]);

  useEffect(() => {
    waveNumberRef.current = waveNumber;
  }, [waveNumber]);

  const fetchLiveRates = useCallback(async () => {
    try {
      const res = await fetch('/api/telemetry/rates', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setLiveRates(json);
      }
    } catch {
      // non-blocking rate poll
    }
  }, []);

  useEffect(() => {
    let active = true;
    const hydrateEconomy = async () => {
      try {
        const [econRes, statsRes] = await Promise.all([
          fetch('/api/arcade/economy', { cache: 'no-store' }),
          fetch('/api/telemetry/stats', { cache: 'no-store' })
        ]);
        if (!active) return;
        if (econRes.ok) {
          const eco = await econRes.json();
          if (typeof eco.playerScore === 'number') setScore(eco.playerScore);
          if (typeof eco.playerSvuBalance === 'number') setSessionSvuMined(eco.playerSvuBalance);
          if (typeof eco.totalBotsChomped === 'number') setSessionBotsChomped(eco.totalBotsChomped);
          if (typeof eco.highestWave === 'number') setWaveNumber(Math.max(1, eco.highestWave));
        }
        if (statsRes.ok) {
          const st = await statsRes.json();
          if (typeof st?.attackerCapitalFrozenUsd === 'number') {
            setSessionCapitalSiphonedUsd(st.attackerCapitalFrozenUsd);
          }
        }
      } catch {
        // non-blocking economy hydration
      }
    };
    void hydrateEconomy();
    void fetchLiveRates();
    const onArcadeUpdate = () => {
      void fetchLiveRates();
      void hydrateEconomy();
    };
    window.addEventListener('axiom-arcade-updated', onArcadeUpdate);
    window.addEventListener('axiom-v1-updated', onArcadeUpdate);
    const rateInterval = window.setInterval(() => void fetchLiveRates(), 5000);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/stream');
      es.onmessage = (evt) => {
        if (!active) return;
        try {
          const msg = JSON.parse(evt.data);
          if (msg?.type === 'CHAIN_TICK') {
            if (msg.rates) setLiveRates(msg.rates);
            if (typeof msg?.stats?.attackerCapitalFrozenUsd === 'number') {
              setSessionCapitalSiphonedUsd(msg.stats.attackerCapitalFrozenUsd);
            }
            if (msg?.chain) {
              setChainPulse({
                ethBlock: Number(msg.chain?.ethereum?.blockNumber || 0) || undefined,
                solSlot: Number(msg.chain?.solana?.finalizedSlot || 0) || undefined
              });
            }
          } else if (msg?.type === 'HIT' && msg?.hit) {
            void fetchLiveRates();
            if (isRealExternalArenaHit(msg.hit) && typeof mapHitToSpiderRef.current === 'function') {
              const spider = mapHitToSpiderRef.current(msg.hit, spidersRef.current.length);
              if (!spidersRef.current.some((s) => s.id === spider.id) && spidersRef.current.length < 10) {
                spidersRef.current.push(spider);
              }
            }
          } else if (msg?.type === 'FOUR_BUCKET_EVENT') {
            void fetchLiveRates();
          }
        } catch {}
      };
    } catch {}

    return () => {
      active = false;
      if (es) es.close();
      window.clearInterval(rateInterval);
      window.removeEventListener('axiom-arcade-updated', onArcadeUpdate);
      window.removeEventListener('axiom-v1-updated', onArcadeUpdate);
    };
  }, [fetchLiveRates]);

  useEffect(() => {
    if (isOpen && !embedded) {
      setShowGameBriefingVideo(true);
    }
  }, [isOpen, embedded]);

  // Last stripped bot for the WHY / WHAT / WHERE & Capital Siphon Inspector HUD (hydrated strictly from live telemetry)
  const [inspectedBot, setInspectedBot] = useState<StrippedBotRecord | null>(null);

  // Per-domain defense ledger stats
  const [domainStats, setDomainStats] = useState<Record<string, { botsPenniless: number; svuMined: number; cashSiphoned: number }>>({});

  // Hardware circuit control panel state
  const [circuitNodes, setCircuitNodes] = useState([
    { id: 'BUS_A1', label: 'WHY/WHAT STRIPPER', route: '/api/catalog', honeypotActive: true, color: '#38bdf8' },
    { id: 'BUS_B2', label: 'STEM SIPHON GATE', route: '/stems/master', honeypotActive: true, color: '#cbd5e1' },
    { id: 'BUS_C3', label: '100% CASH DRAIN', route: '/api/stream', honeypotActive: true, color: '#60a5fa' },
    { id: 'BUS_D4', label: 'DECEPTIVE 200 EXIT', route: '/v1/scrape', honeypotActive: true, color: '#94a3b8' }
  ]);

  // Game loop internal refs
  const spidersRef = useRef<ScraperSpider[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const laserBeamsRef = useRef<LaserBeam[]>([]);
  const shockwavesRef = useRef<{ x: number; y: number; radius: number; maxRadius: number; color: string; alpha: number }[]>([]);
  const animFrameIdRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());
  const countdownTimerRef = useRef<number>(0);
  const gyroAngleRef = useRef<number>(0);
  const pulsePhaseRef = useRef<number>(0);
  const warpAlphaRef = useRef<number>(0);
  const mapHitToSpiderRef = useRef<((h: any, laneIdx: number) => ScraperSpider) | null>(null);

  // Audio synthesizer helper
  const initAudio = () => {
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        audioCtxRef.current = new AudioCtx();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
  };

  const playSound = useCallback((type: 'LASER' | 'CHOMP' | 'DECEPTIVE_200' | 'EMP' | 'TARPIT' | 'WARP') => {
    if (!soundEnabled) return;
    try {
      initAudio();
      const ctx = audioCtxRef.current;
      if (!ctx) return;

      const now = ctx.currentTime;

      if (type === 'LASER') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(920, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === 'CHOMP') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + 0.22);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.22);
      } else if (type === 'DECEPTIVE_200') {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(523.25, now);
        osc1.frequency.setValueAtTime(783.99, now + 0.1);
        osc2.frequency.setValueAtTime(659.25, now);
        osc2.frequency.setValueAtTime(1046.50, now + 0.1);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.35);
        osc2.stop(now + 0.35);
      } else if (type === 'EMP') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(60, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.4);
        gain.gain.setValueAtTime(0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.5);
      } else if (type === 'TARPIT') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.linearRampToValueAtTime(110, now + 0.25);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (type === 'WARP') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.28);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.3);
      }
    } catch {
      // Ignore audio policy block
    }
  }, [soundEnabled]);

  // Domain Traversal Handler: Move from Domain to Domain
  const handleJumpToDomain = useCallback((newIdx: number) => {
    const normalizedIdx = (newIdx + DEFENSE_DOMAINS.length) % DEFENSE_DOMAINS.length;
    setActiveDomainIdx(normalizedIdx);
    warpAlphaRef.current = 0.85;
    setWarpFlashAlpha(0.85);
    playSound('WARP');

    const targetDom = DEFENSE_DOMAINS[normalizedIdx];
    const canvas = canvasRef.current;
    if (canvas) {
      const dpr = window.devicePixelRatio || 1;
      const cx = (canvas.width / dpr) / 2;
      const cy = (canvas.height / dpr) * 0.45;
      shockwavesRef.current.push({
        x: cx,
        y: cy,
        radius: 15,
        maxRadius: 600,
        color: targetDom.accentColor,
        alpha: 1.0
      });
      particlesRef.current.push({
        x: cx,
        y: cy - 50,
        vx: 0,
        vy: -1.2,
        size: 15,
        color: targetDom.accentColor,
        alpha: 1.0,
        decay: 0.018,
        text: `🌐 WARPED TO ${targetDom.name.toUpperCase()} (${targetDom.sector})`
      });
    }
  }, [playSound]);

  // Keyboard navigation between domains (Left / Right arrows)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        handleJumpToDomain(activeDomainIdx - 1);
      } else if (e.key === 'ArrowRight') {
        handleJumpToDomain(activeDomainIdx + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, activeDomainIdx, handleJumpToDomain]);

  // Map & stream real SQLite/SSE telemetry hits directly into the arena (zero simulated bots)
  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const mapHitToSpider = (h: any, laneIdx: number): ScraperSpider => {
      const ua = String(h?.ua || '').toLowerCase();
      const asn = String(h?.asn || 'AS138699').toUpperCase();
      let type: ScraperSpider['type'] = 'BYTEDANCE';
      let color = '#38bdf8';
      if (ua.includes('google') || asn.includes('AS15169')) { type = 'GOOGLE_SERP'; color = '#00f0ff'; }
      else if (ua.includes('gpt') || ua.includes('openai') || asn.includes('AS8075')) { type = 'OPENAI'; color = '#e2e8f0'; }
      else if (ua.includes('meta') || ua.includes('facebook') || asn.includes('AS32934')) { type = 'META'; color = '#3b82f6'; }
      else if (ua.includes('tiktok')) { type = 'TIKTOK'; color = '#60a5fa'; }
      else if (ua.includes('amazonbot')) { type = 'AMAZON'; color = '#0284c7'; }
      else if (ua.includes('spotify')) { type = 'SPOTIFY'; color = '#0ea5e9'; }
      else if (asn.includes('AS16509') || ua.includes('headless') || ua.includes('python') || ua.includes('curl')) { type = 'AWS_HEADLESS'; color = '#cbd5e1'; }

      const svu = Math.max(15, Number(h?.minedSvu || h?.requiredSvu || 0));
      const burn = Number(h?.attackerComputeBurnedUsd ?? 0);
      return {
        id: `live_${String(h?.id || Date.now())}`,
        type,
        name: String(h?.org || h?.category || `${type} Ingress Node`).slice(0, 38),
        asn,
        lane: laneIdx % 5,
        distance: 0.85 + (laneIdx % 3) * 0.06,
        speed: 0.00024 * (isFastForward ? 2.2 : 1.0) * (isTimeSlow ? 0.35 : 1.0),
        legPhase: (laneIdx * 1.3) % (Math.PI * 2),
        startingCapitalUsd: burn,
        remainingCapitalUsd: burn,
        svuReward: svu,
        status: 'CRAWLING',
        tarpitRemainingMs: 0,
        whyMotive: String(h?.threatCategory || h?.disposition || 'LIVE_INGRESS_CRAWLER'),
        whyObjective: `Live intercept on ${h?.domain || 'ybl250.online'}${h?.path || '/'}`,
        whatEngine: String(h?.ua || 'Autonomous Bot Engine').slice(0, 64),
        whatTargetRoute: String(h?.path || '/catalog'),
        whereOrigin: `${asn} ${h?.org || 'Edge Node'}`,
        whereTargetDomain: String(h?.domain || activeDomainRef.current.name),
        ja4: String(h?.fingerprintJa4 || h?.who?.fingerprint_ja4 || 'live_edge_tls'),
        color
      };
    };

    mapHitToSpiderRef.current = mapHitToSpider;

    const loadLiveHits = () =>
      fetch('/api/telemetry/hits?limit=50&externalOnly=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((payload) => {
          if (!active || !Array.isArray(payload?.hits)) return;
          const externalHits = payload.hits.filter(isRealExternalArenaHit);
          const botHits = externalHits.filter((h: any) => h?.isTarget || h?.tollTriggered).slice(-6);
          const feedHits = botHits.length > 0 ? botHits : externalHits.slice(-4);
          feedHits.forEach((h: any, idx: number) => {
            const sid = `live_${String(h?.id || idx)}`;
            if (!spidersRef.current.some((s) => s.id === sid) && spidersRef.current.length < 8) {
              spidersRef.current.push(mapHitToSpider(h, idx));
            }
          });
          const latest = feedHits[feedHits.length - 1];
          if (latest) {
            const burn = Number(latest?.attackerComputeBurnedUsd ?? 0);
            const svu = Number(latest?.minedSvu || latest?.requiredSvu || 0);
            setInspectedBot((prev) =>
              prev || {
                id: String(latest.id || 'live'),
                name: String(latest.org || latest.category || 'Live Crawler'),
                whyMotive: String(latest.threatCategory || latest.disposition || 'LIVE_EXTERNAL_INTERCEPT'),
                whyObjective: `Recorded external hit on ${latest.domain || 'ybl250.online'}${latest.path || '/'}`,
                whatEngine: String(latest.ua || 'Logged User-Agent').slice(0, 64),
                whatTargetRoute: String(latest.path || '/'),
                ja4: String(latest.fingerprintJa4 || latest.who?.fingerprint_ja4 || 'live_edge_tls'),
                whereOrigin: `${latest.asn || 'AS0'} ${latest.org || 'Edge Node'}`,
                whereTargetDomain: String(latest.domain || 'ybl250.online'),
                startingCapitalUsd: burn,
                siphonedCapitalUsd: burn,
                remainingCapitalUsd: 0,
                extractedEnergySvu: svu,
                timestamp: latest.timestamp ? new Date(latest.timestamp).toLocaleTimeString() : new Date().toLocaleTimeString()
              }
            );
          }
        })
        .catch(() => {});

    void loadLiveHits();

    return () => {
      active = false;
      mapHitToSpiderRef.current = null;
    };
  }, [isOpen, isFastForward, isTimeSlow]);

  // Complete Bot Inspection & Local Visualizer Dispatch (Strictly read-only: zero server write-backs, 1.0x actual logged values)
  const finalizeBotPennilessDispatch = useCallback((spider: ScraperSpider, screenX: number, screenY: number) => {
    spider.remainingCapitalUsd = 0.000;
    spider.status = 'CHOMPED';

    const earnedSvu = Math.round(spider.svuReward * 10) / 10;
    const scoreEarned = Math.round(earnedSvu * 10);
    const siphonedCash = spider.startingCapitalUsd;

    setSessionSvuMined((prev) => Math.round((prev + earnedSvu) * 10) / 10);
    setSessionCapitalSiphonedUsd((prev) => Number((prev + siphonedCash).toFixed(3)));
    setSessionBotsChomped((prev) => prev + 1);
    setScore((prev) => prev + scoreEarned);

    // Cycle live uploaded spider-containment videos locally (read-only visualizer: zero /api/arcade/chomp write-back)
    const siphonClips: Array<keyof typeof AxiomCinematicEngine.clips> = [
      'domeSiphon60Pct',
      'cubeBeamDrain',
      'containmentHeld',
      'attackCore'
    ];
    setActiveCinematicClip((prev) => {
      const idx = siphonClips.indexOf(prev);
      return siphonClips[(idx + 1) % siphonClips.length];
    });

    // Record session reaction telemetry for AI Interface Evolution using real wall-clock delta
    const prevTs = sessionTelemetry[sessionTelemetry.length - 1]?.timestamp || Date.now();
    const realDeltaMs = Math.max(10, Math.min(2000, Date.now() - prevTs));
    const newTelemetry = [...sessionTelemetry, { latency: realDeltaMs, timestamp: Date.now(), action: 'BOT_CHOMP' }].slice(-20);
    setSessionTelemetry(newTelemetry);
    setAiDirective(AxiomCinematicEngine.processAIInterfaceEvolution(newTelemetry));

    // Record per-domain stats
    setDomainStats((prev) => {
      const domKey = spider.whereTargetDomain;
      const existing = prev[domKey] || { botsPenniless: 0, svuMined: 0, cashSiphoned: 0 };
      return {
        ...prev,
        [domKey]: {
          botsPenniless: existing.botsPenniless + 1,
          svuMined: Number((existing.svuMined + earnedSvu).toFixed(1)),
          cashSiphoned: Number((existing.cashSiphoned + siphonedCash).toFixed(3))
        }
      };
    });

    // Update the Forensic Stripping Inspector HUD
    setInspectedBot({
      id: spider.id,
      name: spider.name,
      whyMotive: spider.whyMotive,
      whyObjective: spider.whyObjective,
      whatEngine: spider.whatEngine,
      whatTargetRoute: spider.whatTargetRoute,
      ja4: spider.ja4,
      whereOrigin: spider.whereOrigin,
      whereTargetDomain: spider.whereTargetDomain,
      startingCapitalUsd: spider.startingCapitalUsd,
      siphonedCapitalUsd: spider.startingCapitalUsd,
      remainingCapitalUsd: 0.000,
      extractedEnergySvu: earnedSvu,
      timestamp: new Date().toLocaleTimeString()
    });

    // Visual explosion + Penniless 200 OK toast
    createExplosionParticles(screenX, screenY, spider.color, earnedSvu, spider.startingCapitalUsd);
  }, []);

  // Click / Touch on Canvas
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    const centerX = width / 2;
    const centerY = height * 0.52;

    // Check if clicked near Central Star Gyroscope Core
    const distToCenter = Math.hypot(clickX - centerX, clickY - centerY);
    if (distToCenter < 75) {
      handleCoreTap(centerX, centerY, width, height);
      return;
    }

    // Check if clicked on an active spider
    let clickedSpider: ScraperSpider | null = null;
    let closestDist = Infinity;

    for (const spider of spidersRef.current) {
      if (spider.status === 'CHOMPED') continue;
      const spiderPos = getSpiderScreenPos(spider, width, height);
      const hitRadius = Math.max(32, 65 * (1.1 - spider.distance));
      const dist = Math.hypot(clickX - spiderPos.x, clickY - spiderPos.y);
      if (dist < hitRadius && dist < closestDist) {
        clickedSpider = spider;
        closestDist = dist;
      }
    }

    if (clickedSpider) {
      handleSpiderSiphonAttack(clickedSpider, centerX, centerY, width, height);
    } else {
      laserBeamsRef.current.push({
        startX: centerX,
        startY: centerY,
        targetX: clickX,
        targetY: clickY,
        alpha: 0.9,
        color: activeDomain.accentColor
      });
      playSound('LASER');
    }
  };

  // Tap Central Star Gyroscope
  const handleCoreTap = (centerX: number, centerY: number, width: number, height: number) => {
    playSound('EMP');
    shockwavesRef.current.push({
      x: centerX,
      y: centerY,
      radius: 20,
      maxRadius: 300,
      color: '#cbd5e1',
      alpha: 1.0
    });

    if (coreCharge >= 100) {
      triggerQuantumDischarge(centerX, centerY, width, height);
      return;
    }

    setCoreCharge((prev) => {
      const next = Math.min(100, prev + 20);
      if (next >= 100) {
        setSuperDischargeReady(true);
        playSound('DECEPTIVE_200');
      }
      return next;
    });

    // Tarpit and siphon 50% cash from nearby spiders
    spidersRef.current.forEach((spider) => {
      if (spider.distance < 0.75 && spider.status === 'CRAWLING') {
        spider.status = 'TARPITTED';
        spider.tarpitRemainingMs = 6000;
        spider.speed *= 0.25;
        spider.remainingCapitalUsd = Math.max(0.05, Number((spider.remainingCapitalUsd * 0.5).toFixed(3)));
      }
    });

    particlesRef.current.push({
      x: centerX,
      y: centerY - 45,
      vx: 0,
      vy: -1.2,
      size: 13,
      color: '#e2e8f0',
      alpha: 1,
      decay: 0.02,
      text: '⚡ ASTROLABE SIPHON FIELD CHARGED +20%'
    });
  };

  // Super Quantum Discharge: Siphons 100% of spending capital from ALL active bots and sends them home penniless
  const triggerQuantumDischarge = (centerX: number, centerY: number, width: number, height: number) => {
    playSound('DECEPTIVE_200');
    setCoreCharge(0);
    setSuperDischargeReady(false);

    shockwavesRef.current.push({
      x: centerX,
      y: centerY,
      radius: 10,
      maxRadius: 680,
      color: '#38bdf8',
      alpha: 1.0
    });
    shockwavesRef.current.push({
      x: centerX,
      y: centerY,
      radius: 10,
      maxRadius: 780,
      color: '#e2e8f0',
      alpha: 1.0
    });

    let totalSvuMined = 0;
    let botsHarvested = 0;

    spidersRef.current.forEach((spider) => {
      if (spider.status !== 'CHOMPED') {
        const pos = getSpiderScreenPos(spider, width, height);
        const earnedSvu = Math.round(spider.svuReward * 10) / 10;
        totalSvuMined += earnedSvu;
        botsHarvested += 1;
        finalizeBotPennilessDispatch(spider, pos.x, pos.y);
      }
    });

    if (botsHarvested > 0) {
      if (onRewardSvu) onRewardSvu(totalSvuMined, botsHarvested);

      particlesRef.current.push({
        x: centerX,
        y: centerY - 65,
        vx: 0,
        vy: -1.4,
        size: 16,
        color: '#60a5fa',
        alpha: 1,
        decay: 0.014,
        text: `💸 MASS CAPITAL EXTRACTION! ${botsHarvested} BOTS DRAINED TO $0.000 (+${totalSvuMined.toFixed(1)} SVU)`
      });
    }
  };

  // Siphon Spider: Strips WHY/WHAT/WHERE and drains its spending capital into our SVU energy
  const handleSpiderSiphonAttack = (
    spider: ScraperSpider,
    centerX: number,
    centerY: number,
    width: number,
    height: number
  ) => {
    const spiderPos = getSpiderScreenPos(spider, width, height);

    // Siphon beam from central gyroscope to spider
    laserBeamsRef.current.push({
      startX: centerX,
      startY: centerY,
      targetX: spiderPos.x,
      targetY: spiderPos.y,
      alpha: 1.0,
      color: '#60a5fa'
    });

    playSound('LASER');

    // Siphon 60% of starting capital per tap (2 taps = 100% drained to $0.000)
    const siphonAmount = Number((spider.startingCapitalUsd * 0.6).toFixed(3));
    spider.remainingCapitalUsd = Math.max(0, Number((spider.remainingCapitalUsd - siphonAmount).toFixed(3)));
    spider.status = 'TARPITTED';
    spider.tarpitRemainingMs = 8000;
    spider.speed *= 0.25; // Held in tarpit until cash is 100% extracted

    // Update live inspector immediately so user sees WHY / WHAT / WHERE & Remaining Cash
    setInspectedBot({
      id: spider.id,
      name: spider.name,
      whyMotive: spider.whyMotive,
      whyObjective: spider.whyObjective,
      whatEngine: spider.whatEngine,
      whatTargetRoute: spider.whatTargetRoute,
      ja4: spider.ja4,
      whereOrigin: spider.whereOrigin,
      whereTargetDomain: spider.whereTargetDomain,
      startingCapitalUsd: spider.startingCapitalUsd,
      siphonedCapitalUsd: Number((spider.startingCapitalUsd - spider.remainingCapitalUsd).toFixed(3)),
      remainingCapitalUsd: spider.remainingCapitalUsd,
      extractedEnergySvu: Math.round(spider.svuReward * ((spider.startingCapitalUsd - spider.remainingCapitalUsd) / spider.startingCapitalUsd) * 10) / 10,
      timestamp: new Date().toLocaleTimeString()
    });

    setCoreCharge((prev) => {
      const next = Math.min(100, prev + 8);
      if (next >= 100) setSuperDischargeReady(true);
      return next;
    });

    // Once spending capital hits $0.000, dispatch with actual logged event value (1x, zero streak multiplier)
    if (spider.remainingCapitalUsd <= 0.001) {
      playSound('CHOMP');
      playSound('DECEPTIVE_200');

      const earnedSvu = Math.round(spider.svuReward * 10) / 10;
      finalizeBotPennilessDispatch(spider, spiderPos.x, spiderPos.y);

      if (onRewardSvu) {
        onRewardSvu(earnedSvu, 1);
      }
    } else {
      createSparks(spiderPos.x, spiderPos.y, '#cbd5e1');
      particlesRef.current.push({
        x: spiderPos.x,
        y: spiderPos.y - 20,
        vx: 0,
        vy: -1.0,
        size: 11,
        color: '#e2e8f0',
        alpha: 1.0,
        decay: 0.025,
        text: `SIPHONING CASH... $${spider.remainingCapitalUsd.toFixed(3)} LEFT`
      });
      playSound('TARPIT');
    }
  };

  // Deterministic particles generator
  const createExplosionParticles = (x: number, y: number, color: string, svu: number, drainedUsd: number) => {
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const speed = 2.0 + (i % 5) * 0.85;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + (i % 4),
        color: i % 2 === 0 ? '#e2e8f0' : color,
        alpha: 1.0,
        decay: 0.02 + (i % 3) * 0.008
      });
    }

    // Floating SVU spending energy minted text
    particlesRef.current.push({
      x,
      y: y - 10,
      vx: 0,
      vy: -1.3,
      size: 14,
      color: '#e2e8f0',
      alpha: 1.0,
      decay: 0.014,
      text: `⚡ +${svu.toFixed(1)} SVU ENERGY ($${drainedUsd.toFixed(2)} SIPHONED)`
    });

    // Deceptive HTTP 200 OK Penniless Exit text
    particlesRef.current.push({
      x,
      y: y - 30,
      vx: 0,
      vy: -1.0,
      size: 11,
      color: '#38bdf8',
      alpha: 1.0,
      decay: 0.012,
      text: '200 OK (TASK FINISHED) • SENT HOME WITH $0.000 CASH'
    });
  };

  const createSparks = (x: number, y: number, color: string) => {
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const speed = 1.4 + (i % 3) * 0.7;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.5 + (i % 2),
        color,
        alpha: 1.0,
        decay: 0.04
      });
    }
  };

  const getSpiderScreenPos = (spider: ScraperSpider, width: number, height: number) => {
    const vanishX = width / 2;
    const vanishY = height * 0.28;
    const targetX = width * (0.18 + spider.lane * 0.16);
    const targetY = height * 0.88;

    const t = 1.0 - spider.distance;
    const x = vanishX + (targetX - vanishX) * t;
    const y = vanishY + (targetY - vanishY) * t;
    return { x, y };
  };

  // Main Canvas Render Loop (stable refs so UI state updates never reset animations)
  useEffect(() => {
    if (!isOpen) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isRunning = true;
    lastTimeRef.current = performance.now();

    const resizeCanvas = () => {
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    const resizeObs = new ResizeObserver(() => resizeCanvas());
    if (canvas.parentElement) resizeObs.observe(canvas.parentElement);

    const render = (time: number) => {
      if (!isRunning) return;

      const dt = Math.max(0, Math.min(100, time - lastTimeRef.current));
      lastTimeRef.current = time;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      if (width <= 0 || height <= 0) {
        animFrameIdRef.current = requestAnimationFrame(render);
        return;
      }
      const dom = activeDomainRef.current;

      gyroAngleRef.current += 0.02 * (isFastForwardRef.current ? 2 : 1);
      pulsePhaseRef.current += 0.03;

      if (warpAlphaRef.current > 0) {
        warpAlphaRef.current = Math.max(0, warpAlphaRef.current - 0.04);
      }

      // Live SQLite/SSE telemetry sync countdown ticker (zero simulated spawning)
      countdownTimerRef.current += dt;
      if (countdownTimerRef.current >= 1000) {
        countdownTimerRef.current = 0;
        setCountdown((prev) => (prev <= 1 ? 8 : prev - 1));
      }

      // ----------------------------------------------------
      // DRAW BACKGROUND: 3D Server Corridor with Active Domain Theme
      // ----------------------------------------------------
      ctx.fillStyle = '#04070b';
      ctx.fillRect(0, 0, width, height);

      const vanishX = width / 2;
      const vanishY = height * 0.28;

      // Domain Radial Nebula Backdrop
      const nebulaGrad = ctx.createRadialGradient(vanishX, vanishY, 10, vanishX, vanishY, width * 0.55);
      nebulaGrad.addColorStop(0, `${dom.accentColor}22`);
      nebulaGrad.addColorStop(1, 'rgba(4, 7, 11, 0)');
      ctx.fillStyle = nebulaGrad;
      ctx.fillRect(0, 0, width, height);

      const rackWidth = width * 0.15;

      // Left Server Racks
      const leftGrad = ctx.createLinearGradient(0, 0, rackWidth, 0);
      leftGrad.addColorStop(0, '#030508');
      leftGrad.addColorStop(1, '#081018');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, rackWidth, height);

      // Right Server Racks
      const rightGrad = ctx.createLinearGradient(width - rackWidth, 0, width, 0);
      rightGrad.addColorStop(0, '#081018');
      rightGrad.addColorStop(1, '#030508');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(width - rackWidth, 0, rackWidth, height);

      // Server LED blinkers tinted with domain color
      ctx.fillStyle = dom.accentColor;
      for (let y = 30; y < height - 30; y += 42) {
        if (Math.sin(pulsePhaseRef.current + y) > 0.15) {
          ctx.fillRect(14, y, 5, 3);
          ctx.fillRect(24, y, 5, 3);
          ctx.fillRect(width - 24, y, 5, 3);
        }
      }

      // Active Domain Holographic Arch Banner at Vanishing Point
      ctx.save();
      ctx.font = 'bold 12px monospace';
      ctx.fillStyle = dom.accentColor;
      ctx.textAlign = 'center';
      ctx.fillText(`🌐 ACTIVE PERIMETER: ${dom.name.toUpperCase()} [${dom.sector}]`, vanishX, vanishY - 34);
      ctx.font = '10px monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`PROTECTED ASSET: ${dom.primaryRoute} • ${dom.metricBadge}`, vanishX, vanishY - 18);
      ctx.restore();

      // Floor grid rays
      ctx.strokeStyle = `${dom.accentColor}33`;
      ctx.lineWidth = 1.2;

      for (let lane = 0; lane < 5; lane++) {
        const bottomX = width * (0.18 + lane * 0.16);
        ctx.beginPath();
        ctx.moveTo(vanishX, vanishY);
        ctx.lineTo(bottomX, height);
        ctx.stroke();

        const pulseOffset = (pulsePhaseRef.current * 0.5 + lane * 0.2) % 1.0;
        const packetX = vanishX + (bottomX - vanishX) * pulseOffset;
        const packetY = vanishY + (height - vanishY) * pulseOffset;

        ctx.fillStyle = lane % 2 === 0 ? dom.accentColor : '#cbd5e1';
        ctx.beginPath();
        ctx.arc(packetX, packetY, 2.5 * pulseOffset + 1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Horizontal floor distance bars
      for (let d = 0.2; d <= 1.0; d += 0.18) {
        const barY = vanishY + (height - vanishY) * d;
        const leftX = vanishX + (width * 0.18 - vanishX) * d;
        const rightX = vanishX + (width * 0.82 - vanishX) * d;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
        ctx.beginPath();
        ctx.moveTo(leftX, barY);
        ctx.lineTo(rightX, barY);
        ctx.stroke();
      }

      // ----------------------------------------------------
      // DRAW SPIDERS: Mechanical Crawler Robots + Live Cash Drain
      // ----------------------------------------------------
      for (let i = spidersRef.current.length - 1; i >= 0; i--) {
        const spider = spidersRef.current[i];

        if (spider.status === 'CHOMPED') {
          spidersRef.current.splice(i, 1);
          continue;
        }

        const speedMult = (isFastForwardRef.current ? 2.2 : 1.0) * (isTimeSlowRef.current ? 0.35 : 1.0);
        spider.distance -= spider.speed * speedMult * dt;
        spider.legPhase += 0.12 * (spider.status === 'TARPITTED' ? 0.3 : 1.0);

        // Passive tarpit capital siphon while detained
        if (spider.status === 'TARPITTED') {
          spider.remainingCapitalUsd = Math.max(0, Number((spider.remainingCapitalUsd - 0.00018 * dt).toFixed(4)));
          if (spider.remainingCapitalUsd <= 0.001) {
            const pos = getSpiderScreenPos(spider, width, height);
            playSound('DECEPTIVE_200');
            finalizeBotPennilessDispatch(spider, pos.x, pos.y);
            if (onRewardSvuRef.current) onRewardSvuRef.current(spider.svuReward, 1);
            continue;
          }
        }

        // If spider reaches the honeypot perimeter gate, auto-trap using actual logged event value (1.0x)
        if (spider.distance <= 0.15) {
          const pos = getSpiderScreenPos(spider, width, height);
          playSound('CHOMP');
          finalizeBotPennilessDispatch(spider, pos.x, pos.y);
          if (onRewardSvuRef.current) onRewardSvuRef.current(spider.svuReward, 1);
          continue;
        }

        const pos = getSpiderScreenPos(spider, width, height);
        const scale = 0.42 + (1.0 - spider.distance) * 0.85;
        const spiderRadius = 14 * scale;

        ctx.save();
        ctx.translate(pos.x, pos.y);

        // Siphon Vortex Aura when tarpitted
        if (spider.status === 'TARPITTED') {
          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, spiderRadius * 1.7, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = 'rgba(96, 165, 250, 0.18)';
          ctx.beginPath();
          ctx.arc(0, 0, spiderRadius * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // 6 Articulated Mechanical Legs
        ctx.strokeStyle = spider.color;
        ctx.lineWidth = Math.max(1, 2 * scale);

        for (let legIdx = 0; legIdx < 6; legIdx++) {
          const side = legIdx < 3 ? -1 : 1;
          const legRow = legIdx % 3;
          const legOffset = Math.sin(spider.legPhase + legIdx * 1.1) * 6 * scale;

          const startX = side * spiderRadius * 0.6;
          const startY = (legRow - 1) * spiderRadius * 0.5;
          const jointX = side * (spiderRadius * 1.4 + legOffset);
          const jointY = startY - 4 * scale;
          const footX = side * (spiderRadius * 2.2 + legOffset * 1.2);
          const footY = startY + 8 * scale;

          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.lineTo(jointX, jointY);
          ctx.lineTo(footX, footY);
          ctx.stroke();

          ctx.fillStyle = '#fff';
          ctx.fillRect(footX - 1, footY - 1, 2, 2);
        }

        // Spider Main Body
        ctx.fillStyle = '#050b16';
        ctx.beginPath();
        ctx.ellipse(0, 0, spiderRadius, spiderRadius * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = spider.color;
        ctx.lineWidth = 2 * scale;
        ctx.stroke();

        // Spider Head
        ctx.fillStyle = '#030710';
        ctx.beginPath();
        ctx.arc(0, -spiderRadius * 0.65, spiderRadius * 0.45, 0, Math.PI * 2);
        ctx.fill();

        // Scanner Eye
        ctx.fillStyle = spider.status === 'TARPITTED' ? '#e2e8f0' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, -spiderRadius * 0.7, 3 * scale, 0, Math.PI * 2);
        ctx.fill();

        // Silver Capital Reservoir Backpack on Spider
        ctx.fillStyle = 'rgba(203, 213, 225, 0.9)';
        ctx.fillRect(-4 * scale, -2 * scale, 8 * scale, 5 * scale);

        // Operating Capital Cash Bar above spider
        const barWidth = 44 * scale;
        const barHeight = 4.5 * scale;
        const cashPercent = Math.max(0, spider.remainingCapitalUsd / spider.startingCapitalUsd);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.fillRect(-barWidth / 2, -spiderRadius * 1.45, barWidth, barHeight);

        ctx.fillStyle = cashPercent > 0.4 ? '#38bdf8' : '#cbd5e1';
        ctx.fillRect(-barWidth / 2, -spiderRadius * 1.45, barWidth * cashPercent, barHeight);

        // Spider Label: Name + Remaining Spending Cash
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(9, Math.floor(10 * scale))}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`${spider.name} [$${spider.remainingCapitalUsd.toFixed(2)} USD]`, 0, -spiderRadius * 1.75);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = `${Math.max(8, Math.floor(8.5 * scale))}px monospace`;
        ctx.fillText(`WHY: ${spider.whyMotive.slice(0, 22)}`, 0, -spiderRadius * 2.25);

        ctx.restore();
      }

      // ----------------------------------------------------
      // DRAW CENTRAL STAR GYROSCOPE
      // ----------------------------------------------------
      const centerX = width / 2;
      const centerY = height * 0.52;

      ctx.save();
      ctx.translate(centerX, centerY);

      const coreGrad = ctx.createRadialGradient(0, 0, 15, 0, 0, 95);
      coreGrad.addColorStop(0, superDischargeReadyRef.current ? 'rgba(226, 232, 240, 0.45)' : `${dom.accentColor}38`);
      coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 95, 0, Math.PI * 2);
      ctx.fill();

      // Ring 1
      ctx.strokeStyle = superDischargeReadyRef.current ? '#e2e8f0' : dom.accentColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 68, 38, gyroAngleRef.current, 0, Math.PI * 2);
      ctx.stroke();

      // Ring 2 (Metallic Silver)
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 64, 34, -gyroAngleRef.current * 1.3, 0, Math.PI * 2);
      ctx.stroke();

      // Ring 3
      ctx.strokeStyle = dom.secondaryColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 56, 26, gyroAngleRef.current * 0.7, 0, Math.PI * 2);
      ctx.stroke();

      // Center Medallion Plate
      ctx.fillStyle = '#040812';
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Rotating 8-Pointed Astrolabe Star (Chrome Silver & Ice Blue)
      ctx.save();
      ctx.rotate(gyroAngleRef.current * 0.5);
      ctx.fillStyle = superDischargeReadyRef.current ? '#ffffff' : '#cbd5e1';
      ctx.beginPath();
      for (let s = 0; s < 8; s++) {
        const angle = (s * Math.PI) / 4;
        const rOuter = 24;
        const rInner = 10;
        const xOuter = Math.cos(angle) * rOuter;
        const yOuter = Math.sin(angle) * rOuter;
        const xInner = Math.cos(angle + Math.PI / 8) * rInner;
        const yInner = Math.sin(angle + Math.PI / 8) * rInner;
        if (s === 0) ctx.moveTo(xOuter, yOuter);
        else ctx.lineTo(xOuter, yOuter);
        ctx.lineTo(xInner, yInner);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();

      // Core Charge Bar
      const chargeBarW = 150;
      const chargeBarH = 6;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.fillRect(-chargeBarW / 2, 55, chargeBarW, chargeBarH);

      ctx.fillStyle = superDischargeReadyRef.current ? '#e2e8f0' : dom.accentColor;
      ctx.fillRect(-chargeBarW / 2, 55, (chargeBarW * coreChargeRef.current) / 100, chargeBarH);

      ctx.strokeStyle = superDischargeReadyRef.current ? '#e2e8f0' : dom.accentColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(-chargeBarW / 2, 55, chargeBarW, chargeBarH);

      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = superDischargeReadyRef.current ? '#e2e8f0' : dom.accentColor;
      ctx.textAlign = 'center';
      ctx.fillText(
        superDischargeReadyRef.current ? '💥 TAP STAR TO DRAIN ALL BOTS TO $0.00' : `SIPHON CORE CHARGE: ${Math.floor(coreChargeRef.current)}%`,
        0,
        74
      );

      ctx.restore();

      // ----------------------------------------------------
      // DRAW LASER BEAMS & SHOCKWAVES
      // ----------------------------------------------------
      for (let i = laserBeamsRef.current.length - 1; i >= 0; i--) {
        const beam = laserBeamsRef.current[i];
        beam.alpha -= 0.05;
        if (beam.alpha <= 0) {
          laserBeamsRef.current.splice(i, 1);
          continue;
        }

        ctx.strokeStyle = beam.color;
        ctx.globalAlpha = beam.alpha;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(beam.startX, beam.startY);
        ctx.lineTo(beam.targetX, beam.targetY);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(beam.startX, beam.startY);
        ctx.lineTo(beam.targetX, beam.targetY);
        ctx.stroke();

        ctx.globalAlpha = 1.0;
      }

      for (let i = shockwavesRef.current.length - 1; i >= 0; i--) {
        const sw = shockwavesRef.current[i];
        sw.radius += 12;
        sw.alpha -= 0.035;
        if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) {
          shockwavesRef.current.splice(i, 1);
          continue;
        }

        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = sw.alpha;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1.0;
      }

      // ----------------------------------------------------
      // DRAW PARTICLES & FLOATING TOASTS
      // ----------------------------------------------------
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const p = particlesRef.current[i];
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particlesRef.current.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = p.alpha;

        if (p.text) {
          ctx.font = `bold ${p.size}px monospace`;
          ctx.fillStyle = p.color;
          ctx.textAlign = 'center';
          ctx.fillText(p.text, p.x, p.y);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.globalAlpha = 1.0;
      }

      // Domain Warp Flash Overlay
      if (warpAlphaRef.current > 0.01) {
        ctx.fillStyle = dom.accentColor;
        ctx.globalAlpha = warpAlphaRef.current * 0.25;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 1.0;
      }

      animFrameIdRef.current = requestAnimationFrame(render);
    };

    animFrameIdRef.current = requestAnimationFrame(render);

    return () => {
      isRunning = false;
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
      resizeObs.disconnect();
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [isOpen, finalizeBotPennilessDispatch, playSound]);

  // Toggle Hardware Control Circuit Node
  const handleToggleCircuitNode = (nodeId: string) => {
    playSound('TARPIT');
    setCircuitNodes((prev) =>
      prev.map((node) => {
        if (node.id === nodeId) {
          return { ...node, honeypotActive: !node.honeypotActive };
        }
        return node;
      })
    );

    spidersRef.current.forEach((spider) => {
      spider.status = 'TARPITTED';
      spider.tarpitRemainingMs = 7000;
      spider.speed *= 0.3;
    });
  };

  if (!isOpen) return null;

  const useFixedFullscreen = !embedded || isFullscreenArena;

  return (
    <div
      ref={containerRef}
      className={
        useFixedFullscreen
          ? 'fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col overflow-hidden text-white font-mono select-none p-2 sm:p-3'
          : 'relative w-full shrink-0 min-h-[760px] flex flex-col text-white font-mono select-none'
      }
    >
      <div className="w-full h-full flex-1 max-w-7xl mx-auto flex flex-col bg-[#04070e] border border-blue-400/50 rounded-2xl shadow-[0_0_50px_rgba(37,99,235,0.28)] overflow-hidden relative">
        
        {/* ======================================================== */}
        {/* 1. TOP HOLOGRAPHIC HUD HEADER                            */}
        {/* ======================================================== */}
        <header className="px-4 py-2.5 bg-[#050912] border-b border-blue-500/30 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
          <div className="flex items-center gap-3">
            <AxiomLogo
              variant="both"
              size="md"
              cyberBorderColor={activeDomain.accentColor}
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm md:text-base font-black tracking-wider uppercase text-white">
                  AXIOM CYBER DEFENSE &bull; 10-DOMAIN BOT CAPITAL SIPHON
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-500/40 font-bold">
                  WAVE {waveNumber}
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                Move domain-to-domain &bull; Strip bots of WHY / WHAT / WHERE &amp; siphon 100% of their spending cash into SVU energy
              </p>
            </div>
          </div>

          {/* Real-time Score, Mined SVU Energy & Siphoned Cash Counters */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Persistent 4M+ Game Score */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/50 text-cyan-200 font-bold text-xs tabular-nums">
              <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
              <span>SCORE: {score.toLocaleString()}</span>
            </div>

            {/* Our Mined SVU Spending Energy */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/70 border border-slate-400/50 text-slate-100 font-bold text-xs shadow-[0_0_12px_rgba(203,213,225,0.2)] tabular-nums">
              <Coins className="w-4 h-4 text-blue-400 animate-spin" style={{ animationDuration: '6s' }} />
              <span>{sessionSvuMined.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} SVU</span>
              <span className="text-[9px] text-slate-300 font-normal">ENERGY</span>
            </div>

            {/* Bot Spending Capital Siphoned ($ USD) */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-400/50 text-blue-300 font-bold text-xs tabular-nums">
              <DollarSign className="w-4 h-4 text-blue-400" />
              <span>${sessionCapitalSiphonedUsd.toFixed(3)} USD DRAINED</span>
            </div>

            {/* Read-Only Telemetry Indicator (1x Logged Values) */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-950/80 border border-blue-500/50 text-slate-200 font-bold text-xs">
              <Flame className="w-3.5 h-3.5 text-blue-400" />
              <span>1x RAW</span>
            </div>

            {/* Mission Video Briefing Toggle */}
            <button
              onClick={() => setShowGameBriefingVideo(!showGameBriefingVideo)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-400/50 text-cyan-300 font-bold text-xs transition-colors cursor-pointer"
              title="Toggle Astrolabe Mission Video"
            >
              <Zap className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              <span className="hidden sm:inline">{showGameBriefingVideo ? 'MINIMIZE VIDEO' : 'MISSION VIDEO'}</span>
            </button>

            {/* Audio Toggle */}
            <button
              onClick={() => {
                setSoundEnabled(!soundEnabled);
                initAudio();
              }}
              className="p-2 rounded-lg bg-[#0a1222] hover:bg-[#11203a] text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
              title={soundEnabled ? 'Mute Sound' : 'Enable Sound'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-blue-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>

            {/* Floating HUD Panels Toggle */}
            <button
              onClick={() => setShowFloatingHud((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                showFloatingHud
                  ? 'bg-slate-800 text-cyan-200 border-cyan-500/50'
                  : 'bg-[#0a1222] text-slate-400 border-slate-700 hover:text-white'
              }`}
              title="Toggle Left/Right HUD Inspector Overlays over Arena Canvas"
            >
              {showFloatingHud ? 'HIDE HUD PANELS' : 'SHOW HUD PANELS'}
            </button>

            {/* Fullscreen Expand / Exit Toggle (Embedded Mode) */}
            {embedded && (
              <button
                onClick={() => setIsFullscreenArena((prev) => !prev)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors cursor-pointer"
                title={isFullscreenArena ? 'Exit Fullscreen Arena' : 'Expand Arena Fullscreen'}
              >
                {isFullscreenArena ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>{isFullscreenArena ? 'EXIT FULL' : 'FULLSCREEN'}</span>
              </button>
            )}

            {/* Close Button (Only in modal mode) */}
            {!embedded && (
              <button
                onClick={onClose}
                className="p-2 rounded-lg bg-[#0d1626] hover:bg-blue-950 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
                title="Close Arcade"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* Live Uncapped Per-Minute & Per-Hour Telemetry Rate Strip (Zero Static Numbers) */}
        <div className="px-4 py-1.5 bg-[#030814] border-b border-cyan-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono shrink-0 z-20">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-cyan-400 font-bold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              <span>LIVE 1M:</span>
            </span>
            <span className="text-white tabular-nums">
              {Number(liveRates?.window1m?.stPerMinute ?? 0).toLocaleString()} ST/min
            </span>
            <span className="text-blue-300 tabular-nums">
              {Number(liveRates?.window1m?.svuPerMinute ?? 0).toLocaleString()} SVU/min
            </span>
            <span className="text-slate-300 tabular-nums">
              {Number(liveRates?.window1m?.hitsPerMinute ?? 0).toLocaleString()} hits/min
            </span>
            {chainPulse?.ethBlock || chainPulse?.solSlot ? (
              <span className="text-cyan-400 tabular-nums text-[10px] border-l border-slate-700 pl-2">
                {chainPulse.solSlot ? `SOL #${chainPulse.solSlot.toLocaleString()}` : ''}{' '}
                {chainPulse.ethBlock ? `· ETH #${chainPulse.ethBlock.toLocaleString()}` : ''}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sky-400 font-bold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              <span>UNCAPPED /HR:</span>
            </span>
            <span className="text-sky-300 font-bold tabular-nums">
              {Number(liveRates?.uncappedRunRatePerHour?.stPerHour ?? 0).toLocaleString()} ST/hr
            </span>
            <span className="text-cyan-300 tabular-nums">
              {Number(liveRates?.uncappedRunRatePerHour?.svuPerHour ?? 0).toLocaleString()} SVU/hr
            </span>
            <span className="text-blue-300 tabular-nums">
              {Number(liveRates?.uncappedRunRatePerHour?.scorePerHour ?? 0).toLocaleString()} pts/hr
            </span>
            <span className="text-slate-400 tabular-nums">
              · Rolling 1h: {Number(liveRates?.window1h?.stLastHour ?? 0).toLocaleString()} ST ({Number(liveRates?.window1h?.hitsLastHour ?? 0).toLocaleString()} hits)
            </span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 2. DOMAIN-TO-DOMAIN ORBITAL TRAVERSAL BAR                */}
        {/* ======================================================== */}
        <div className="px-3 py-2 bg-[#03060c] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 z-20">
          <button
            onClick={() => handleJumpToDomain(activeDomainIdx - 1)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#081224] hover:bg-[#0f203c] text-blue-300 border border-blue-500/40 text-xs font-bold transition-all cursor-pointer shrink-0"
            title="Jump to Previous Domain (Left Arrow Key)"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">PREV DOMAIN</span>
          </button>

          {/* 10-Domain Quick Jump Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar">
            {DEFENSE_DOMAINS.map((dom, idx) => {
              const isCurrent = idx === activeDomainIdx;
              const stats = domainStats[dom.name];
              return (
                <button
                  key={dom.id}
                  onClick={() => handleJumpToDomain(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono transition-all cursor-pointer shrink-0 flex items-center gap-1.5 border ${
                    isCurrent
                      ? 'bg-[#0b1b36] text-white font-black shadow-[0_0_12px_rgba(56,189,248,0.35)]'
                      : 'bg-black text-slate-400 border-slate-800 hover:border-slate-600 hover:text-slate-200'
                  }`}
                  style={isCurrent ? { borderColor: dom.accentColor, color: dom.accentColor } : undefined}
                >
                  <Globe className="w-3 h-3" />
                  <span>{dom.name}</span>
                  {stats && stats.botsPenniless > 0 && (
                    <span className="px-1 py-0.2 bg-blue-500/20 text-slate-200 rounded text-[9px] font-bold">
                      {stats.botsPenniless}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => handleJumpToDomain(activeDomainIdx + 1)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#081224] hover:bg-[#0f203c] text-blue-300 border border-blue-500/40 text-xs font-bold transition-all cursor-pointer shrink-0"
            title="Jump to Next Domain (Right Arrow Key)"
          >
            <span className="hidden sm:inline">NEXT DOMAIN</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* ======================================================== */}
        {/* CINEMATIC CLIP SELECTOR & AI ADAPTIVE INTERFACE BAR        */}
        {/* ======================================================== */}
        <div className="px-3 py-1.5 bg-[#02050b] border-b border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20 text-[10px]">
          <div className="flex items-center gap-2">
            <span className="text-cyan-400 font-bold uppercase tracking-wider">CINEMATIC CLIP:</span>
            {(Object.keys(AxiomCinematicEngine.clips) as (keyof typeof AxiomCinematicEngine.clips)[]).map((clipKey) => (
              <button
                key={clipKey}
                onClick={() => setActiveCinematicClip(clipKey)}
                className={`px-2 py-0.5 rounded font-bold uppercase transition-colors cursor-pointer ${
                  activeCinematicClip === clipKey
                    ? 'bg-cyan-400 text-slate-950 font-black shadow-[0_0_10px_rgba(0,240,255,0.5)]'
                    : 'bg-black text-slate-300 border border-slate-700 hover:border-cyan-400'
                }`}
              >
                {clipKey}
              </button>
            ))}
          </div>
          <div className="text-slate-300 font-mono text-[9px] bg-black/60 px-2 py-0.5 rounded border border-cyan-500/30">
            🤖 AI WARDEN: <span className="text-cyan-300">{aiDirective.directive}</span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* ASTROLABE BOT HUNT VIDEO MISSION BRIEFING (OPEN ON LAUNCH) */}
        {/* ======================================================== */}
        {showGameBriefingVideo && (
          <div className="px-3 shrink-0 z-20">
            <AxiomDropdownVideoBanner
              variant="game-briefing"
              title="SYSTEM ONLINE: INITIATING BOT HUNT"
              tag="ASTROLABE CYBER DEFENSE ARENA"
              subtitle="Traverse all 10 monitored perimeter domains. Aim with your mouse cursor, chomp incoming automated scraper spiders, strip their identity headers, and drain their starting capital directly into your Security Vector Unit (SVU) vault!"
              videoSrc={AxiomCinematicEngine.clips[activeCinematicClip]}
              onDismiss={() => setShowGameBriefingVideo(false)}
            />
          </div>
        )}

        {/* ======================================================== */}
        {/* 3. INTERACTIVE HOLOGRAPHIC ARENA CANVAS + HUD PANELS     */}
        {/* ======================================================== */}
        <div className="flex-1 relative w-full min-h-[500px] sm:min-h-[540px] overflow-hidden bg-[#02050a] cursor-crosshair">
          {/* Active Cinematic Clip Video Backdrop */}
          <video
            key={activeCinematicClip}
            autoPlay
            loop
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover opacity-70 pointer-events-none filter saturate-125 contrast-110 z-0"
          >
            <source src={AxiomCinematicEngine.clips[activeCinematicClip]} type="video/mp4" />
          </video>
          <div className="absolute inset-0 bg-radial from-transparent via-[#030712]/50 to-[#030712]/90 pointer-events-none z-0"></div>

          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            className="w-full h-full absolute inset-0 block z-10"
          />

          {/* LEFT HOLOGRAPHIC CONTROLS HUD */}
          {showFloatingHud && (
          <div className="hidden lg:flex absolute top-3 left-3 z-10 flex-col gap-2 pointer-events-auto w-44">
            {/* Active Domain Status Card */}
            <div
              className="p-2.5 rounded-xl bg-[#050a14]/90 border backdrop-blur-md space-y-1"
              style={{ borderColor: `${activeDomain.accentColor}66` }}
            >
              <div className="text-[9px] text-slate-400 uppercase font-bold flex items-center justify-between">
                <span>{activeDomain.sector}</span>
                <span className="text-blue-400">ACTIVE</span>
              </div>
              <div className="text-xs font-black truncate" style={{ color: activeDomain.accentColor }}>
                {activeDomain.name}
              </div>
              <div className="text-[9px] text-slate-300 leading-tight">
                {activeDomain.role}
              </div>
              <div className="text-[9px] font-bold text-slate-200 pt-0.5">
                {activeDomain.metricBadge}
              </div>
            </div>

            {/* Countdown Box (008 Ticker) */}
            <div className="p-2.5 rounded-xl bg-[#050a14]/90 border border-blue-500/50 backdrop-blur-md flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400 uppercase font-bold">NEXT WAVE</span>
              <span className="text-lg font-black text-blue-400 font-mono tracking-widest">
                00{countdown}
              </span>
            </div>

            {/* Speed & Time Dilation Buttons */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => {
                  playSound('TARPIT');
                  setIsFastForward(!isFastForward);
                }}
                className={`p-2 rounded-xl border font-bold flex items-center justify-center gap-1 transition-all text-xs cursor-pointer ${
                  isFastForward
                    ? 'bg-blue-500 text-black border-blue-400'
                    : 'bg-[#050a14]/90 text-slate-300 border-blue-500/30 hover:border-blue-400'
                }`}
              >
                <FastForward className="w-3.5 h-3.5" />
                <span className="text-[10px]">FAST</span>
              </button>

              <button
                onClick={() => {
                  playSound('EMP');
                  setIsTimeSlow(!isTimeSlow);
                }}
                className={`p-2 rounded-xl border font-bold flex items-center justify-center gap-1 transition-all text-xs cursor-pointer ${
                  isTimeSlow
                    ? 'bg-slate-200 text-black border-slate-200'
                    : 'bg-[#050a14]/90 text-slate-300 border-slate-500/40 hover:border-slate-300'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span className="text-[10px]">HOLD</span>
              </button>
            </div>

            {/* Hardware Circuit Bus Toggles */}
            <div className="p-2.5 rounded-xl bg-[#050a14]/90 border border-slate-800 space-y-1.5">
              <div className="text-[9px] font-bold text-slate-300 flex items-center gap-1">
                <Cpu className="w-3 h-3 text-blue-400" />
                <span>SIPHON BUS GATES</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {circuitNodes.map((node) => (
                  <button
                    key={node.id}
                    onClick={() => handleToggleCircuitNode(node.id)}
                    className={`p-1.5 rounded border text-left transition-all cursor-pointer ${
                      node.honeypotActive
                        ? 'bg-blue-500/20 border-blue-400 text-white'
                        : 'bg-black border-slate-800 text-slate-500'
                    }`}
                  >
                    <div className="text-[8px] font-bold text-blue-300">{node.id}</div>
                    <div className="text-[8px] truncate">{node.label}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
          )}

          {/* ---------------------------------------------------- */}
          {/* RIGHT HUD: BOT FORENSIC STRIPPING (WHY/WHAT/WHERE)   */}
          {/* & 100% SPENDING CAPITAL SIPHON INSPECTOR             */}
          {/* ---------------------------------------------------- */}
          {showFloatingHud && (
          <div className="hidden md:flex absolute top-3 right-3 z-10 pointer-events-auto flex-col gap-2 w-72 lg:w-80">
            <div className="p-3 rounded-xl bg-[#050a14]/95 border border-slate-400/50 backdrop-blur-md shadow-[0_0_25px_rgba(59,130,246,0.25)] space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="text-[10px] font-black text-slate-200 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
                  BOT FORENSIC STRIP &amp; CASH SIPHON
                </span>
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-500/40 font-bold">
                  {inspectedBot ? (inspectedBot.remainingCapitalUsd <= 0.001 ? 'PENNILESS 200 OK' : 'SIPHONING...') : 'STANDBY'}
                </span>
              </div>

              {!inspectedBot ? (
                <div className="p-3 rounded-lg bg-black/75 border border-slate-800 text-[10px] text-slate-400 text-center">
                  Awaiting live SQLite/SSE target interception. Click any active crawler target on the grid to inspect forensic metadata.
                </div>
              ) : (
                <>
                  {/* Bot Name & JA4 */}
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-white">{inspectedBot.name}</span>
                    <span className="text-[9px] text-blue-300 font-mono">{inspectedBot.ja4}</span>
                  </div>

                  {/* WHY / WHAT / WHERE Breakdown */}
                  <div className="space-y-1.5 text-[10px] bg-black/90 p-2 rounded-lg border border-slate-800">
                    <div>
                      <span className="text-blue-400 font-bold">WHY (MOTIVE): </span>
                      <span className="text-white font-semibold">{inspectedBot.whyMotive}</span>
                      <p className="text-[9px] text-slate-400 leading-tight mt-0.5">{inspectedBot.whyObjective}</p>
                    </div>
                    <div className="pt-1 border-t border-slate-800/80">
                      <span className="text-slate-300 font-bold">WHAT (PAYLOAD): </span>
                      <span className="text-blue-200">{inspectedBot.whatTargetRoute}</span>
                      <p className="text-[9px] text-slate-400 truncate">Engine: {inspectedBot.whatEngine}</p>
                    </div>
                    <div className="pt-1 border-t border-slate-800/80">
                      <span className="text-blue-300 font-bold">WHERE (ORIGIN &rarr; TARGET): </span>
                      <p className="text-[9px] text-slate-200">{inspectedBot.whereOrigin}</p>
                      <p className="text-[9px] text-slate-300 font-semibold">&rarr; {inspectedBot.whereTargetDomain}</p>
                    </div>
                  </div>

                  {/* Monetary Cap & 100% Extraction Ledger */}
                  <div className="bg-[#060f1e] border border-blue-500/40 rounded-lg p-2 space-y-1 text-[10px]">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">ORIGINAL STARTING CAP:</span>
                      <span className="text-white font-bold">${inspectedBot.startingCapitalUsd.toFixed(3)} USD</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">SIPHONED TO OUR VAULT:</span>
                      <span className="text-slate-200 font-bold">
                        +${inspectedBot.siphonedCapitalUsd.toFixed(3)} USD &rarr; +{inspectedBot.extractedEnergySvu.toFixed(1)} SVU
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-1 border-t border-slate-800">
                      <span className="text-slate-300 font-bold">BOT CASH REMAINING:</span>
                      <span className="text-blue-400 font-black">
                        ${inspectedBot.remainingCapitalUsd.toFixed(3)} USD (NO CASH LEFT)
                      </span>
                    </div>
                  </div>
                </>
              )}

              <div className="bg-[#06131a] border border-cyan-500/40 rounded-lg p-2 space-y-0.5 text-[9px]">
                <div className="flex items-center justify-between text-cyan-400 font-bold">
                  <span>GAME BILLING PROFILE: {VERIFIED_GAME_BILLING_PROFILE.paymentsProfileId}</span>
                  <span>✓ {VERIFIED_GAME_BILLING_PROFILE.verificationBadge}</span>
                </div>
                <div className="text-slate-300">
                  {VERIFIED_GAME_BILLING_PROFILE.name} ({VERIFIED_GAME_BILLING_PROFILE.accountType})
                </div>
                <div className="text-slate-400 truncate">
                  {VERIFIED_GAME_BILLING_PROFILE.primaryContactEmail}
                </div>
              </div>

              <div className="text-[9px] text-center text-blue-200 bg-blue-950/60 border border-blue-500/40 rounded py-1 px-2 font-bold">
                STATUS: SENT HOME WITH FINISHED TASK (200 OK) &amp; $0.00 CASH
              </div>
            </div>
          </div>
          )}

          {/* BOTTOM INSTRUCTION BANNER */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none text-center w-full max-w-2xl px-4">
            <div className="px-4 py-1.5 rounded-full bg-[#050a14]/90 border border-blue-400/50 backdrop-blur-md text-[11px] text-slate-300 shadow-[0_0_15px_rgba(59,130,246,0.25)] flex flex-wrap items-center justify-center gap-2">
              <span className="text-blue-300 font-bold">CLICK BOTS TO STRIP DATA &amp; SIPHON CASH</span>
              <span className="text-slate-600">&bull;</span>
              <span className="text-slate-200 font-bold">USE TOP BAR OR &larr;/&rarr; KEYS TO MOVE DOMAIN TO DOMAIN</span>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 4. FOOTER BAR WITH PROVENANCE & PENNILESS DISPATCH STATS */}
        {/* ======================================================== */}
        <footer className="px-4 py-2 bg-[#050912] border-t border-blue-500/30 flex flex-wrap items-center justify-between text-[11px] text-slate-400 shrink-0 z-20">
          <span>
            [ GAME BILLING PROFILE: {VERIFIED_GAME_BILLING_PROFILE.paymentsProfileId} &bull; {VERIFIED_GAME_BILLING_PROFILE.name.toUpperCase()} ({VERIFIED_GAME_BILLING_PROFILE.verificationBadge.toUpperCase()}) &bull; {VERIFIED_GAME_BILLING_PROFILE.primaryContactEmail} ]
          </span>
          <div className="flex items-center gap-3">
            <span className="text-blue-300">
              Bots Sent Home Penniless: <strong className="text-white">{sessionBotsChomped}</strong>
            </span>
            <span className="text-slate-600">&bull;</span>
            <span className="text-slate-200">
              Our Spending Energy Minted: <strong className="text-white">+{sessionSvuMined.toFixed(1)} SVU</strong>
            </span>
          </div>
        </footer>

      </div>
    </div>
  );
};
