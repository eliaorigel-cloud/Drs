import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Shield,
  Activity,
  Copy,
  Check,
  X,
  Zap,
  RefreshCw,
  Fingerprint,
  Layers,
  Radio
} from 'lucide-react';
import { TelemetryHit } from '../types';
import { axiomEngine, AxiomAssetType } from '../utils/axiomVectorSync';

type TrafficCategory =
  | 'GOOD_GOOGLE'
  | 'GOOD_PROBE'
  | 'MIRROR_SCRAPER'
  | 'MIRROR_VECTOR_HARVESTER'
  | 'GOOD_HUMAN'
  | 'MALICIOUS_CRED'
  | 'MALICIOUS_SCANNER'
  | 'SUSPICIOUS_GRAY';

type WafAction = 'ALLOW' | 'WATERMARK' | 'CHALLENGE' | 'BLOCK';

export interface SocFlow {
  id: string;
  hitId?: string;
  time: string;
  ip: string;
  asn: string;
  rdns: string;
  uri: string;
  domain: string;
  mirrorMatch: string;
  mirrorSignatureKey: string | null;
  rpm: number;
  ja4: string;
  ua: string;
  label: string;
  category: TrafficCategory;
  correctAction: WafAction;
  reason: string;
  status: string;
  age: number;
  source: 'SQLITE_LIVE' | 'SSE_LIVE';
}

export interface ProvenanceLedgerEntry {
  flowId: string;
  timestamp: string;
  sourceIp: string;
  asn: string;
  mirroredApiAddress: string;
  mirrorSignature: string;
  canaryVectorHash: string;
  stMinted: number;
  mitigationMode: 'MANUAL_ANALYST' | 'AUTOMATED_WAF_RULE';
}

interface AutoWafRule {
  id: string;
  matchType: 'MIRROR_SIG' | 'ASN';
  matchValue: string;
  action: 'WATERMARK' | 'BLOCK';
}

interface ToastState {
  id: number;
  title: string;
  body: string;
  tone: 'cyan' | 'sky' | 'blue' | 'slate';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  color: string;
  radius: number;
  flowId: string;
}

interface BotGuardSOCProps {
  onTelemetryEvent?: (entry: ProvenanceLedgerEntry) => void;
}

const WAF_RULES_STORAGE_KEY = 'axiom_botguard_waf_rules_v1';

const formatTime = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toTimeString().split(' ')[0] : d.toTimeString().split(' ')[0];
};

function mapTelemetryHitToSocFlow(hit: TelemetryHit, source: 'SQLITE_LIVE' | 'SSE_LIVE'): SocFlow {
  const isGoogleVerified =
    String(hit.asn || '').includes('15169') &&
    String(hit.clientType || hit.ua || hit.category || '').toLowerCase().includes('google');
  const isHuman = hit.category === 'Human/Browser' && !hit.isTarget && !hit.tollTriggered;
  const isCanaryOrMirror = Boolean(hit.isCanaryHit || hit.tollTriggered || hit.isTarget);

  let category: TrafficCategory = 'SUSPICIOUS_GRAY';
  let correctAction: WafAction = 'CHALLENGE';
  let label = hit.category || 'Automated Probe';
  let mirrorMatch = 'UNCONFIRMED (Live Ingress)';
  let mirrorSignatureKey: string | null = null;

  const pathStr = String(hit.path || '');
  const uaStr = String(hit.ua || hit.who?.user_agent || hit.clientType || '');
  const mirrorRegex = /(mirror=|mirror_addr|downstream|clone|sync=copy|x-downstream-api|mirror-endpoint|embeddings\/catalog|orderbook|feed\/prices)/i;
  const hasExplicitMirror = mirrorRegex.test(`${pathStr} ${uaStr}`);
  const isProbe = /uptimerobot|health|status/i.test(`${pathStr} ${uaStr}`) && !hit.tollTriggered;

  const isVoucherTrap = /\/api\/vouchers\/(balance-check|redeem)|voucher_enum/i.test(`${pathStr} ${uaStr} ${hit.fingerprintJa4 || ''}`);

  if (isGoogleVerified) {
    category = 'GOOD_GOOGLE';
    correctAction = 'ALLOW';
    label = 'Verified Googlebot';
    mirrorMatch = 'NONE (Official Indexer)';
  } else if (isProbe) {
    category = 'GOOD_PROBE';
    correctAction = 'ALLOW';
    label = 'Authorized Uptime Probe';
    mirrorMatch = 'NONE (Authorized Probe)';
  } else if (isHuman) {
    category = 'GOOD_HUMAN';
    correctAction = 'ALLOW';
    label = 'Organic Browser';
    mirrorMatch = 'NONE (Browser Session)';
  } else if (isVoucherTrap) {
    category = 'MIRROR_SCRAPER';
    correctAction = 'WATERMARK';
    label = 'Gift-Card Enumeration Bot';
    mirrorMatch = 'EXACT VOUCHER HONEYPOT (#VOUCHER-ENUM)';
    mirrorSignatureKey = '#VOUCHER-ENUM';
  } else if (pathStr.match(/(\.env|\.git|actuator|wp-login|api\/auth\/login|api\/v2\/token)/i)) {
    category = /login|token|auth/i.test(pathStr) ? 'MALICIOUS_CRED' : 'MALICIOUS_SCANNER';
    correctAction = 'BLOCK';
    label = category === 'MALICIOUS_CRED' ? 'Credential Stuffer' : 'Exploit Scanner';
    mirrorMatch = category === 'MALICIOUS_CRED' ? 'NONE (Auth Attack)' : 'NONE (Exploit Probe)';
  } else if (hasExplicitMirror || isCanaryOrMirror) {
    category =
      hit.category === 'ByteDance / Spider' || /embeddings|corpus|ai|vector/i.test(`${pathStr} ${uaStr}`)
        ? 'MIRROR_VECTOR_HARVESTER'
        : 'MIRROR_SCRAPER';
    correctAction = 'WATERMARK';
    label = hasExplicitMirror
      ? 'Downstream API Mirror Bot'
      : hit.targetId
      ? `Bot ${hit.targetId}`
      : hit.category || 'Vector Harvester';
    const asnToken = String(hit.asn || hit.org || 'EDGE').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'LIVE';
    const sigTag = hasExplicitMirror ? `#CLONE-${asnToken}` : `#NODE-${asnToken}`;
    mirrorMatch = hasExplicitMirror ? `EXACT API MIRROR (${sigTag})` : `LIVE TELEMETRY (${sigTag})`;
    mirrorSignatureKey = sigTag;
  }

  return {
    id: `SQL-${hit.id.slice(-8).toUpperCase()}`,
    hitId: hit.id,
    time: formatTime(hit.timestamp),
    ip: hit.ip || 'edge-redacted',
    asn: `${hit.asn || 'AS0'} (${hit.org || 'Logged Network'})`,
    rdns: hit.domain ? `${hit.domain} (Ingress Host)` : 'perimeter.ybl250.online',
    uri: `${hit.method || 'GET'} ${hit.path || '/'}`,
    domain: hit.domain || 'ybl250.online',
    mirrorMatch,
    mirrorSignatureKey,
    rpm: Math.max(8, Math.round(Number(hit.requiredSvu || hit.minedSvu || 35) * 1.8)),
    ja4: hit.fingerprintJa4 || hit.who?.fingerprint_ja4 || 't13d1516h2_live_perimeter_tls',
    ua: hit.ua || hit.who?.user_agent || hit.clientType || 'Edge Telemetry Agent',
    label,
    category,
    correctAction,
    reason: hit.disposition || `Live SQLite intercept on ${hit.domain || 'perimeter'} (${hit.path || '/'})`,
    status: hit.tollTriggered ? '402 VECTORIZED' : 'ACTIVE',
    age: 0,
    source
  };
}

