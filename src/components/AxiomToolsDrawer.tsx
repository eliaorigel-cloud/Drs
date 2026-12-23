import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Cpu,
  ShieldCheck,
  FileText,
  Code2,
  Cloud,
  HardDrive,
  GitBranch,
  Database,
  Copy,
  Check,
  Download,
  ExternalLink,
  RefreshCw,
  ArrowRight,
  Clock,
  CheckCircle2
} from 'lucide-react';
import { VectorizationEngineContainer } from './VectorizationEngineContainer';
import { VectorSanitizationDeck } from './VectorSanitizationDeck';
import { GoogleDriveArchiverPanel } from './GoogleDriveArchiverPanel';

export type AxiomToolId =
  | 'vectorize'
  | 'sanitization'
  | 'manifest'
  | 'edge-snippet'
  | 'cloudflare-kit'
  | 'drive-archiver'
  | 'multihop-router'
  | 'ledger-viewer';

interface AxiomToolsDrawerProps {
  isOpen: boolean;
  activeTool: AxiomToolId;
  onSelectTool: (tool: AxiomToolId) => void;
  onClose: () => void;
  onOpenProvenanceModal: () => void;
  onOpenGenesisVaultModal: () => void;
  onOpenOpticalMonitor: () => void;
  onOpenFieldGuide: () => void;
  onOpenHandGate: () => void;
}

const TOOL_ITEMS: Array<{
  id: AxiomToolId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'vectorize',
    label: 'Vectorize',
    description: '128-D ST Vectorization & Origin Beacon Engine',
    icon: Cpu
  },
  {
    id: 'sanitization',
    label: 'Sanitization',
    description: 'Vector Sanitization & Non-Terminating Holding Stream',
    icon: ShieldCheck
  },
  {
    id: 'manifest',
    label: 'Manifest',
    description: 'Forensic Telemetry Manifest, C2PA & Genesis 128-D Vault',
    icon: FileText
  },
  {
    id: 'edge-snippet',
    label: 'Edge Snippet',
    description: 'Production Catch-All Vector Gate & Slow-Drip Drain Code',
    icon: Code2
  },
  {
    id: 'cloudflare-kit',
    label: 'Cloudflare Kit',
    description: 'Pages & Worker Drop-In ZIP Bundles for Perimeter Domains',
    icon: Cloud
  },
  {
    id: 'drive-archiver',
    label: 'Drive Archiver',
    description: 'Google Drive Media Archiver & Publish Bundle Slimmer',
    icon: HardDrive
  },
  {
    id: 'multihop-router',
    label: 'Multi-Hop Router',
    description: 'Deterministic M2M Checkpoint Router & On-Chain Specs',
    icon: GitBranch
  },
  {
    id: 'ledger-viewer',
    label: 'Ledger Viewer',
    description: 'PartnerFlow SHA-256 Chain, 128-D Vector Vault & M2M Logs',
    icon: Database
  }
];

