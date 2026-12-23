import React, { useState, useEffect, useCallback } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  FileCode,
  FolderArchive,
  Globe,
  RefreshCw,
  ShieldCheck,
  X
} from 'lucide-react';

interface CloudflareDeployModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type PreviewFileKey =
  | 'worker.js'
  | 'wrangler.toml'
  | 'waf-custom-rule.txt'
  | 'README-CLOUDFLARE-DEPLOY.md';

interface KitManifestResponse {
  ok: boolean;
  domain: string;
  workerProjectName: string;
  originUrl: string;
  generatedAt: string;
  receivers: {
    eth: string;
    sol: string;
  };
  files: Record<PreviewFileKey, string>;
}

const DOMAIN_PRESETS = [
  'drsdairfna.online',
  'ybl250.online',
  'digitalrealmsciences.online',
  'federalnationalassets.com'
];

export const CloudflareDeployModal: React.FC<CloudflareDeployModalProps> = ({ isOpen, onClose }) => {
  const [domainInput, setDomainInput] = useState<string>('drsdairfna.online');
  const [originInput, setOriginInput] = useState<string>(
    'https://ais-pre-3dxnxkk562adftikkcj3p3-858207271457.us-east1.run.app'
  );
  const [manifest, setManifest] = useState<KitManifestResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<PreviewFileKey>('worker.js');
  const [copiedKey, setCopiedKey] = useState<string>('');

  const loadManifest = useCallback(async (targetDomain: string, targetOrigin: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        domain: targetDomain.trim() || 'drsdairfna.online',
        origin: targetOrigin.trim()
      });
      const res = await fetch(`/api/intel/cloudflare-kit/manifest?${qs.toString()}`, {
        cache: 'no-store'
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.ok) {
          setManifest(json);
          if (json.originUrl) {
            setOriginInput(json.originUrl);
          }
        }
      }
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      const detectedOrigin =
        typeof window !== 'undefined' && window.location.origin.startsWith('https://')
          ? window.location.origin
          : originInput;
      void loadManifest(domainInput, detectedOrigin);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeDomain = manifest?.domain || domainInput.trim() || 'drsdairfna.online';
  const activeOrigin = manifest?.originUrl || originInput.trim();
  const domainSlug = activeDomain.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();

  const buildQuery = () =>
    new URLSearchParams({
      domain: activeDomain,
      origin: activeOrigin
    }).toString();

  const pagesZipUrl = `/api/intel/cloudflare-kit/pages-dropin.zip?${buildQuery()}`;
  const workerZipUrl = `/api/intel/cloudflare-kit/worker-bundle.zip?${buildQuery()}`;
  const fileUrl = (filename: string) =>
    `/api/intel/cloudflare-kit/file/${encodeURIComponent(filename)}?${buildQuery()}`;

  const handleCopy = async (label: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey(''), 2200);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-sm">
      <div className="bg-slate-950 border border-amber-400/50 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl font-mono text-slate-100">
        {/* HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-900/95">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-black text-white tracking-wide">
                  CLOUDFLARE DROP-IN DEPLOYMENT KIT // {activeDomain.toUpperCase()}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold text-emerald-300">
                  COUNTER-SPOOF + 3X X402 SURGE READY
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Download ready-to-drop Cloudflare Pages &amp; Worker bundles pre-wired to your Trust Wallet ETH/SOL receivers and published backend.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            title="Close deployment kit"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* DOMAIN & PUBLISHED ORIGIN CONFIGURATION */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                <span>Target Cloudflare Domain &amp; Published Origin App URL</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {DOMAIN_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDomainInput(preset);
                      void loadManifest(preset, originInput);
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                      activeDomain === preset
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="block text-[10px] text-slate-400 uppercase mb-1">
                  Cloudflare Domain
                </label>
                <input
                  type="text"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="drsdairfna.online"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="md:col-span-6">
                <label className="block text-[10px] text-slate-400 uppercase mb-1">
                  Published Full-Stack Origin URL (After Clicking Publish in AI Studio)
                </label>
                <input
                  type="text"
                  value={originInput}
                  onChange={(e) => setOriginInput(e.target.value)}
                  placeholder="https://your-published-app.run.app"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-cyan-200 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadManifest(domainInput, originInput)}
                  className="w-full py-2 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Rebuild</span>
                </button>
              </div>
            </div>
          </div>

          {/* PRIMARY 1-CLICK ZIP BUNDLE DOWNLOADS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/25 p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-bold text-emerald-200">
                    OPTION A &bull; FASTEST (ZERO CLI DRAG &amp; DROP)
                  </span>
                  <FolderArchive className="w-4 h-4 text-emerald-300" />
                </div>
                <h4 className="text-sm font-black text-white">
                  Cloudflare Pages Drag-and-Drop ZIP Bundle
                </h4>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Drop directly into <strong>Cloudflare Dashboard &rarr; Workers &amp; Pages &rarr; Create &rarr; Pages &rarr; Upload assets</strong>, then attach Custom Domain <strong>{activeDomain}</strong>. Includes root <code>_worker.js</code>, <code>_routes.json</code>, <code>_headers</code>, <code>robots.txt</code>, and fallback <code>index.html</code>.
                </p>
              </div>
              <a
                href={pagesZipUrl}
                download={`${domainSlug}-cloudflare-pages-dropin.zip`}
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download {domainSlug}-cloudflare-pages-dropin.zip</span>
              </a>
            </div>

            <div className="rounded-xl border border-cyan-500/50 bg-cyan-950/25 p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/50 text-[10px] font-bold text-cyan-200">
                    OPTION B &bull; STANDALONE WORKER + WRANGLER
                  </span>
                  <FileCode className="w-4 h-4 text-cyan-300" />
                </div>
                <h4 className="text-sm font-black text-white">
                  Cloudflare Worker + Wrangler Complete ZIP
                </h4>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  For pasting <code>worker.js</code> into <strong>Workers &amp; Pages &rarr; Create Worker</strong> (Custom Domain <strong>{activeDomain}</strong>) or running <code>npx wrangler deploy</code>. Includes <code>worker.js</code>, <code>wrangler.toml</code>, <code>waf-custom-rule.txt</code>, and setup guide.
                </p>
              </div>
              <a
                href={workerZipUrl}
                download={`${domainSlug}-cloudflare-worker-kit.zip`}
                className="w-full py-2.5 px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download {domainSlug}-cloudflare-worker-kit.zip</span>
              </a>
            </div>
          </div>

          {/* INDIVIDUAL 1-CLICK FILE DOWNLOADS */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-300">
              Individual Drop-In Files (1-Click Download)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <a
                href={fileUrl('worker.js')}
                download="worker.js"
                className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold inline-flex items-center justify-between gap-1.5"
              >
                <span>worker.js</span>
                <Download className="w-3.5 h-3.5 shrink-0" />
              </a>
              <a
                href={fileUrl('wrangler.toml')}
                download="wrangler.toml"
                className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-sky-500/40 text-sky-200 text-[11px] font-bold inline-flex items-center justify-between gap-1.5"
              >
                <span>wrangler.toml</span>
                <Download className="w-3.5 h-3.5 shrink-0" />
              </a>
              <a
                href={fileUrl('waf-custom-rule.txt')}
                download={`waf-custom-rule-${domainSlug}.txt`}
                className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-amber-500/40 text-amber-200 text-[11px] font-bold inline-flex items-center justify-between gap-1.5"
              >
                <span>waf-custom-rule.txt</span>
                <Download className="w-3.5 h-3.5 shrink-0" />
              </a>
              <a
                href={fileUrl('README-CLOUDFLARE-DEPLOY.md')}
                download={`README-${domainSlug.toUpperCase()}-DEPLOY.md`}
                className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold inline-flex items-center justify-between gap-1.5"
              >
                <span>README-DEPLOY.md</span>
                <Download className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          </div>

          {/* 3-STEP QUICK DEPLOY CHECKLIST */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-1">
              <div className="text-[10px] font-black text-emerald-300 uppercase">
                1. Publish Backend Origin
              </div>
              <p className="text-[11px] text-slate-300">
                Click <strong>Publish</strong> in AI Studio to host the Node + SQLite server live, then paste that URL above (or set <code>ORIGIN_APP_URL</code> in Cloudflare Variables).
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-1">
              <div className="text-[10px] font-black text-amber-300 uppercase">
                2. Drop Into Cloudflare ({activeDomain})
              </div>
              <p className="text-[11px] text-slate-300">
                Upload <strong>{domainSlug}-cloudflare-pages-dropin.zip</strong> in Workers &amp; Pages &rarr; Pages &rarr; Upload assets, then add Custom Domain <strong>{activeDomain}</strong>.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-1">
              <div className="text-[10px] font-black text-cyan-300 uppercase">
                3. Paste Phase 1 WAF Expression
              </div>
              <p className="text-[11px] text-slate-300">
                In Cloudflare &rarr; <strong>{activeDomain}</strong> &rarr; Security &rarr; WAF &rarr; Custom rules, paste <code>waf-custom-rule.txt</code> with Action = <strong>Block</strong>.
              </p>
            </div>
          </div>

          {/* LIVE CODE PREVIEW & COPY TABS */}
          {manifest && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800 bg-slate-950">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'worker.js', label: 'worker.js / _worker.js' },
                      { key: 'wrangler.toml', label: 'wrangler.toml' },
                      { key: 'waf-custom-rule.txt', label: 'waf-custom-rule.txt' },
                      { key: 'README-CLOUDFLARE-DEPLOY.md', label: 'README-DEPLOY.md' }
                    ] as Array<{ key: PreviewFileKey; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                        activeTab === tab.key
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopy(activeTab, manifest.files[activeTab])}
                  className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === activeTab ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy {activeTab}</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="p-4 text-[11px] text-sky-200/90 bg-slate-950/95 max-h-72 overflow-auto leading-relaxed whitespace-pre">
                {manifest.files[activeTab]}
              </pre>
            </div>
          )}

          {/* VERIFIED RECEIVERS FOOTER */}
          {manifest && (
            <div className="rounded-lg border border-emerald-500/30 bg-slate-900/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>HARD-WIRED TRUST WALLET RECEIVERS IN EDGE WORKER:</span>
              </span>
              <span>
                ETH: <code className="text-cyan-300">{manifest.receivers.eth}</code> &bull; SOL:{' '}
                <code className="text-cyan-300">{manifest.receivers.sol}</code>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
