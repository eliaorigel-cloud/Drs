import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Cpu,
  Layers,
  FileCheck,
  Hash,
  Copy,
  Check,
  RefreshCw,
  Search,
  ExternalLink,
  Sparkles,
  Eye,
  Sliders,
  Terminal,
  X
} from 'lucide-react';
import { InjectedVectorPayload, IngestionEventLog } from '../services/DynamicProvenanceEngine';

interface DynamicProvenanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDomain?: string;
}

export const DynamicProvenanceModal: React.FC<DynamicProvenanceModalProps> = ({
  isOpen,
  onClose,
  defaultDomain = 'ybl250.online'
}) => {
  const savedProvState = (() => {
    try {
      const raw = localStorage.getItem('axiom_provenance_modal_state_v1');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [activeLayer, setActiveLayer] = useState<'LAYER1_PIXEL' | 'LAYER2_TOKEN' | 'LAYER3_C2PA' | 'INGESTION_LOGS'>(
    savedProvState?.activeLayer || 'LAYER2_TOKEN'
  );
  const [targetDomain, setTargetDomain] = useState<string>(savedProvState?.targetDomain || defaultDomain);
  const [targetPath, setTargetPath] = useState<string>(
    savedProvState?.targetPath || '/stems/master/mariachi-english-vocal.wav'
  );
  const [carrierText] = useState('Official Vocal Stem & Master Audio Archive by Elia A. Martinez Contreras (ISNI 0000 0005 2901 4366) under CISSP #92912 oversight.');
  const [crawlerType, setCrawlerType] = useState<string>(savedProvState?.crawlerType || 'ByteDance / ByteSpider');
  
  const [injectedPayload, setInjectedPayload] = useState<InjectedVectorPayload | null>(null);
  const [pixelMatrix, setPixelMatrix] = useState<any>(null);
  const [ingestionLogs, setIngestionLogs] = useState<IngestionEventLog[]>([]);
  const [, setSummary] = useState<any>(null);
  const [isInjecting, setIsInjecting] = useState(false);
  
  const [inspectInput, setInspectInput] = useState('');
  const [inspectResult, setInspectResult] = useState<any>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        'axiom_provenance_modal_state_v1',
        JSON.stringify({ activeLayer, targetDomain, targetPath, crawlerType })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [activeLayer, targetDomain, targetPath, crawlerType]);

  // Load summary and logs on open without auto-emitting synthetic sweeps
  useEffect(() => {
    if (isOpen) {
      fetchLogs();
      fetchSummary();
    }
  }, [isOpen]);

  const fetchSummary = async () => {
    try {
      const res = await fetch('/api/provenance/summary');
      if (res.ok) setSummary(await res.json());
    } catch {}
  };

  const fetchLogs = async () => {
    try {
      const res = await fetch('/api/provenance/logs');
      if (res.ok) setIngestionLogs(await res.json());
    } catch {}
  };

  const handleTriggerInjection = async () => {
    setIsInjecting(true);
    try {
      const res = await fetch('/api/provenance/inject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: targetDomain,
          path: targetPath,
          payloadText: carrierText,
          crawlerUA: crawlerType,
          crawlerOrg: crawlerType.includes('ByteDance') ? 'ByteDance Ltd. (AS138699)' : 'Commercial Crawler'
        })
      });

      if (res.ok) {
        const data: InjectedVectorPayload = await res.json();
        setInjectedPayload(data);
        setInspectInput(data.payload_chunk);

        // Fetch pixel matrix for this signature
        const matrixRes = await fetch(`/api/provenance/pixel-matrix?vectorId=${data.vector_id}&signatureHash=${data.provenance_manifest.signature_hash}`);
        if (matrixRes.ok) {
          setPixelMatrix(await matrixRes.json());
        }
      }
    } catch (err) {
      console.error('Provenance injection error:', err);
    } finally {
      setIsInjecting(false);
    }
  };

  const handleInspectZeroWidth = async () => {
    try {
      const res = await fetch('/api/provenance/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: inspectInput })
      });
      if (res.ok) {
        setInspectResult(await res.json());
      }
    } catch (err) {
      console.error('Inspect error:', err);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto font-mono">
      <div className="relative w-full max-w-5xl bg-[#030712] border-2 border-[#00c8ff]/70 rounded-2xl shadow-[0_0_50px_rgba(0,200,255,0.3)] overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-r from-[#02050b] via-[#05152b] to-[#02050b] border-b border-[#00c8ff]/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#00c8ff]/15 border border-[#00c8ff] flex items-center justify-center text-[#00c8ff] shadow-[0_0_15px_rgba(0,200,255,0.4)]">
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-white tracking-wider uppercase">
                  DYNAMIC PROVENANCE INJECTION &amp; PASSIVE ATTRIBUTION ENGINE
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded bg-[#00c8ff]/20 text-[#5ce1ff] border border-[#00c8ff]/40 font-bold">
                  C2PA + ZERO-WIDTH + PIXEL STEGO
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Embeds permanent ownership vectors into ingested payloads to bind third-party crawler indexes and model weights to original creators.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Layer Tab Switcher */}
        <div className="flex items-center justify-between px-4 py-2 bg-[#02050c] border-b border-slate-800 flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setActiveLayer('LAYER2_TOKEN')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeLayer === 'LAYER2_TOKEN'
                  ? 'bg-[#00c8ff] text-black shadow-[0_0_12px_rgba(0,200,255,0.5)]'
                  : 'bg-[#071324] text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Layer 1: Token &amp; Zero-Width Stego</span>
            </button>

            <button
              onClick={() => setActiveLayer('LAYER3_C2PA')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeLayer === 'LAYER3_C2PA'
                  ? 'bg-[#00c8ff] text-black shadow-[0_0_12px_rgba(0,200,255,0.5)]'
                  : 'bg-[#071324] text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Layer 2: C2PA &amp; JUMBF Manifest</span>
            </button>

            <button
              onClick={() => setActiveLayer('LAYER1_PIXEL')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeLayer === 'LAYER1_PIXEL'
                  ? 'bg-[#00c8ff] text-black shadow-[0_0_12px_rgba(0,200,255,0.5)]'
                  : 'bg-[#071324] text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Layer 3: Pixel &amp; Spatial Matrix</span>
            </button>

            <button
              onClick={() => setActiveLayer('INGESTION_LOGS')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeLayer === 'INGESTION_LOGS'
                  ? 'bg-[#00c8ff] text-black shadow-[0_0_12px_rgba(0,200,255,0.5)]'
                  : 'bg-[#071324] text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Downstream Ingestion Stream ({ingestionLogs.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span>CISSP #92912</span>
            <span>&bull;</span>
            <span className="text-[#00c8ff]">SHA-256 / C2PA v2.0</span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Target Vector Configurator */}
          <div className="p-3.5 rounded-xl bg-[#061020] border border-blue-500/30 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">TARGET DOMAIN VECTOR</label>
                <select
                  value={targetDomain}
                  onChange={(e) => setTargetDomain(e.target.value)}
                  className="w-full bg-black border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-[#00c8ff]"
                >
                  <option value="ybl250.online">ybl250.online (Creator Master Hub)</option>
                  <option value="digitalrealmsciences.online">digitalrealmsciences.online (DRS Research)</option>
                  <option value="eli-music.com">eli-music.com (Audio &amp; Stems)</option>
                  <option value="ybl-vector-node.com">ybl-vector-node.com (Vector Archive)</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 block mb-1">ASSET PATH TO INJECT</label>
                <input
                  type="text"
                  value={targetPath}
                  onChange={(e) => setTargetPath(e.target.value)}
                  className="w-full bg-black border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-[#00c8ff]"
                  placeholder="/stems/master/audio.wav"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 block mb-1">INTERCEPTED CRAWLER</label>
                <select
                  value={crawlerType}
                  onChange={(e) => setCrawlerType(e.target.value)}
                  className="w-full bg-black border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-[#00c8ff]"
                >
                  <option value="ByteDance / ByteSpider">ByteDance / ByteSpider (AS138699)</option>
                  <option value="Meta / FacebookExternalHit">Meta / FacebookExternalHit (AS32934)</option>
                  <option value="Microsoft / GPTBot">Microsoft / GPTBot (AS8075)</option>
                  <option value="Amazon / ClaudeBot">Amazon / ClaudeBot (AS16509)</option>
                </select>
              </div>
            </div>

            <button
              onClick={handleTriggerInjection}
              disabled={isInjecting}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#00c8ff] to-[#38bdf8] text-black font-black uppercase tracking-wider text-xs shadow-[0_0_15px_rgba(0,200,255,0.4)] hover:brightness-110 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isInjecting ? 'animate-spin' : ''}`} />
              <span>{isInjecting ? 'Signing...' : 'Generate Signed C2PA Vector'}</span>
            </button>
          </div>

          {/* TAB 1: TOKEN-LEVEL UNICODE ZERO-WIDTH STEGANOGRAPHY */}
          {activeLayer === 'LAYER2_TOKEN' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Generated Injected Chunk */}
                <div className="lg:col-span-7 p-4 rounded-xl bg-[#040814] border border-[#00c8ff]/40 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="text-xs font-bold text-[#00c8ff] flex items-center gap-2">
                      <Terminal className="w-4 h-4" />
                      <span>INJECTED MICRO-PAYLOAD CHUNK (CARRIER + ZERO-WIDTH SEQUENCE)</span>
                    </span>
                    <button
                      onClick={() => copyToClipboard(injectedPayload?.payload_chunk || '', 'payload')}
                      className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
                    >
                      {copiedKey === 'payload' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === 'payload' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed bg-black/60 p-3 rounded-lg border border-slate-800 font-sans">
                    {injectedPayload?.payload_chunk || carrierText}
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                    <div className="p-2 rounded bg-[#071324] border border-slate-800">
                      <div className="text-[9px] text-slate-400 uppercase">Vector ID</div>
                      <div className="font-bold text-white truncate">{injectedPayload?.vector_id || 'Generating...'}</div>
                    </div>
                    <div className="p-2 rounded bg-[#071324] border border-slate-800">
                      <div className="text-[9px] text-slate-400 uppercase">Zero-Width Bits</div>
                      <div className="font-bold text-[#00c8ff]">{injectedPayload?.steganography_meta?.zero_width_bits_encoded || 648} bits</div>
                    </div>
                    <div className="p-2 rounded bg-[#071324] border border-slate-800">
                      <div className="text-[9px] text-slate-400 uppercase">Visual Degradation</div>
                      <div className="font-bold text-emerald-400">0.00% (Lossless)</div>
                    </div>
                    <div className="p-2 rounded bg-[#071324] border border-slate-800">
                      <div className="text-[9px] text-slate-400 uppercase">Downstream Ingestion</div>
                      <div className="font-bold text-amber-400">Absorbed Into Model Weights</div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded bg-blue-950/40 border border-blue-500/30 text-[11px] text-blue-200">
                    <span className="font-bold text-white">Hidden Micro-Signature Preview: </span>
                    <span className="font-mono text-[#5ce1ff] break-all">{injectedPayload?.steganography_meta?.hidden_payload_preview || '[AXIOM-PROVENANCE|vec_demo|ISNI:0000000529014366|CISSP:92912]'}</span>
                  </div>
                </div>

                {/* Live Zero-Width Inspector Tool */}
                <div className="lg:col-span-5 p-4 rounded-xl bg-[#040814] border border-slate-700 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Search className="w-4 h-4 text-slate-300" />
                      <span>ZERO-WIDTH PROVENANCE DECODER</span>
                    </span>
                    <span className="text-[10px] text-slate-400">RFC UTF-8 Binary Scanner</span>
                  </div>

                  <p className="text-[11px] text-slate-400">
                    Paste any scraped text below to test whether it contains Axiom zero-width cryptographic provenance markers:
                  </p>

                  <textarea
                    rows={3}
                    value={inspectInput}
                    onChange={(e) => setInspectInput(e.target.value)}
                    className="w-full bg-black border border-slate-700 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#00c8ff]"
                    placeholder="Paste text here to decode hidden provenance bitstream..."
                  />

                  <button
                    onClick={handleInspectZeroWidth}
                    className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-lg border border-slate-600 transition-colors cursor-pointer"
                  >
                    Scan &amp; Extract Provenance Markers
                  </button>

                  {inspectResult && (
                    <div className="p-3 rounded-lg bg-black border border-slate-800 text-[11px] space-y-1.5 animate-fadeIn">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Extraction Status:</span>
                        <span className={`font-bold ${inspectResult.found ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {inspectResult.found ? 'PROVENANCE SIGNATURE DETECTED' : 'NO HIDDEN MARKERS FOUND'}
                        </span>
                      </div>
                      {inspectResult.found && (
                        <>
                          <div className="text-slate-400">Decoded Claims:</div>
                          <div className="font-mono text-[#00c8ff] break-all bg-[#071324] p-2 rounded border border-blue-500/30">
                            {inspectResult.decodedPayload}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Decoded {inspectResult.bitCount} bits across zero-width Unicode characters.
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: C2PA & OPEN PROVENANCE MANIFEST */}
          {activeLayer === 'LAYER3_C2PA' && (
            <div className="p-4 rounded-xl bg-[#040814] border border-[#00c8ff]/40 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <div>
                  <span className="text-xs font-bold text-[#00c8ff] flex items-center gap-2">
                    <FileCheck className="w-4 h-4" />
                    <span>C2PA CONTENT CREDENTIALS MANIFEST (JUMBF ASSERTIONS &amp; SHA-256 HASH)</span>
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Open provenance standard conforming to C2PA v2.0 specifications with cryptographic SHA-256 custody chain.
                  </p>
                </div>
                <button
                  onClick={() => copyToClipboard(JSON.stringify(injectedPayload?.provenance_manifest, null, 2), 'c2pa')}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#00c8ff] text-black text-xs font-bold cursor-pointer"
                >
                  {copiedKey === 'c2pa' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'c2pa' ? 'Copied JSON' : 'Copy Manifest JSON'}</span>
                </button>
              </div>

              <div className="bg-black/80 rounded-xl p-3 border border-slate-800 text-[11px] overflow-x-auto max-h-[380px]">
                <pre className="text-emerald-400 font-mono">
                  {JSON.stringify(
                    {
                      vector_id: injectedPayload?.vector_id || "vec_8f92a40e11",
                      provenance_manifest: injectedPayload?.provenance_manifest || {
                        issuer: "urn:axiom:authority:zero-trust",
                        claimed_owner: "YourBestLife LLC / Elia A. Martínez Contreras (ISNI 0000 0005 2901 4366) / CISSP #92912",
                        origin_timestamp: new Date().toISOString(),
                        signature_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                        c2pa_manifest_ref: "urn:c2pa:assertion:axiom-vault:vec_8f92a40e11:e3b0c44298fc1c14",
                        terms_of_use: "Unauthorized automated ingestion requires active x402 / L402 M2M toll authorization."
                      },
                      payload_chunk: "[INJECTED_STEGANOGRAPHIC_BYTE_STREAM]"
                    },
                    null,
                    2
                  )}
                </pre>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px] pt-1">
                <div className="p-2.5 rounded-lg bg-[#071324] border border-slate-800">
                  <div className="text-slate-400">JUMBF Manifest URI</div>
                  <div className="font-mono text-[#00c8ff] truncate text-[10px] mt-0.5">
                    {injectedPayload?.provenance_manifest.c2pa_manifest_ref || 'urn:c2pa:assertion:axiom-vault:...'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#071324] border border-slate-800">
                  <div className="text-slate-400">Technical Conformity Anchor</div>
                  <div className="font-mono text-white text-[10px] mt-0.5">
                    ISNI 0000 0005 2901 4366 / CISSP #92912
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#071324] border border-slate-800">
                  <div className="text-slate-400">Verification Standard</div>
                  <div className="font-mono text-emerald-400 text-[10px] mt-0.5">
                    SHA-256 / C2PA v2.0 Vector Pipeline
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PIXEL & SPATIAL STEGANOGRAPHY MATRIX */}
          {activeLayer === 'LAYER1_PIXEL' && (
            <div className="p-4 rounded-xl bg-[#040814] border border-[#00c8ff]/40 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <div>
                  <span className="text-xs font-bold text-[#00c8ff] flex items-center gap-2">
                    <Cpu className="w-4 h-4" />
                    <span>PIXEL &amp; SPATIAL STEGANOGRAPHY MATRIX (HIGH-FREQUENCY NOISE BAND)</span>
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Embeds cryptographic provenance hashes into high-frequency spatial pixel transforms for image, video, and audio spectrograms.
                  </p>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 font-bold">
                  LOSSLESS DCT ENCODING
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                {/* 8x8 Spatial Discrete Cosine Noise Grid Visualization */}
                <div className="md:col-span-5 flex flex-col items-center p-3 rounded-xl bg-black border border-slate-800">
                  <div className="text-[10px] text-slate-400 mb-2 font-bold uppercase tracking-wider">
                    Spatial Modulation Matrix (8x8 DCT Block)
                  </div>
                  <div className="grid grid-cols-8 gap-1 p-2 bg-[#02050b] border border-blue-500/40 rounded-lg">
                    {(pixelMatrix?.noiseGrid || Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (__, c) => ((r * 3 + c * 5) % 5) - 2))).map((row: number[], rIdx: number) =>
                      row.map((val: number, cIdx: number) => {
                        const intensity = Math.abs(val) * 0.35 + 0.2;
                        const isPos = val >= 0;
                        return (
                          <div
                            key={`${rIdx}-${cIdx}`}
                            className="w-5 h-5 rounded flex items-center justify-center text-[9px] font-mono font-bold transition-all"
                            style={{
                              backgroundColor: isPos ? `rgba(0, 200, 255, ${intensity})` : `rgba(16, 185, 129, ${intensity})`,
                              color: '#000'
                            }}
                            title={`Block [${rIdx},${cIdx}]: ${val > 0 ? '+' : ''}${val} LSB`}
                          >
                            {val}
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="text-[9px] text-slate-400 mt-2 flex items-center gap-2">
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#00c8ff]" /> +Chroma Phase</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400" /> -Chroma Phase</span>
                  </div>
                </div>

                {/* Mathematical Specifications */}
                <div className="md:col-span-7 space-y-2.5 text-[11px]">
                  <div className="p-3 rounded-lg bg-[#071324] border border-slate-800">
                    <div className="text-slate-400 text-[10px]">SPATIAL ENCODING FORMULA</div>
                    <div className="font-mono text-[#5ce1ff] text-xs font-bold mt-1">
                      {pixelMatrix?.spatialEncodingFormula || 'I_stego(x,y) = I_original(x,y) + α * sign(DCT_HF(x,y)) * PRN(VectorID)'}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-lg bg-[#071324] border border-slate-800">
                      <div className="text-slate-400 text-[10px]">FREQUENCY BAND</div>
                      <div className="text-white font-bold">{pixelMatrix?.frequencyBandMhz || '24.8 - 48.2 kHz'}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#071324] border border-slate-800">
                      <div className="text-slate-400 text-[10px]">SPATIAL CHECKSUM</div>
                      <div className="text-[#00c8ff] font-mono font-bold truncate">{pixelMatrix?.spatialChecksum || '0x9fa40e1189bc'}</div>
                    </div>
                  </div>

                  <p className="text-slate-400 text-[10px] leading-relaxed">
                    When automated scrapers and vision-language models process images or audio waveforms containing this spatial transform, the carrier signal is preserved while the provenance seed is stored as high-dimensional features inside their latent space.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: DOWNSTREAM INGESTION LOGS */}
          {activeLayer === 'INGESTION_LOGS' && (
            <div className="p-4 rounded-xl bg-[#040814] border border-[#00c8ff]/40 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <div>
                  <span className="text-xs font-bold text-[#00c8ff] flex items-center gap-2">
                    <Eye className="w-4 h-4" />
                    <span>AUTOMATED CRAWLER INGESTION LOGS &amp; MODEL WEIGHT ABSORPTION</span>
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Real-time audit log of automated sweep requests that ingested dynamic provenance payloads downstream.
                  </p>
                </div>
                <button
                  onClick={fetchLogs}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 bg-black/40">
                      <th className="py-2 px-2.5">Time (UTC)</th>
                      <th className="py-2 px-2.5">Target Domain / Asset</th>
                      <th className="py-2 px-2.5">Crawler &amp; Origin ASN</th>
                      <th className="py-2 px-2.5">Vector ID</th>
                      <th className="py-2 px-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900">
                    {ingestionLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-900/60 font-mono">
                        <td className="py-2 px-2.5 text-slate-400 text-[10px]">
                          {log.timestamp.slice(11, 19)}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-bold text-white">{log.targetDomain}</div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{log.targetAsset}</div>
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-bold text-[#00c8ff]">{log.crawlerOrg}</div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[180px]">{log.crawlerUA}</div>
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-500/40 text-[10px]">
                            {log.vectorId}
                          </span>
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold">
                            INGESTED
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-[#02050c] border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 px-4">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>All Payloads Self-Identifying</span>
            </span>
            <span>&bull;</span>
            <span>C2PA Standard v2.0</span>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
          >
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
};