/* -------------------------------------------------------------------------- */
/* 3. INLINE FORENSIC MANIFEST & PROVENANCE TOOL                              */
/* -------------------------------------------------------------------------- */
const InlineManifestTool: React.FC<{
  onOpenProvenanceModal: () => void;
  onOpenGenesisVaultModal: () => void;
  onOpenOpticalMonitor: () => void;
  onOpenFieldGuide: () => void;
  onOpenHandGate: () => void;
}> = ({
  onOpenProvenanceModal,
  onOpenGenesisVaultModal,
  onOpenOpticalMonitor,
  onOpenFieldGuide,
  onOpenHandGate
}) => {
  const [manifestData, setManifestData] = useState<any>(null);
  const [treasuryAudit, setTreasuryAudit] = useState<any>(null);
  const [svuHealth, setSvuHealth] = useState<any>(null);
  const [subTab, setSubTab] = useState<'overview' | 'canaries' | 'json'>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  const loadManifest = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, tRes, sRes] = await Promise.all([
        fetch('/api/forensic-manifest', { cache: 'no-store' }),
        fetch('/api/v1/audit/treasury', { cache: 'no-store' }),
        fetch('/api/audit/svu-health', { cache: 'no-store' })
      ]);
      if (mRes.ok) setManifestData(await mRes.json());
      if (tRes.ok) setTreasuryAudit(await tRes.json());
      if (sRes.ok) setSvuHealth(await sRes.json());
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadManifest();
  }, [loadManifest]);

  const handleCopy = () => {
    const payload = { manifest: manifestData, treasuryAudit, svuHealth };
    navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const internalSt = Number(treasuryAudit?.internalTelemetryClaims?.totalSt ?? 0);
  const internalSvu = Number(treasuryAudit?.internalTelemetryClaims?.totalSvu ?? 0);
  const activeCells = Number(treasuryAudit?.activeHoldingCells ?? 0);

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Forensic Telemetry Manifest &amp; Provenance Suite</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            SHA-256 conformity records · C2PA v2.0 provenance · Live SVU schema state
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadManifest()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied JSON' : 'Copy JSON'}</span>
          </button>
        </div>
      </div>

      {/* Specialized Provenance & Console Launchers */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenProvenanceModal}
          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          Open C2PA Provenance Injector
        </button>
        <button
          type="button"
          onClick={onOpenGenesisVaultModal}
          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          Open Genesis 128-D Vault
        </button>
        <button
          type="button"
          onClick={onOpenOpticalMonitor}
          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          Open Optical Video Monitor
        </button>
        <button
          type="button"
          onClick={onOpenHandGate}
          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          Optical Hand Challenge
        </button>
        <button
          type="button"
          onClick={onOpenFieldGuide}
          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          Open Field Guide
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800 w-fit">
        {[
          { id: 'overview', label: 'Manifest & SVU Health' },
          { id: 'canaries', label: 'Canary Tripwires' },
          { id: 'json', label: 'Raw JSON' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === t.id
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-xs text-slate-400">Internal Telemetry</div>
              <div className="text-xl font-semibold text-cyan-300 tabular-nums mt-1">
                {internalSt.toLocaleString()} ST
              </div>
              <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                {internalSvu.toFixed(1)} SVU · {activeCells} holding cells
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-xs text-slate-400">SVU Schema State</div>
              <div className="text-xl font-semibold text-emerald-300 tabular-nums mt-1">
                {svuHealth?.schemaVersion || 'svu-novelty-v2'}
              </div>
              <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                Minted {Number(svuHealth?.totalMinted ?? 0).toLocaleString()} / {Number(svuHealth?.cap ?? 10000).toLocaleString()} · Daily {svuHealth?.todayVectorCount ?? 0}/{svuHealth?.dailyVectorCap ?? 5}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-xs text-slate-400">Vectorize &amp; Drift Threshold</div>
              <div className="text-xl font-semibold text-sky-300 tabular-nums mt-1">
                Drift &ge; {svuHealth?.driftConfig?.pivotDriftThreshold ?? 0.15}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                getByIds: {svuHealth?.driftConfig?.vectorize?.sampleGetByIdsPassing ? 'Verified' : 'Standby'}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-slate-200">Registered Entity Matrix</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-300">
              <div>
                <div className="text-slate-500">Creator</div>
                <div className="font-medium text-white">Elia A. Martínez Contreras</div>
              </div>
              <div>
                <div className="text-slate-500">Operating Entity</div>
                <div className="font-medium text-white">YourBestLife LLC (Arizona)</div>
              </div>
              <div>
                <div className="text-slate-500">Technical Auditor</div>
                <div className="font-medium text-white">Gary A. Couch · CISSP #92912</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'canaries' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(manifestData?.canary_tripwires?.high_intent_discovery_queries || []).map((q: string) => (
            <div key={q} className="p-3 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
              <span className="font-mono text-cyan-300">&quot;{q}&quot;</span>
              <span className="text-xs text-slate-400">HTTP 402 Tripwire</span>
            </div>
          ))}
        </div>
      )}

      {subTab === 'json' && (
        <pre className="p-4 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-sky-200 overflow-auto max-h-[520px]">
          {JSON.stringify({ svuHealth, manifestData }, null, 2)}
        </pre>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. INLINE EDGE SNIPPET TOOL                                                */
/* -------------------------------------------------------------------------- */
const EDGE_VECTOR_GATE_SNIPPET = `/**
 * Multi-Domain Catch-All Honeypot Radar & Security Vector Tokenization Gate
 * Standard: SHA-256 Vector Provenance / HTTP 402 M2M Challenge
 */
const crypto = require('crypto');

const REGISTERED_DOMAINS = [
  'ybl250.online',
  'digitalrealmsciences.online',
  'yourbestlife250.com',
  'drsdairfna.online',
  'federalnationalassets.com'
];

function generateVectorIngressChallenge(svuAmount, targetPath, host) {
  const tokenHash = crypto
    .createHash('sha256')
    .update(\`\${host}:\${targetPath}:\${Date.now()}:\${crypto.randomBytes(8).toString('hex')}\`)
    .digest('hex')
    .slice(0, 10)
    .toUpperCase();
  const tokenId = \`TOKEN-VECTOR-\${tokenHash}\`;
  return {
    header: \`VectorToken id="\${tokenId}", svu="\${svuAmount.toFixed(1)}"\`,
    tokenId
  };
}

async function productionSecurityMiddleware(req, res, next) {
  const txHash = req.headers['x-payment-tx'];
  if (txHash) return next();

  const ua = req.headers['user-agent'] || '';
  const isCrawler = /bytespider|gptbot|claudebot|scrapy|python-requests|curl/i.test(ua);
  const isProtected = /^\\/(catalog|stems|vault|\\.env|admin|wp-login)/i.test(req.path);

  if (isProtected || isCrawler) {
    const challenge = generateVectorIngressChallenge(45.0, req.path, req.headers.host || 'edge');
    res.set('WWW-Authenticate', challenge.header);
    return res.status(402).json({
      error: 'Payment Required',
      protocol: 'M2M-HTTP-402',
      vectorTokenId: challenge.tokenId,
      instructions: 'Broadcast payment on-chain and retry with header: X-Payment-Tx: <txHash>'
    });
  }
  return next();
}

module.exports = { productionSecurityMiddleware, REGISTERED_DOMAINS };`;

const EDGE_SLOW_DRIP_SNIPPET = `/**
 * Non-Terminating Chunked WAV Silence Tarpit for Unauthorized Scrapers
 */
export function aggressiveBotDrain(req, res) {
  const maxBytes = 1024 * 1024 * 5;
  res.writeHead(200, {
    'Content-Type': 'audio/wav',
    'Transfer-Encoding': 'chunked',
    'Connection': 'keep-alive'
  });

  let bytesSent = 0;
  const dripInterval = setInterval(() => {
    if (bytesSent >= maxBytes || res.writableEnded) {
      clearInterval(dripInterval);
      res.end();
      return;
    }
    const chunk = Buffer.alloc(4096, 0);
    res.write(chunk);
    bytesSent += chunk.length;
  }, 1200);

  req.on('close', () => clearInterval(dripInterval));
}`;

const InlineEdgeSnippetTool: React.FC = () => {
  const [mode, setMode] = useState<'gate' | 'tarpit'>('gate');
  const [copied, setCopied] = useState(false);
  const activeCode = mode === 'gate' ? EDGE_VECTOR_GATE_SNIPPET : EDGE_SLOW_DRIP_SNIPPET;

  const copyCode = () => {
    navigator.clipboard.writeText(activeCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => setMode('gate')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'gate' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            telemetry-gate.cjs (HTTP 402 Gate)
          </button>
          <button
            type="button"
            onClick={() => setMode('tarpit')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'tarpit' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            drs-aggressive-hunter.js (Chunked WAV Drain)
          </button>
        </div>

        <button
          type="button"
          onClick={copyCode}
          className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied Snippet' : 'Copy Code'}</span>
        </button>
      </div>

      <pre className="p-4 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs text-sky-200 overflow-auto max-h-[600px] leading-relaxed">
        {activeCode}
      </pre>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. INLINE CLOUDFLARE KIT TOOL                                              */
/* -------------------------------------------------------------------------- */
type PreviewFileKey =
  | 'worker.js'
  | 'wrangler.toml'
  | 'waf-custom-rule.txt'
  | 'README-CLOUDFLARE-DEPLOY.md';

const DOMAIN_PRESETS = [
  'drsdairfna.online',
  'ybl250.online',
  'digitalrealmsciences.online',
  'federalnationalassets.com'
];

const InlineCloudflareKitTool: React.FC = () => {
  const [domainInput, setDomainInput] = useState<string>('drsdairfna.online');
  const [originInput, setOriginInput] = useState<string>(
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [manifest, setManifest] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [activeFile, setActiveFile] = useState<PreviewFileKey>('worker.js');
  const [copied, setCopied] = useState<boolean>(false);

  const loadKit = useCallback(async (domain: string, origin: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        domain: domain.trim() || 'drsdairfna.online',
        origin: origin.trim()
      });
      const res = await fetch(`/api/intel/cloudflare-kit/manifest?${qs.toString()}`, {
        cache: 'no-store'
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.ok) {
          setManifest(json);
          if (json.originUrl) setOriginInput(json.originUrl);
        }
      }
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKit(domainInput, originInput);
  }, []);

  const activeDomain = manifest?.domain || domainInput.trim() || 'drsdairfna.online';
  const activeOrigin = manifest?.originUrl || originInput.trim();
  const domainSlug = activeDomain.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  const qs = new URLSearchParams({ domain: activeDomain, origin: activeOrigin }).toString();

  const copyFile = () => {
    const content = manifest?.files?.[activeFile];
    if (!content) return;
    navigator.clipboard.writeText(content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white">Target Cloudflare Domain &amp; Origin URL</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {DOMAIN_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setDomainInput(preset);
                  void loadKit(preset, originInput);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap shrink-0 ${
                  activeDomain === preset
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs text-slate-400 mb-1">Domain</label>
            <input
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="md:col-span-6">
            <label className="block text-xs text-slate-400 mb-1">Origin App URL</label>
            <input
              type="text"
              value={originInput}
              onChange={(e) => setOriginInput(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-cyan-200"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadKit(domainInput, originInput)}
              className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Rebuild</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <a
          href={`/api/intel/cloudflare-kit/pages-dropin.zip?${qs}`}
          download={`${domainSlug}-cloudflare-pages-dropin.zip`}
          className="py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Download Pages Drop-In ZIP ({activeDomain})</span>
        </a>
        <a
          href={`/api/intel/cloudflare-kit/worker-bundle.zip?${qs}`}
          download={`${domainSlug}-cloudflare-worker-kit.zip`}
          className="py-2.5 px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Download Worker + Wrangler ZIP</span>
        </a>
      </div>

      {manifest?.files && (
        <div className="rounded-lg border border-slate-800 bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800 bg-slate-950">
            <div className="flex flex-wrap items-center gap-1">
              {(
                ['worker.js', 'wrangler.toml', 'waf-custom-rule.txt', 'README-CLOUDFLARE-DEPLOY.md'] as PreviewFileKey[]
              ).map((fileKey) => (
                <button
                  key={fileKey}
                  type="button"
                  onClick={() => setActiveFile(fileKey)}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    activeFile === fileKey
                      ? 'bg-slate-800 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {fileKey}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={copyFile}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy File'}</span>
            </button>
          </div>
          <pre className="p-4 text-xs font-mono text-sky-200 overflow-auto max-h-96">
            {manifest.files[activeFile]}
          </pre>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. INLINE MULTI-HOP ROUTER & ON-CHAIN SPECS TOOL                           */
/* -------------------------------------------------------------------------- */
const InlineMultiHopRouterTool: React.FC = () => {
  const [destDomain, setDestDomain] = useState<string>('ybl250.online');
  const [requiredHops, setRequiredHops] = useState<number>(3);
  const [recipient, setRecipient] = useState<string>('0xaeebfeaf8dc166ae1cd97d9af540e98d8f253c05');
  const [activeSession, setActiveSession] = useState<any>(null);
  const [routerStats, setRouterStats] = useState({
    totalSessions: 0,
    completedHandoffs: 0,
    totalHopsCleared: 0,
    totalSvuExtracted: 0
  });
  const [handoffResult, setHandoffResult] = useState<any>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');
  const [showSpecs, setShowSpecs] = useState<boolean>(false);
  const [specs, setSpecs] = useState<any>(null);

  const loadRouterState = useCallback(async () => {
    try {
      const [rtrRes, gateRes] = await Promise.all([
        fetch('/api/m2m-router/status', { cache: 'no-store' }),
        fetch('/api/m2m/payment-gate/status', { cache: 'no-store' })
      ]);
      if (gateRes.ok) {
        const g = await gateRes.json();
        if (g?.recipient) setRecipient(g.recipient);
      }
      if (rtrRes.ok) {
        const r = await rtrRes.json();
        if (r?.metrics) setRouterStats(r.metrics);
        if (Array.isArray(r?.recentSessions) && r.recentSessions.length > 0) {
          setActiveSession((curr: any) => {
            if (!curr) return r.recentSessions[0];
            return r.recentSessions.find((s: any) => s.sessionId === curr.sessionId) || curr;
          });
        }
      }
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    void loadRouterState();
  }, [loadRouterState]);

  const openRoute = async () => {
    setBusy(true);
    setNotice('');
    setHandoffResult(null);
    try {
      const res = await fetch('/api/m2m-router/session/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chain: 'ethereum',
          callerAddress: recipient,
          destinationDomain: destDomain,
          destinationPath: '/api/v1/m2m-task-complete',
          requiredHops
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        setActiveSession(data.session);
        setNotice(data.message || 'Headless M2M checkpoint route opened.');
        await loadRouterState();
      } else {
        setNotice(data?.error || 'Could not open route.');
      }
    } finally {
      setBusy(false);
    }
  };

  const advanceHop = async () => {
    if (!activeSession) return;
    setBusy(true);
    setNotice('');
    try {
      const res = await fetch(`/api/m2m-router/session/${activeSession.sessionId}/advance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stateProof: activeSession.nextHopChallenge?.expectedStateProof || ''
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        setActiveSession(data.session);
        setNotice(
          data.completed
            ? `Final Hop ${data.hopCompleted}/${data.requiredHops} verified. Signed handoff receipt unlocked.`
            : `Checkpoint Hop ${data.hopCompleted}/${data.requiredHops} cleared (+${data.svuAwarded} SVU).`
        );
        window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
      } else {
        setNotice(data?.error || 'Hop verification failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const extendTtl = async () => {
    if (!activeSession) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/m2m-router/session/${activeSession.sessionId}/extend-ttl`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extensionUnits: 1, solveTtlChallenge: true })
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        setActiveSession(data.session);
        setNotice(`TTL extended +${data.extendedSeconds}s (+${data.svuAwarded} SVU).`);
      }
    } finally {
      setBusy(false);
    }
  };

  const executeHandoff = async () => {
    if (!activeSession?.handoffUrl) return;
    setBusy(true);
    try {
      const res = await fetch(activeSession.handoffUrl);
      const data = await res.json();
      if (res.ok && data?.ok) {
        setHandoffResult(data);
        setNotice(`Handoff authorized -> ${data.targetDestinationUrl}`);
        await loadRouterState();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleSpecs = async () => {
    const next = !showSpecs;
    setShowSpecs(next);
    if (next && !specs) {
      try {
        const res = await fetch('/api/m2m-router/contracts');
        if (res.ok) setSpecs(await res.json());
      } catch {}
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Headless M2M Multi-Hop Checkpoint Router</h3>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {routerStats.totalSessions} routes logged · {routerStats.totalHopsCleared} hops cleared · {routerStats.completedHandoffs} handoffs · +{routerStats.totalSvuExtracted} SVU
          </p>
        </div>
        <button
          type="button"
          onClick={() => void toggleSpecs()}
          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{showSpecs ? 'Hide Solidity / Anchor / BigQuery SQL' : 'View Solidity / Anchor / BigQuery SQL'}</span>
        </button>
      </div>

      <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-6">
            <label className="block text-xs text-slate-400 mb-1">Destination Domain</label>
            <select
              value={destDomain}
              onChange={(e) => setDestDomain(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            >
              <option value="ybl250.online">ybl250.online</option>
              <option value="digitalrealmsciences.online">digitalrealmsciences.online</option>
              <option value="yourbestlife250.com">yourbestlife250.com</option>
              <option value="drsdairfna.online">drsdairfna.online</option>
              <option value="federalnationalassets.com">federalnationalassets.com</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Hops</label>
            <select
              value={requiredHops}
              onChange={(e) => setRequiredHops(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            >
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
              <option value={5}>5</option>
            </select>
          </div>
          <div className="md:col-span-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => void openRoute()}
              className="w-full py-2 px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400 text-cyan-200 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              Initialize Headless M2M Route
            </button>
          </div>
        </div>

        {notice && (
          <div className="px-3 py-2 rounded-lg bg-slate-950 border border-cyan-500/40 text-cyan-200">
            {notice}
          </div>
        )}

        {activeSession && (
          <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-white font-semibold">{activeSession.sessionId}</div>
              <div className="flex items-center gap-2 text-xs tabular-nums">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-cyan-300">
                  TTL: {activeSession.completed ? 'Completed' : `${activeSession.ttlRemainingSec}s`}
                </span>
                {!activeSession.completed && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void extendTtl()}
                    className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 text-xs cursor-pointer whitespace-nowrap shrink-0"
                  >
                    +120s Extend TTL
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {Array.from({ length: activeSession.requiredHops }, (_, i) => i + 1).map((hopNum) => {
                const cleared = activeSession.currentHop >= hopNum;
                return (
                  <React.Fragment key={hopNum}>
                    <div
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ${
                        cleared
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      {cleared && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-300" />}
                      <span>Hop {hopNum}/{activeSession.requiredHops}</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-600" />
                  </React.Fragment>
                );
              })}
              <div className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-xs text-slate-300">
                Handoff &rarr; {activeSession.destinationDomain}
              </div>
            </div>

            {!activeSession.completed ? (
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void advanceHop()}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400 text-sky-200 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  Execute State-Proof Hop #{activeSession.currentHop + 1}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <code className="text-xs text-cyan-300 truncate max-w-md">{activeSession.handoffReceiptToken}</code>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void executeHandoff()}
                  className="px-3.5 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  Verify &amp; Execute Domain Handoff
                </button>
              </div>
            )}

            {handoffResult && (
              <pre className="p-3 rounded bg-black/80 border border-slate-800 text-xs font-mono text-cyan-200 overflow-auto max-h-40">
                {JSON.stringify(handoffResult, null, 2)}
              </pre>
            )}
          </div>
        )}
      </div>

      {showSpecs && specs && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
            <div className="font-semibold text-cyan-300">Solidity Checkpoint Router</div>
            <pre className="p-2.5 rounded bg-slate-950 text-xs font-mono text-slate-300 overflow-auto max-h-48">
              {specs?.solidityContract?.source || ''}
            </pre>
          </div>
          <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
            <div className="font-semibold text-sky-300">Solana Anchor Program</div>
            <pre className="p-2.5 rounded bg-slate-950 text-xs font-mono text-slate-300 overflow-auto max-h-48">
              {specs?.solanaAnchorProgram?.source || ''}
            </pre>
          </div>
          <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
            <div className="font-semibold text-cyan-300">Ethereum BigQuery Time-Partitioned SQL</div>
            <pre className="p-2.5 rounded bg-slate-950 text-xs font-mono text-slate-300 overflow-auto max-h-44">
              {specs?.bigQueryTelemetryQueries?.ethereumGasBudgetAndTracesSql || ''}
            </pre>
          </div>
          <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
            <div className="font-semibold text-sky-300">Solana BigQuery Time-Partitioned SQL</div>
            <pre className="p-2.5 rounded bg-slate-950 text-xs font-mono text-slate-300 overflow-auto max-h-44">
              {specs?.bigQueryTelemetryQueries?.solanaPriorityFeeAndCpiSql || ''}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. INLINE LEDGER VIEWER TOOL                                               */
/* -------------------------------------------------------------------------- */
type DrawerLedgerTab = 'PARTNERFLOW' | 'VECTOR_VAULT' | 'M2M_LOG' | 'DOMAIN_EFFICIENCY' | 'ASN_EFFICIENCY';

const InlineLedgerViewerTool: React.FC = () => {
  const [tab, setTab] = useState<DrawerLedgerTab>('PARTNERFLOW');
  const [partnerflow, setPartnerflow] = useState<any>(null);
  const [efficiency, setEfficiency] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sealing, setSealing] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');

  const loadLedgers = useCallback(async () => {
    setLoading(true);
    try {
      const [pfRes, effRes] = await Promise.all([
        fetch('/api/ledger/partnerflow/status', { cache: 'no-store' }),
        fetch('/api/telemetry/efficiency?limit=50', { cache: 'no-store' })
      ]);
      if (pfRes.ok) setPartnerflow(await pfRes.json());
      if (effRes.ok) setEfficiency(await effRes.json());
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLedgers();
  }, [loadLedgers]);

  const sealCheckpoint = async () => {
    setSealing(true);
    setNotice('');
    try {
      const res = await fetch('/api/ledger/partnerflow/checkpoint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: 'drsdairfna.online',
          note: 'Operator SHA-256 ledger integrity checkpoint'
        })
      });
      const data = await res.json();
      if (data?.ok && data?.report) {
        setPartnerflow(data.report);
        setNotice(`Sealed checkpoint #${data.checkpoint.seq} (${data.report.chainIntegrityErrors} chain errors).`);
      }
    } finally {
      setSealing(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
          {[
            { id: 'PARTNERFLOW', label: `PartnerFlow Chain (${partnerflow?.totalEvents ?? 0})` },
            { id: 'VECTOR_VAULT', label: `128-D Vector Vault (${efficiency?.vectorLedger?.length ?? 0})` },
            { id: 'M2M_LOG', label: `M2M Interactions (${efficiency?.recentM2mInteractions?.length ?? 0})` },
            { id: 'DOMAIN_EFFICIENCY', label: `Domains (${efficiency?.domainEfficiency?.length ?? 0})` },
            { id: 'ASN_EFFICIENCY', label: `ASN Vectors (${efficiency?.asnEfficiency?.length ?? 0})` }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as DrawerLedgerTab)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                tab === t.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadLedgers()}
          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Ledgers</span>
        </button>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-lg bg-slate-900 border border-cyan-500/40 text-cyan-200">
          {notice}
        </div>
      )}

      {tab === 'PARTNERFLOW' && partnerflow && (
        <div className="space-y-4">
          <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">
                PartnerFlow Append-Only SHA-256 Hash-Chained Ledger
              </div>
              <div className="text-xs text-slate-400 tabular-nums">
                {partnerflow.totalEvents} events · Integrity: {partnerflow.verified ? 'Verified (0 errors)' : `${partnerflow.chainIntegrityErrors} errors`} · Head: <code className="text-cyan-300">{partnerflow.headHash?.slice(0, 20)}...</code>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={sealing}
                onClick={() => void sealCheckpoint()}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400 text-cyan-200 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                {sealing ? 'Sealing...' : 'Seal SHA-256 Checkpoint'}
              </button>
              <a
                href="/api/ledger/partnerflow/download"
                download="partnerflow-ledger.jsonl"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSONL</span>
              </a>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-900 border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">Seq</th>
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Event Type</th>
                  <th className="py-2.5 px-3">Domain</th>
                  <th className="py-2.5 px-3">SHA-256 Event Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(partnerflow.recentEvents || []).map((ev: any) => (
                  <tr key={ev.eventId || ev.seq} className="hover:bg-slate-900/60">
                    <td className="py-2 px-3 tabular-nums font-mono text-cyan-300">#{ev.seq}</td>
                    <td className="py-2 px-3 tabular-nums text-slate-400">{new Date(ev.timestamp).toLocaleString()}</td>
                    <td className="py-2 px-3 font-medium text-white">{ev.type}</td>
                    <td className="py-2 px-3 text-slate-300">{ev.domain}</td>
                    <td className="py-2 px-3 font-mono text-slate-400">{ev.eventHash?.slice(0, 24)}...</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'VECTOR_VAULT' && (
        <div className="overflow-x-auto rounded-lg border border-slate-800 max-h-[520px] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3">Vector Token ID</th>
                <th className="py-2.5 px-3">Target Domain &amp; Path</th>
                <th className="py-2.5 px-3 text-right">Dims</th>
                <th className="py-2.5 px-3 text-right">SVU Extracted</th>
                <th className="py-2.5 px-3">SHA-256 Structural Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(efficiency?.vectorLedger || []).map((v: any) => (
                <tr key={`${v.vectorTokenId}-${v.timestamp}`} className="hover:bg-slate-900/60">
                  <td className="py-2 px-3 font-mono text-cyan-300">{v.vectorTokenId}</td>
                  <td className="py-2 px-3 text-white truncate max-w-xs">{v.targetDomain}{v.targetPath}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-sky-300">{v.dimensions}-D</td>
                  <td className="py-2 px-3 text-right tabular-nums font-semibold text-cyan-300">+{Number(v.minedSvu || 0).toFixed(1)} SVU</td>
                  <td className="py-2 px-3 font-mono text-slate-400">{v.structuralHash?.slice(0, 20)}...</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'M2M_LOG' && (
        <div className="overflow-x-auto rounded-lg border border-slate-800 max-h-[520px] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3">Time</th>
                <th className="py-2.5 px-3">Protocol</th>
                <th className="py-2.5 px-3">Endpoint &amp; Actor</th>
                <th className="py-2.5 px-3 text-right">HTTP</th>
                <th className="py-2.5 px-3 text-right">SVU</th>
                <th className="py-2.5 px-3">Disposition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(efficiency?.recentM2mInteractions || []).map((m: any) => (
                <tr key={m.interactionId} className="hover:bg-slate-900/60">
                  <td className="py-2 px-3 tabular-nums text-slate-400 whitespace-nowrap">{new Date(m.timestamp).toLocaleTimeString()}</td>
                  <td className="py-2 px-3 font-medium text-cyan-300">{m.protocol}</td>
                  <td className="py-2 px-3 text-white truncate max-w-xs">{m.domain}{m.endpoint} · {m.actorLabel}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-sky-300">{m.httpStatus}</td>
                  <td className="py-2 px-3 text-right tabular-nums text-cyan-300">+{Number(m.extractedSvu || 0).toFixed(1)}</td>
                  <td className="py-2 px-3 text-slate-300">{m.disposition}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'DOMAIN_EFFICIENCY' && (
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-900 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3">Protected Domain</th>
                <th className="py-2.5 px-3 text-right">Hits</th>
                <th className="py-2.5 px-3 text-right">Bots</th>
                <th className="py-2.5 px-3 text-right">402 Tolls</th>
                <th className="py-2.5 px-3 text-right">SVU Extracted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(efficiency?.domainEfficiency || []).map((row: any) => (
                <tr key={row.domain} className="hover:bg-slate-900/60">
                  <td className="py-2.5 px-3 font-medium text-cyan-300">{row.domain}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{row.hits.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{row.bots.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{row.tolls.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-cyan-300">{row.svuExtracted.toLocaleString()} SVU</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ASN_EFFICIENCY' && (
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-900 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3">ASN / Entity</th>
                <th className="py-2.5 px-3">Vector Token ID</th>
                <th className="py-2.5 px-3 text-right">Probes</th>
                <th className="py-2.5 px-3 text-right">Total SVU Mined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(efficiency?.asnEfficiency || []).map((row: any) => (
                <tr key={row.id} className="hover:bg-slate-900/60">
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-white">{row.name}</div>
                    <div className="text-slate-400">{row.primaryAsn} · {row.corporateOwner}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-300">{row.tokenId}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{row.totalHits.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-cyan-300">{row.totalSvuMined.toLocaleString()} SVU</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* MAIN COLLAPSIBLE TOOLS DRAWER                                              */
/* -------------------------------------------------------------------------- */
export const AxiomToolsDrawer: React.FC<AxiomToolsDrawerProps> = ({
  isOpen,
  activeTool,
  onSelectTool,
  onClose,
  onOpenProvenanceModal,
  onOpenGenesisVaultModal,
  onOpenOpticalMonitor,
  onOpenFieldGuide,
  onOpenHandGate
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeMeta = TOOL_ITEMS.find((t) => t.id === activeTool) || TOOL_ITEMS[0];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="Axiom Secondary Tools Drawer"
        className="relative w-full max-w-6xl h-full bg-slate-950 border-l border-slate-800 shadow-2xl flex flex-col overflow-hidden text-slate-100"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800 bg-slate-950 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white truncate">
              Tools &middot; {activeMeta.label}
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {activeMeta.description}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close Tools</span>
          </button>
        </div>

        {/* Drawer Body: Left Tool Selector Rail + Active Tool Workspace */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          <nav
            aria-label="Secondary tools"
            className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-950 p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto"
          >
            {TOOL_ITEMS.map((item) => {
              const Icon = item.icon;
              const selected = item.id === activeTool;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTool(item.id)}
                  className={`px-3 py-2.5 rounded-lg text-left text-xs font-medium transition-colors flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${selected ? 'text-cyan-300' : 'text-slate-500'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 bg-slate-950">
            {activeTool === 'vectorize' && (
              <VectorizationEngineContainer
                onNavigateView={() => {}}
                onOpenFieldGuide={onOpenFieldGuide}
              />
            )}

            {activeTool === 'sanitization' && <VectorSanitizationDeck />}

            {activeTool === 'manifest' && (
              <InlineManifestTool
                onOpenProvenanceModal={onOpenProvenanceModal}
                onOpenGenesisVaultModal={onOpenGenesisVaultModal}
                onOpenOpticalMonitor={onOpenOpticalMonitor}
                onOpenFieldGuide={onOpenFieldGuide}
                onOpenHandGate={onOpenHandGate}
              />
            )}

            {activeTool === 'edge-snippet' && <InlineEdgeSnippetTool />}

            {activeTool === 'cloudflare-kit' && <InlineCloudflareKitTool />}

            {activeTool === 'drive-archiver' && <GoogleDriveArchiverPanel />}

            {activeTool === 'multihop-router' && <InlineMultiHopRouterTool />}

            {activeTool === 'ledger-viewer' && <InlineLedgerViewerTool />}
          </div>
        </div>
      </aside>
    </div>
  );
};