export const BotGuardSOC: React.FC<BotGuardSOCProps> = ({ onTelemetryEvent }) => {
  const [syncing, setSyncing] = useState(false);
  const [health, setHealth] = useState(100);
  const [sla, setSla] = useState(100);
  const [stTelemetryTotal, setStTelemetryTotal] = useState(0);
  const [watermarkedCount, setWatermarkedCount] = useState(0);
  const [blockedCount, setBlockedCount] = useState(0);
  const [score, setScore] = useState(0);

  const [flows, setFlows] = useState<SocFlow[]>([]);
  const [selectedFlowId, setSelectedFlowId] = useState<string | null>(null);
  const [provenanceLedger, setProvenanceLedger] = useState<ProvenanceLedgerEntry[]>([]);
  const [autoRules, setAutoRules] = useState<AutoWafRule[]>(() => {
    try {
      const raw = window.localStorage.getItem(WAF_RULES_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [toast, setToast] = useState<ToastState | null>(null);
  const [showStudioModal, setShowStudioModal] = useState(false);
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [probingTarpit, setProbingTarpit] = useState(false);
  const [tarpitStatus, setTarpitStatus] = useState<{
    activeCount: number;
    totalBytesDripped: number;
    totalTarpitDispositions: number;
    activeSockets: Array<{
      eventId: string;
      ip: string;
      asn: string;
      ja4: string;
      targetPath: string;
      contentType: string;
      bytesDripped: number;
    }>;
    recentPennilessDissections: Array<{
      event_id: string;
      timestamp: string;
      who: Record<string, unknown>;
      what: Record<string, unknown>;
    }>;
  } | null>(null);
  const [probingVoucherTrap, setProbingVoucherTrap] = useState(false);
  const [voucherStatus, setVoucherStatus] = useState<{
    honeypotDefense: {
      mirrorSignatureKey: string;
      canaryCodes: string[];
      totalTrappedProbes: number;
      recentTraps: Array<{
        trapId: string;
        timestamp: string;
        endpoint: string;
        probedCodeMasked: string;
        isCanaryCodeMatch: boolean;
        canaryVectorHash: string;
        requiredSvu: number;
      }>;
    };
  } | null>(null);

  const nextIdRef = useRef(1001);
  const particlesRef = useRef<Particle[]>([]);
  const flowsRef = useRef<SocFlow[]>([]);
  const autoRulesRef = useRef<AutoWafRule[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  flowsRef.current = flows;
  autoRulesRef.current = autoRules;

  useEffect(() => {
    try {
      window.localStorage.setItem(WAF_RULES_STORAGE_KEY, JSON.stringify(autoRules));
    } catch {}
  }, [autoRules]);

  const triggerToast = useCallback(
    (title: string, body: string, tone: ToastState['tone'] = 'cyan') => {
      setToast({ title, body, tone, id: Date.now() });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4400);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Spawn visual particle on topology canvas strictly from live telemetry flows
  const spawnParticle = useCallback((flow: SocFlow) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let color = '#38bdf8';
    if (flow.category === 'GOOD_GOOGLE' || flow.category === 'GOOD_PROBE') color = '#00f0ff';
    else if (flow.category.startsWith('MIRROR')) color = '#60a5fa';
    else if (flow.category.startsWith('MALICIOUS')) color = '#cbd5e1';
    else if (flow.category === 'SUSPICIOUS_GRAY') color = '#93c5fd';

    const span = Math.max(40, canvas.height - 70);
    const deterministicY = ((nextIdRef.current++ * 37) % span) + 28;

    particlesRef.current.push({
      x: 20,
      y: deterministicY,
      vx: Math.min(4.8, flow.rpm / 130 + 1.35),
      color,
      radius: flow.rpm > 180 ? 5.5 : 4,
      flowId: flow.id
    });
  }, []);

  // Commit real backend provenance + ST vector telemetry through unified AxiomVectorEngine
  const commitProvenanceToBackend = useCallback(
    async (flow: SocFlow, stEarned: number, mode: 'MANUAL_ANALYST' | 'AUTOMATED_WAF_RULE') => {
      const lowerUri = flow.uri.toLowerCase();
      const inferredAsset: AxiomAssetType = /\.(mp4|webm|mov)|video|reel/.test(lowerUri)
        ? 'video'
        : /\.(wav|mp3|flac)|stem|audio/.test(lowerUri)
        ? 'audio'
        : /\.(png|jpg|jpeg|webp)|image|art/.test(lowerUri)
        ? 'image'
        : 'text';

      const vectorized = await axiomEngine.processIngressLive(
        `BotGuard SOC Watermark | ${flow.asn} | ${flow.mirrorMatch} | ${flow.uri}`,
        inferredAsset,
        {
          path: flow.uri,
          crawlerUA: flow.ua,
          crawlerOrg: flow.asn,
          stIncrement: stEarned
        }
      );
      const realHash = vectorized.provenance_manifest.signature_hash;

      try {
        await fetch('/api/arcade/chomp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hitId: flow.hitId || flow.id,
            botId: `botguard_${flow.id.toLowerCase()}`,
            svuEarned: stEarned,
            scoreEarned: mode === 'MANUAL_ANALYST' ? 220 : 180,
            waveNumber: 1
          })
        });
        window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
      } catch {
        // non-blocking
      }

      const ledgerItem: ProvenanceLedgerEntry = {
        flowId: flow.id,
        timestamp: vectorized.provenance_manifest.origin_timestamp,
        sourceIp: flow.ip,
        asn: flow.asn,
        mirroredApiAddress: flow.uri,
        mirrorSignature: flow.mirrorMatch,
        canaryVectorHash: realHash,
        stMinted: stEarned,
        mitigationMode: mode
      };
      setProvenanceLedger((prev) => [ledgerItem, ...prev.slice(0, 19)]);
      setStTelemetryTotal((prev) => Number((prev + stEarned).toFixed(2)));
      if (onTelemetryEvent) onTelemetryEvent(ledgerItem);
    },
    [onTelemetryEvent]
  );

  const hydrateLiveSoc = useCallback(async () => {
    setSyncing(true);
    try {
      const [hitsRes, auditRes, provRes, econRes] = await Promise.all([
        fetch('/api/telemetry/hits?limit=25', { cache: 'no-store' }),
        fetch('/api/v1/audit/treasury', { cache: 'no-store' }),
        fetch('/api/provenance/logs', { cache: 'no-store' }),
        fetch('/api/arcade/economy', { cache: 'no-store' })
      ]);

      if (hitsRes.ok) {
        const hData = await hitsRes.json();
        const rawHits: TelemetryHit[] = Array.isArray(hData?.hits) ? hData.hits : [];
        if (rawHits.length > 0) {
          const mapped = rawHits
            .slice()
            .reverse()
            .slice(0, 20)
            .map((h) => mapTelemetryHitToSocFlow(h, 'SQLITE_LIVE'));
          setFlows(mapped);
          setSelectedFlowId((curr) => curr || mapped[0]?.id || null);
          mapped.slice(0, 6).forEach((f) => spawnParticle(f));
        }
      }
      if (auditRes.ok) {
        const aData = await auditRes.json();
        setStTelemetryTotal(Number(aData?.internalTelemetryClaims?.totalSt ?? 0));
      }
      if (econRes.ok) {
        const eco = await econRes.json();
        if (typeof eco?.playerScore === 'number') setScore(eco.playerScore);
        if (typeof eco?.totalBotsChomped === 'number') setWatermarkedCount(eco.totalBotsChomped);
      }
      if (provRes.ok) {
        const pData = await provRes.json();
        const rows = Array.isArray(pData) ? pData : Array.isArray(pData?.logs) ? pData.logs : [];
        if (rows.length > 0) {
          setProvenanceLedger(
            rows.slice(0, 12).map((r: any, i: number) => ({
              flowId: r.packetId || `PROV-${i + 1}`,
              timestamp: r.timestamp || new Date().toISOString(),
              sourceIp: r.domain || 'ybl250.online',
              asn: r.crawlerOrg || 'Logged Crawler',
              mirroredApiAddress: r.path || '/',
              mirrorSignature: r.crawlerUA || 'C2PA Watermark',
              canaryVectorHash: r.signatureHash || r.vectorId || 'c2pa-verified',
              stMinted: Number(r.stMinted ?? 45),
              mitigationMode: 'AUTOMATED_WAF_RULE'
            }))
          );
        }
      }
    } catch {
      // non-blocking
    } finally {
      setSyncing(false);
    }
  }, [spawnParticle]);

  const fetchTarpitStatus = useCallback(async () => {
    try {
      const [tRes, vRes] = await Promise.all([
        fetch('/api/tarpit/status', { cache: 'no-store' }),
        fetch('/api/vouchers/status', { cache: 'no-store' })
      ]);
      if (tRes.ok) {
        setTarpitStatus(await tRes.json());
      }
      if (vRes.ok) {
        setVoucherStatus(await vRes.json());
      }
    } catch {
      // non-blocking
    }
  }, []);

  // Hydrate initial SQLite hits, real ST balance, and provenance logs + subscribe to /stream SSE
  useEffect(() => {
    let active = true;
    void hydrateLiveSoc();
    void fetchTarpitStatus();
    const tarpitTimer = window.setInterval(() => void fetchTarpitStatus(), 3000);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/stream');
      es.onopen = () => {
        if (active) setSseConnected(true);
      };
      es.onerror = () => {
        if (active) setSseConnected(false);
      };
      es.onmessage = (evt) => {
        if (!active) return;
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'HIT' && msg.hit) {
            const flow = mapTelemetryHitToSocFlow(msg.hit as TelemetryHit, 'SSE_LIVE');
            const matchedRule = autoRulesRef.current.find(
              (rule) =>
                (rule.matchType === 'MIRROR_SIG' && flow.mirrorSignatureKey === rule.matchValue) ||
                (rule.matchType === 'ASN' && flow.asn.includes(rule.matchValue))
            );
            if (matchedRule) {
              flow.status = matchedRule.action === 'WATERMARK' ? 'AUTO-WATERMARKED' : 'AUTO-BLOCKED';
              if (matchedRule.action === 'WATERMARK') {
                setWatermarkedCount((c) => c + 1);
                setScore((s) => s + 180);
                void commitProvenanceToBackend(flow, 85, 'AUTOMATED_WAF_RULE');
              } else {
                setBlockedCount((b) => b + 1);
                setScore((s) => s + 110);
              }
            }
            setFlows((prev) => [flow, ...prev.slice(0, 19)]);
            spawnParticle(flow);
            void fetchTarpitStatus();
          } else if (msg.type === 'TARPIT_SOCKET_UPDATE') {
            void fetchTarpitStatus();
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // non-blocking
    }

    return () => {
      active = false;
      window.clearInterval(tarpitTimer);
      if (es) es.close();
    };
  }, [commitProvenanceToBackend, fetchTarpitStatus, hydrateLiveSoc, spawnParticle]);

  // Continuous Topology Canvas Render Loop for live SSE & SQLite flows
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      canvas.width = Math.floor(rect.width);
      canvas.height = Math.floor(rect.height);
    };
    handleResize();
    const obs = new ResizeObserver(handleResize);
    obs.observe(container);
    window.addEventListener('resize', handleResize);

    let animId = 0;
    const renderCanvas = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const wafX = canvas.width * 0.48;
        const originX = canvas.width * 0.86;
        const sandboxX = canvas.width * 0.86;
        const midY = canvas.height * 0.35;
        const sandboxY = canvas.height * 0.76;

        ctx.strokeStyle = 'rgba(55, 65, 81, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(35, midY);
        ctx.lineTo(originX, midY);
        ctx.moveTo(wafX, midY);
        ctx.lineTo(sandboxX, sandboxY);
        ctx.stroke();

        // WAF Edge Gate
        ctx.fillStyle = 'rgba(6, 182, 212, 0.12)';
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 2;
        ctx.fillRect(wafX - 24, 22, 48, Math.max(40, canvas.height - 44));
        ctx.strokeRect(wafX - 24, 22, 48, Math.max(40, canvas.height - 44));
        ctx.fillStyle = '#06b6d4';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('WAF EDGE', wafX, 16);

        // Origin Server Cluster
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.strokeStyle = '#38bdf8';
        ctx.fillRect(originX - 36, midY - 22, 72, 44);
        ctx.strokeRect(originX - 36, midY - 22, 72, 44);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('ORIGIN API', originX, midY + 4);

        // Canary Watermark Sink
        ctx.fillStyle = 'rgba(96, 165, 250, 0.16)';
        ctx.strokeStyle = '#60a5fa';
        ctx.fillRect(sandboxX - 40, sandboxY - 20, 80, 40);
        ctx.strokeRect(sandboxX - 40, sandboxY - 20, 80, 40);
        ctx.fillStyle = '#60a5fa';
        ctx.fillText('CANARY SINK', sandboxX, sandboxY + 4);

        const particles = particlesRef.current;
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          const flow = flowsRef.current.find((f) => f.id === p.flowId);

          if (flow && (flow.status === 'BLOCKED' || flow.status === 'AUTO-BLOCKED') && p.x >= wafX - 28) {
            ctx.fillStyle = '#cbd5e1';
            ctx.font = 'bold 12px monospace';
            ctx.fillText('✕', p.x, p.y + 4);
            particles.splice(i, 1);
            continue;
          }

          p.x += p.vx;
          if (p.x > wafX) {
            if (flow && (flow.status === 'WATERMARKED' || flow.status === 'AUTO-WATERMARKED' || flow.status === '402 VECTORIZED')) {
              p.color = '#60a5fa';
              p.y += (sandboxY - p.y) * 0.08;
            } else {
              p.y += (midY - p.y) * 0.05;
            }
          }

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();

          if (p.x >= originX) {
            particles.splice(i, 1);
          }
        }
      }
      animId = requestAnimationFrame(renderCanvas);
    };

    animId = requestAnimationFrame(renderCanvas);

    return () => {
      obs.disconnect();
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animId);
    };
  }, []);

  // Manual WAF Decision Handler (commits real backend provenance on WATERMARK)
  const handleDecision = (action: WafAction) => {
    if (!selectedFlowId) return;
    const flow = flows.find((f) => f.id === selectedFlowId);
    if (!flow || (flow.status !== 'ACTIVE' && flow.status !== '402 VECTORIZED')) {
      triggerToast('Flow Already Resolved', 'Select an ACTIVE flow from the live telemetry table.', 'cyan');
      return;
    }

    const isGoodBot =
      flow.category === 'GOOD_GOOGLE' || flow.category === 'GOOD_PROBE' || flow.category === 'GOOD_HUMAN';
    const isMirrorBot = flow.category.startsWith('MIRROR');
    const isMaliciousFlood = flow.category.startsWith('MALICIOUS');

    let nextStatus = flow.status;

    if (action === flow.correctAction) {
      if (action === 'WATERMARK') {
        const stMinted = 95;
        setWatermarkedCount((c) => c + 1);
        setScore((s) => s + 220);
        nextStatus = 'WATERMARKED';
        void commitProvenanceToBackend(flow, stMinted, 'MANUAL_ANALYST');
        triggerToast(`+${stMinted} ST Vectorized`, flow.reason, 'blue');
      } else {
        setScore((s) => s + 150);
        if (action === 'BLOCK') setBlockedCount((b) => b + 1);
        nextStatus = action === 'ALLOW' ? 'ALLOWED' : action === 'CHALLENGE' ? 'CHALLENGED' : 'BLOCKED';
        triggerToast('+150 PTS — Optimal Mitigation', flow.reason, 'cyan');
      }
    } else if (isGoodBot && (action === 'BLOCK' || action === 'CHALLENGE' || action === 'WATERMARK')) {
      const penalty = action === 'WATERMARK' ? 25 : action === 'BLOCK' ? 22 : 12;
      setSla((s) => Math.max(0, s - penalty));
      setScore((s) => Math.max(0, s - 120));
      nextStatus = action === 'WATERMARK' ? 'WATERMARKED' : action === 'BLOCK' ? 'BLOCKED' : 'CHALLENGED';
      const detail =
        action === 'WATERMARK'
          ? 'Never inject deceptive canary data into Googlebot—search engines penalize cloaking.'
          : `You disrupted verified traffic (${flow.label}).`;
      triggerToast(`CRITICAL SLA PENALTY (-${penalty}% SLA)`, detail, 'slate');
    } else if (isMirrorBot && action === 'BLOCK') {
      setBlockedCount((b) => b + 1);
      setScore((s) => s + 50);
      nextStatus = 'BLOCKED';
      triggerToast(
        '+50 PTS — Blocked, Missed Provenance',
        'Use Watermark & Vectorize to inject a C2PA canary trace and mint ST telemetry.',
        'sky'
      );
    } else if (isMaliciousFlood && (action === 'ALLOW' || action === 'WATERMARK')) {
      setHealth((h) => Math.max(0, h - 20));
      setScore((s) => Math.max(0, s - 120));
      nextStatus = action === 'ALLOW' ? 'ALLOWED' : 'WATERMARKED';
      triggerToast(
        'BREACH ALERT (-20% Server Health)',
        'Exploit scanners and credential stuffers must be hard-blocked immediately.',
        'slate'
      );
    } else {
      setScore((s) => s + 40);
      nextStatus = action === 'ALLOW' ? 'ALLOWED' : action === 'CHALLENGE' ? 'CHALLENGED' : 'BLOCKED';
      triggerToast('+40 PTS — Suboptimal Mitigation', flow.reason, 'sky');
    }

    setFlows((prev) => prev.map((f) => (f.id === flow.id ? { ...f, status: nextStatus } : f)));
  };

  // Deploy Automated WAF Rule from selected flow
  const deployAutoRule = (matchType: 'MIRROR_SIG' | 'ASN', matchValue: string | null, action: 'WATERMARK' | 'BLOCK') => {
    if (!matchValue) return;
    const exists = autoRules.some((r) => r.matchType === matchType && r.matchValue === matchValue);
    if (exists) {
      triggerToast('Rule Already Active', `Automated policy for ${matchValue} is already enforced.`, 'cyan');
      return;
    }

    if (matchValue.includes('AS15169')) {
      setSla((s) => Math.max(0, s - 30));
      triggerToast(
        'CRITICAL POLICY ERROR (-30% SLA)',
        'Never deploy an automated block/watermark rule on AS15169 (Google LLC)!',
        'slate'
      );
      return;
    }

    const newRule: AutoWafRule = {
      id: `RULE-${Date.now().toString().slice(-4)}`,
      matchType,
      matchValue,
      action
    };
    setAutoRules((prev) => [newRule, ...prev]);

    // Immediately enforce newly deployed policy across matching active flows
    const matchingActive = flowsRef.current.filter(
      (f) =>
        (f.status === 'ACTIVE' || f.status === '402 VECTORIZED') &&
        ((matchType === 'MIRROR_SIG' && f.mirrorSignatureKey === matchValue) ||
          (matchType === 'ASN' && f.asn.includes(matchValue)))
    );
    if (matchingActive.length > 0) {
      setFlows((prev) =>
        prev.map((f) => {
          const hitMatch = matchingActive.some((m) => m.id === f.id);
          if (!hitMatch) return f;
          return {
            ...f,
            status: action === 'WATERMARK' ? 'AUTO-WATERMARKED' : 'AUTO-BLOCKED'
          };
        })
      );
      if (action === 'WATERMARK') {
        setWatermarkedCount((c) => c + matchingActive.length);
        setScore((s) => s + matchingActive.length * 180);
        matchingActive.slice(0, 3).forEach((m) => void commitProvenanceToBackend(m, 85, 'AUTOMATED_WAF_RULE'));
      } else {
        setBlockedCount((b) => b + matchingActive.length);
        setScore((s) => s + matchingActive.length * 110);
      }
    }

    triggerToast(
      `Automated WAF Policy Deployed (${newRule.id})`,
      `Matched ${matchingActive.length} live flow(s); future traffic matching ${matchValue} triggers ${action} automatically.`,
      action === 'WATERMARK' ? 'blue' : 'cyan'
    );
  };

  const selectedFlow = flows.find((f) => f.id === selectedFlowId) || null;
  const activeSessionsCount = flows.filter((f) => f.status === 'ACTIVE').length;
  const currentRps = (
    flows.filter((f) => f.status === 'ACTIVE').reduce((acc, f) => acc + f.rpm, 0) / 60
  ).toFixed(1);

  const studioExportJson = JSON.stringify(
    {
      integrationTarget: 'Axiom Cyber Defense — BotGuard WAF & M2M Canary Telemetry',
      sessionMetrics: {
        serverHealthPct: Math.round(health),
        seoUptimeSlaPct: Math.round(sla),
        stTelemetryTotal,
        watermarkedMirrorPipelines: watermarkedCount,
        blockedHostileFlows: blockedCount,
        activeAutomatedWafRules: autoRules
      },
      vectorProvenanceLedger: provenanceLedger.slice(0, 8),
      geminiFunctionDeclaration: {
        name: 'route_mirrored_api_bot',
        description:
          'Routes incoming scraper bots carrying downstream API mirror addresses to a C2PA canary-watermarked stream and logs vector provenance.',
        parameters: {
          type: 'OBJECT',
          properties: {
            source_ip: { type: 'STRING' },
            mirrored_api_endpoint: { type: 'STRING' },
            action: {
              type: 'STRING',
              enum: ['ALLOW', 'WATERMARK_AND_VECTORIZE', 'CHALLENGE', 'BLOCK']
            }
          },
          required: ['source_ip', 'mirrored_api_endpoint', 'action']
        }
      }
    },
    null,
    2
  );

  const handleCopyExport = async () => {
    try {
      await navigator.clipboard.writeText(studioExportJson);
      setCopiedSuccess(true);
      window.setTimeout(() => setCopiedSuccess(false), 2500);
    } catch {
        triggerToast('Clipboard Unavailable', 'Select and copy the JSON payload manually.', 'sky');
    }
  };

  return (
    <div className="w-full min-h-full bg-[#030712] text-slate-100 font-mono flex flex-col gap-4">
      {/* Top Header & HUD */}
      <div className="bg-[#040b18] border border-cyan-500/30 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-cyan-400 font-black tracking-wider text-sm sm:text-base">
            <Shield className="w-5 h-5 text-cyan-400" />
            <span>BOTGUARD WAF SOC &amp; CANARY VECTOR PROVENANCE</span>
          </div>
          <span
            className={`text-[10px] px-2.5 py-0.5 rounded-full border font-bold ${
              sseConnected
                ? 'text-cyan-300 border-cyan-400/60 bg-cyan-500/15'
                : 'text-sky-300 border-sky-500/60 bg-sky-500/10'
            }`}
          >
            {sseConnected ? 'SSE LIVE STREAMING' : 'SQLITE TELEMETRY READY'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-[#030712] border border-cyan-500/25 px-3 py-1.5 rounded-lg">
            <div className="text-[9px] uppercase text-slate-400">Server Health</div>
            <div className="text-sm font-bold tabular-nums text-cyan-300">
              {Math.max(0, Math.round(health))}%
            </div>
          </div>

          <div className="bg-[#030712] border border-cyan-500/25 px-3 py-1.5 rounded-lg">
            <div className="text-[9px] uppercase text-slate-400">SEO / Uptime SLA</div>
            <div className="text-sm font-bold tabular-nums text-sky-300">
              {Math.max(0, Math.round(sla))}%
            </div>
          </div>

          <div className="bg-[#030712] border border-blue-500/40 px-3 py-1.5 rounded-lg" title="Live ST telemetry vectorized in SQLite">
            <div className="text-[9px] uppercase text-slate-400">ST Telemetry</div>
            <div className="text-sm font-bold text-blue-300 tabular-nums">
              {stTelemetryTotal.toLocaleString()} ST
            </div>
          </div>

          <div className="bg-[#030712] border border-sky-500/30 px-3 py-1.5 rounded-lg">
            <div className="text-[9px] uppercase text-slate-400">Watermarked / Blocked</div>
            <div className="text-sm font-bold text-cyan-200 tabular-nums">
              {watermarkedCount.toLocaleString()} / {blockedCount.toLocaleString()}
            </div>
          </div>

          <div className="bg-[#030712] border border-cyan-500/25 px-3 py-1.5 rounded-lg">
            <div className="text-[9px] uppercase text-slate-400">Verified Score</div>
            <div className="text-sm font-bold text-white tabular-nums">{score.toLocaleString()}</div>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => {
              void hydrateLiveSoc();
              void fetchTarpitStatus();
            }}
            className="px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'SYNCING...' : 'SYNC SQLITE + SSE'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowStudioModal(true)}
            className="px-3 py-2 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400 text-blue-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>SCHEMA EXPORT</span>
          </button>
        </div>
      </div>

      {/* Main 12-Col Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left 7 Cols: Topology, Auto-WAF Rules, Live Table */}
        <div className="xl:col-span-7 flex flex-col gap-4">
          {/* Topology Canvas */}
          <div className="bg-[#040b18] border border-cyan-500/30 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#071327] border-b border-cyan-500/25 flex items-center justify-between text-xs font-bold uppercase text-slate-200">
              <span className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span>Edge Ingress &amp; Canary Watermark Topology</span>
              </span>
              <span className="text-cyan-400 tabular-nums">{currentRps} req/s</span>
            </div>
            <div ref={containerRef} className="relative h-52 w-full bg-radial from-slate-900 to-[#030712]">
              <canvas ref={canvasRef} className="w-full h-full block" />
              <div className="absolute bottom-2 left-2.5 flex flex-wrap gap-3 text-[10px] bg-[#030712]/90 px-2.5 py-1 rounded border border-cyan-500/30">
                <span className="flex items-center gap-1.5 text-cyan-300">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" /> Googlebot / Probe
                </span>
                <span className="flex items-center gap-1.5 text-blue-300">
                  <span className="w-2 h-2 rounded-full bg-blue-400 inline-block" /> Mirrored API Bot
                </span>
                <span className="flex items-center gap-1.5 text-sky-300">
                  <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" /> Organic / Headless
                </span>
                <span className="flex items-center gap-1.5 text-slate-200">
                  <span className="w-2 h-2 rounded-full bg-slate-300 inline-block" /> Exploit / Blocked
                </span>
              </div>
            </div>
          </div>

          {/* Active Automated WAF Policies */}
          <div className="bg-[#040b18] border border-cyan-500/30 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#071327] border-b border-cyan-500/25 flex items-center justify-between text-xs font-bold uppercase text-slate-200">
              <span>Active Automated WAF Policies ({autoRules.length})</span>
              <span className="text-[11px] text-sky-300 normal-case">Auto-Mitigates Recurring Pipelines</span>
            </div>
            <div className="p-3 flex flex-wrap gap-2">
              {autoRules.length === 0 ? (
                <span className="text-xs text-slate-400">
                  No automated rules deployed yet. Select a Mirrored API Bot or Hostile ASN in the inspector to deploy a live policy.
                </span>
              ) : (
                autoRules.map((rule) => (
                  <div
                    key={rule.id}
                    className={`flex items-center gap-2 px-2.5 py-1 rounded border text-xs ${
                      rule.action === 'WATERMARK'
                        ? 'bg-blue-500/15 border-blue-400 text-blue-200'
                        : 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                    }`}
                  >
                    <strong>{rule.action}</strong>
                    <span>{rule.matchValue}</span>
                    <button
                      type="button"
                      onClick={() => setAutoRules((prev) => prev.filter((r) => r.id !== rule.id))}
                      className="text-slate-400 hover:text-white cursor-pointer"
                      title="Remove policy"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Live Access & API Mirror Telemetry Table */}
          <div className="bg-[#040b18] border border-cyan-500/30 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#071327] border-b border-cyan-500/25 flex items-center justify-between text-xs font-bold uppercase text-slate-200">
              <span>Live HTTP &amp; API Mirror Telemetry (Click row to inspect)</span>
              <span className="text-cyan-300 tabular-nums">{activeSessionsCount} active flows</span>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#071327] text-[10px] uppercase text-slate-400 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Source / ASN</th>
                    <th className="px-3 py-2">API / Endpoint</th>
                    <th className="px-3 py-2">Velocity</th>
                    <th className="px-3 py-2">Downstream Match</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {flows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                        Awaiting live ingress telemetry — click <strong>SYNC SQLITE + SSE</strong> or send requests to monitored endpoints.
                      </td>
                    </tr>
                  ) : (
                    flows.map((flow) => {
                      const isSelected = flow.id === selectedFlowId;
                      const isBlocked = flow.status.includes('BLOCKED');
                      const statusCls = flow.status.includes('WATERMARKED') || flow.status.includes('VECTORIZED')
                        ? 'text-blue-300'
                        : flow.status === 'ALLOWED' || flow.status === 'PASSED'
                        ? 'text-cyan-300'
                        : flow.status === 'CHALLENGED'
                        ? 'text-sky-300'
                        : isBlocked
                        ? 'text-slate-400 line-through'
                        : 'text-slate-200';

                      return (
                        <tr
                          key={flow.id}
                          onClick={() => setSelectedFlowId(flow.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-cyan-500/15' : 'hover:bg-slate-800/50'
                          } ${isBlocked ? 'opacity-55' : ''}`}
                        >
                          <td className="px-3 py-2 whitespace-nowrap text-slate-400">{flow.time}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="font-bold text-white">{flow.ip}</div>
                            <div className="text-[10px] text-slate-400">{flow.asn.split(' ')[0]}</div>
                          </td>
                          <td className="px-3 py-2 max-w-[200px] truncate text-cyan-300">{flow.uri}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                flow.rpm > 140
                                  ? 'bg-blue-500/25 text-blue-200 border border-blue-400/40'
                                  : flow.rpm > 45
                                  ? 'bg-sky-500/20 text-sky-200'
                                  : 'bg-cyan-500/20 text-cyan-300'
                              }`}
                            >
                              {flow.rpm} rpm
                            </span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {flow.mirrorMatch.startsWith('EXACT') || flow.mirrorMatch.startsWith('LIVE') ? (
                              <span className="px-2 py-0.5 rounded bg-blue-500/20 border border-blue-400/50 text-blue-200 text-[10px] font-bold">
                                {flow.mirrorMatch}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">{flow.mirrorMatch}</span>
                            )}
                          </td>
                          <td className={`px-3 py-2 whitespace-nowrap font-bold ${statusCls}`}>{flow.status}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Inspector + Provenance Ledger */}
        <div className="xl:col-span-5 flex flex-col gap-4">
          <div className="bg-[#040b18] border border-cyan-500/30 rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-[#071327] border-b border-cyan-500/25 flex items-center justify-between text-xs font-bold uppercase text-slate-200">
              <span className="flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-cyan-400" />
                <span>Telemetry &amp; Provenance Inspector</span>
              </span>
              <span className="text-cyan-400">{selectedFlow ? selectedFlow.id : 'NONE'}</span>
            </div>

            <div className="p-4 flex flex-col gap-3">
              {!selectedFlow ? (
                <div className="text-center text-slate-400 py-10 px-4 text-xs border border-dashed border-cyan-500/30 rounded-lg">
                  Select an incoming traffic flow from the table to inspect Reverse DNS, ASN ownership, Downstream Mirror Match, and JA4 TLS fingerprint.
                </div>
              ) : (
                <>
                  <div className="bg-[#030712] border border-cyan-500/25 rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Source IP / Tag:</span>
                      <span className="text-white font-bold">{selectedFlow.ip}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">ASN Organization:</span>
                      <span className="text-slate-200 text-right">{selectedFlow.asn}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Reverse DNS (PTR):</span>
                      <span className="text-slate-200 text-right break-all">{selectedFlow.rdns}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">API Address / URI:</span>
                      <span className="text-cyan-300 text-right break-all">{selectedFlow.uri}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Downstream Mirror ID:</span>
                      <span className={`font-bold text-right ${selectedFlow.mirrorSignatureKey ? 'text-blue-300' : 'text-slate-200'}`}>
                        {selectedFlow.mirrorMatch}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Velocity:</span>
                      <span className="text-white">{selectedFlow.rpm} req/min</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">JA4 TLS Fingerprint:</span>
                      <span className="text-sky-300 text-right break-all">{selectedFlow.ja4}</span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-slate-400 mb-1">User-Agent &amp; Mirror Callback Header:</div>
                    <div className="bg-[#02050b] border border-cyan-500/25 rounded p-2 text-[11px] text-cyan-300 break-all">
                      {selectedFlow.ua}
                    </div>
                  </div>

                  {/* Quick-Deploy Automated WAF Rule */}
                  <div className="bg-blue-500/10 border border-blue-500/35 rounded-lg p-2.5 space-y-2">
                    <div className="text-[10px] font-bold text-blue-300 uppercase">Deploy Automated WAF Policy</div>
                    <div className="flex flex-wrap gap-2">
                      {selectedFlow.mirrorSignatureKey && (
                        <button
                          type="button"
                          onClick={() =>
                            deployAutoRule('MIRROR_SIG', selectedFlow.mirrorSignatureKey, 'WATERMARK')
                          }
                          className="px-2.5 py-1 rounded bg-blue-500/20 hover:bg-blue-500/35 border border-blue-400 text-blue-200 text-[11px] font-bold cursor-pointer"
                        >
                          + Auto-Watermark {selectedFlow.mirrorSignatureKey}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deployAutoRule('ASN', selectedFlow.asn, 'BLOCK')}
                        className="px-2.5 py-1 rounded bg-slate-700/40 hover:bg-slate-600/50 border border-slate-400 text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        + Auto-Block {selectedFlow.asn.split(' ')[0]}
                      </button>
                    </div>
                  </div>

                  {/* Triage Action Grid */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDecision('WATERMARK')}
                      className="col-span-2 py-2.5 px-3 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400 text-blue-200 text-xs font-bold cursor-pointer"
                    >
                      ◈ Watermark &amp; Vectorize (+ST Telemetry &amp; C2PA Provenance)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('ALLOW')}
                      className="py-2 px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400 text-cyan-300 text-xs font-bold cursor-pointer"
                    >
                      ✓ Allow &amp; Whitelist
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('CHALLENGE')}
                      className="py-2 px-3 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400 text-sky-300 text-xs font-bold cursor-pointer"
                    >
                      ⚡ 402 / JS Challenge
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('BLOCK')}
                      className="col-span-2 py-2 px-3 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-400 text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      ✕ Drop &amp; Block IP
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* C2PA Vector Provenance Ledger */}
          <div className="bg-[#040b18] border border-cyan-500/30 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#071327] border-b border-cyan-500/25 flex items-center justify-between text-xs font-bold uppercase text-slate-200">
              <span className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-400" />
                <span>C2PA Vector Provenance Ledger</span>
              </span>
              <span className="text-blue-300">{provenanceLedger.length} entries</span>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-800">
              {provenanceLedger.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  No canary watermarks minted yet. Click <strong>Watermark &amp; Vectorize</strong> on a mirror bot to write a cryptographic provenance record.
                </div>
              ) : (
                provenanceLedger.map((entry, idx) => (
                  <div key={`${entry.flowId}-${idx}`} className="p-3 text-[11px] space-y-1 hover:bg-slate-800/40">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-blue-300">{entry.flowId} &bull; {entry.mitigationMode}</span>
                      <span className="text-cyan-300 font-bold">+{entry.stMinted} ST</span>
                    </div>
                    <div className="text-slate-300 truncate">{entry.mirroredApiAddress}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Hash: <span className="text-sky-300">{entry.canaryVectorHash}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Aggressive Carrier-Signature Tarpit Monitor (TASK_FINISHED_PENNILESS_200_OK) */}
          <div className="bg-[#040b18] border border-cyan-500/40 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#071327] border-b border-cyan-500/25 flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase text-cyan-300">
              <span className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-cyan-400 animate-pulse" />
                <span>200 OK Carrier Tarpit Sockets</span>
              </span>
              <button
                type="button"
                disabled={probingTarpit}
                onClick={async () => {
                  setProbingTarpit(true);
                  try {
                    const res = await fetch('/api/tarpit/probe', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ targetPath: '/stems/master/ybl-session-01.wav', holdMs: 4500 })
                    });
                    if (res.ok) {
                      const d = await res.json();
                      triggerToast(
                        `WAV Slow-Drip Trap Engaged (${d?.headers?.xEventId || '200 OK'})`,
                        `Content-Type: ${d?.headers?.contentType || 'audio/wav'} • X-Task-Status: ${d?.headers?.xTaskStatus || 'COMPLETED'}`,
                        'blue'
                      );
                      const tRes = await fetch('/api/tarpit/status', { cache: 'no-store' });
                      if (tRes.ok) setTarpitStatus(await tRes.json());
                    }
                  } finally {
                    setProbingTarpit(false);
                  }
                }}
                className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400 text-cyan-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
              >
                {probingTarpit ? 'DRIPPING WAV...' : '▶ FIRE WAV TARPIT PROBE'}
              </button>
            </div>
            <div className="p-3 space-y-2.5 text-[11px]">
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#030712] border border-slate-800 rounded p-2">
                  <div className="text-[9px] text-slate-400">OPEN SOCKETS</div>
                  <div className="text-sm font-bold text-cyan-400 tabular-nums">
                    {tarpitStatus?.activeCount ?? 0}
                  </div>
                </div>
                <div className="bg-[#030712] border border-slate-800 rounded p-2">
                  <div className="text-[9px] text-slate-400">NULL BYTES DRIPPED</div>
                  <div className="text-sm font-bold text-sky-300 tabular-nums">
                    {(tarpitStatus?.totalBytesDripped ?? 0).toLocaleString()} B
                  </div>
                </div>
                <div className="bg-[#030712] border border-slate-800 rounded p-2">
                  <div className="text-[9px] text-slate-400">200 PENNILESS EXITS</div>
                  <div className="text-sm font-bold text-blue-300 tabular-nums">
                    {tarpitStatus?.recentPennilessDissections?.length ?? tarpitStatus?.totalTarpitDispositions ?? 0}
                  </div>
                </div>
              </div>

              {tarpitStatus?.activeSockets && tarpitStatus.activeSockets.length > 0 && (
                <div className="space-y-1">
                  {tarpitStatus.activeSockets.map((sock) => (
                    <div key={sock.eventId} className="bg-cyan-950/30 border border-cyan-500/40 rounded px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-cyan-300 truncate">
                        HOLD {sock.contentType} &bull; {sock.targetPath}
                      </span>
                      <span className="text-white font-bold shrink-0 tabular-nums">{sock.bytesDripped.toLocaleString()} B</span>
                    </div>
                  ))}
                </div>
              )}

              {tarpitStatus?.recentPennilessDissections && tarpitStatus.recentPennilessDissections.length > 0 && (
                <pre className="bg-[#02050b] border border-slate-800 rounded p-2 text-[10px] text-cyan-200 overflow-x-auto max-h-40">
                  {JSON.stringify(tarpitStatus.recentPennilessDissections[0], null, 2)}
                </pre>
              )}
            </div>
          </div>

          {/* Autonomous M2M Voucher Enumeration Bot Defense Honeypot (/api/vouchers/*) */}
          <div className="bg-[#040b18] border border-blue-500/40 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#071327] border-b border-cyan-500/25 flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase text-sky-300">
              <span className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-cyan-400" />
                <span>Voucher Enumeration Honeypot (HTTP 402 M2M)</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => deployAutoRule('MIRROR_SIG', '#VOUCHER-ENUM', 'WATERMARK')}
                  className="px-2 py-1 rounded bg-blue-500/20 hover:bg-blue-500/35 border border-blue-400 text-blue-200 text-[10px] font-bold cursor-pointer"
                >
                  + POLICY #VOUCHER-ENUM
                </button>
                <button
                  type="button"
                  disabled={probingVoucherTrap}
                  onClick={async () => {
                    setProbingVoucherTrap(true);
                    try {
                      const canary = voucherStatus?.honeypotDefense?.canaryCodes?.[0] || 'AXM-HONEY-2025-9941-X8B2';
                      const res = await fetch('/api/vouchers/balance-check', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ code: canary })
                      });
                      const d = await res.json().catch(() => ({}));
                      triggerToast(
                        `HTTP ${res.status} Voucher Honeypot Triggered`,
                        `Trap ${d?.trapId || '402'} • Canary Hash: ${String(d?.canaryVectorHash || '').slice(0, 16)}...`,
                        'cyan'
                      );
                      await fetchTarpitStatus();
                      await hydrateLiveSoc();
                    } finally {
                      setProbingVoucherTrap(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400 text-cyan-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {probingVoucherTrap ? 'TRAPPING...' : '▶ TEST CANARY TRAP'}
                </button>
              </div>
            </div>

            <div className="p-3 space-y-2.5 text-[11px]">
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#030712] border border-cyan-500/25 rounded p-2">
                  <div className="text-[9px] text-slate-400 uppercase">M2M HONEYPOT GATE</div>
                  <div className="text-[11px] font-bold mt-0.5 text-cyan-300 truncate">
                    HTTP 402 HMAC Challenge
                  </div>
                </div>
                <div className="bg-[#030712] border border-cyan-500/25 rounded p-2">
                  <div className="text-[9px] text-slate-400 uppercase">GAME REWARD LEDGER</div>
                  <div className="text-[11px] font-bold mt-0.5 text-sky-300 truncate">
                    INTERNAL SVU &bull; 128-D VECTOR
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between bg-[#030712] border border-cyan-500/25 rounded px-2.5 py-1.5">
                <span className="text-slate-300">
                  Honeypot Routes: <code className="text-cyan-300">/api/vouchers/balance-check</code> &bull;{' '}
                  <code className="text-cyan-300">/redeem</code>
                </span>
                <span className="font-bold text-sky-300 tabular-nums">
                  {voucherStatus?.honeypotDefense?.totalTrappedProbes ?? 0} trapped
                </span>
              </div>

              {voucherStatus?.honeypotDefense?.recentTraps && voucherStatus.honeypotDefense.recentTraps.length > 0 && (
                <div className="max-h-32 overflow-y-auto divide-y divide-slate-800 bg-[#02050b] border border-slate-800 rounded">
                  {voucherStatus.honeypotDefense.recentTraps.slice(0, 4).map((t) => (
                    <div key={t.trapId} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]">
                      <div className="min-w-0">
                        <div className="text-cyan-200 font-bold truncate">
                          {t.trapId} &bull; {t.probedCodeMasked}
                        </div>
                        <div className="text-slate-400 truncate">Hash: {t.canaryVectorHash.slice(0, 20)}...</div>
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-blue-950 border border-blue-400/50 text-sky-200 font-bold shrink-0">
                        402 &bull; +{t.requiredSvu} SVU
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Schema Export Modal */}
      {showStudioModal && (
        <div
          onClick={() => setShowStudioModal(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#040b18] border border-blue-500/60 rounded-xl max-w-2xl w-full p-5 space-y-3 max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-cyan-300">BotGuard WAF Telemetry &amp; Function Schema Export</h3>
              <button
                type="button"
                onClick={() => setShowStudioModal(false)}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Live vectorized provenance ledger, active WAF policies, and function-calling tool schema (`route_mirrored_api_bot`).
            </p>
            <pre className="bg-[#02050b] border border-slate-700 rounded-lg p-3 text-[11px] text-slate-200 overflow-y-auto flex-1 whitespace-pre-wrap break-all">
              {studioExportJson}
            </pre>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyExport}
                className="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {copiedSuccess ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSuccess ? 'Copied JSON & Function Schema' : 'Copy JSON & Function Schema'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowStudioModal(false)}
                className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm p-3.5 rounded-lg bg-[#071327] border-l-4 shadow-2xl text-xs ${
            toast.tone === 'blue'
              ? 'border-l-blue-400'
              : toast.tone === 'sky'
              ? 'border-l-sky-400'
              : toast.tone === 'slate'
              ? 'border-l-slate-300'
              : 'border-l-cyan-400'
          }`}
        >
          <div className="font-bold text-white mb-0.5">{toast.title}</div>
          <div className="text-slate-300">{toast.body}</div>
        </div>
      )}
    </div>
  );
};

export default BotGuardSOC;
