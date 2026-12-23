import React, { useState, useEffect } from 'react';
import {
  Shield,
  ShieldAlert,
  Award,
  CheckCircle2,
  AlertTriangle,
  Database,
  Cpu,
  FileText,
  ExternalLink,
  Copy,
  Check,
  X,
  Search,
  Zap,
  Lock,
  Layers,
  Globe,
  TrendingUp
} from 'lucide-react';
import {
  GenesisVectorRecord,
  VectorOverlapResult,
  LawFirmGateStatus,
  IMMUTABLE_PROVENANCE_HEADER
} from '../types';
import {
  COMPLETE_PROVENANCE_SCHEMA,
  PLATFORM_HEADLINE_METRICS
} from '../services/provenanceCampaignData';
import { AxiomLogo } from './AxiomLogo';
import { AxiomDropdownVideoBanner } from './AxiomDropdownVideoBanner';

interface GenesisVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'VAULT' | 'OVERLAP' | 'RBAC' | 'SEAL' | 'GOVERNANCE' | 'PROVENANCE';
}

export const GenesisVaultModal: React.FC<GenesisVaultModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'VAULT'
}) => {
  const [activeTab, setActiveTab] = useState<'VAULT' | 'OVERLAP' | 'RBAC' | 'SEAL' | 'GOVERNANCE' | 'PROVENANCE'>(
    initialTab
  );

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const [selectedAssetFilter, setSelectedAssetFilter] = useState<
    'ALL' | 'TOKEN-VECTOR-ARCH-01' | 'TOKEN-VECTOR-STEM-02'
  >('ALL');

  const [vectors, setVectors] = useState<GenesisVectorRecord[]>([]);
  const [selectedVector, setSelectedVector] = useState<GenesisVectorRecord | null>(null);
  const [loadingVectors, setLoadingVectors] = useState(false);

  const [auditInput, setAuditInput] = useState('');
  const [overlapResult, setOverlapResult] = useState<VectorOverlapResult | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);

  const [rbacTier, setRbacTier] = useState<'TIER_1' | 'TIER_2' | 'TIER_3'>('TIER_1');

  const [creatorInput, setCreatorInput] = useState('');
  const [creatorYield, setCreatorYield] = useState<{
    complexityIndex: number;
    ipDensity: number;
    wordCount: number;
    tokenizedMiningYieldUsd: number;
    tierBilling: { baseMonthlyUsd: number; perScanUsd: number };
  } | null>(null);

  const [enterpriseEndpoints, setEnterpriseEndpoints] = useState(
    '/api/catalog\n/api/stream\n/v1/models/scrape\n/data/ingest'
  );
  const [enterpriseAuditResult, setEnterpriseAuditResult] = useState<any>(null);

  const [orgName, setOrgName] = useState('Couch Information Defense');
  const [credentialId, setCredentialId] = useState('CA-CISSP92912');
  const [emailDomain, setEmailDomain] = useState('couchsecurity.com');
  const [gateStatus, setGateStatus] = useState<LawFirmGateStatus | null>(null);
  const [evaluatingGate, setEvaluatingGate] = useState(false);

  const [copiedHeader, setCopiedHeader] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedGovernance, setCopiedGovernance] = useState(false);
  const [copiedProvenance, setCopiedProvenance] = useState(false);
  const [selectedSchemaType, setSelectedSchemaType] = useState<'UNIFIED' | 'HEADLINE'>('UNIFIED');

  useEffect(() => {
    if (isOpen) {
      loadVectors();
    }
  }, [isOpen]);

  const loadVectors = async () => {
    setLoadingVectors(true);
    try {
      const res = await fetch('/api/genesis/vectors');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.vectors) ? data.vectors : [];
        setVectors(list);
        if (list.length > 0) {
          setSelectedVector(list[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load benchmark vectors:', err);
    } finally {
      setLoadingVectors(false);
    }
  };

  const handleRunOverlapAudit = async (customText?: string) => {
    const textToAnalyze = customText !== undefined ? customText : auditInput;
    if (!textToAnalyze.trim()) return;

    setIsAuditing(true);
    try {
      const res = await fetch('/api/genesis/overlap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textToAnalyze,
          targetTokenSet: selectedAssetFilter
        })
      });

      if (res.ok) {
        const data: VectorOverlapResult = await res.json();
        setOverlapResult(data);
      }
    } catch (err) {
      console.error('Overlap audit error:', err);
    } finally {
      setIsAuditing(false);
    }
  };

  const handleGateEvaluation = async () => {
    if (!orgName.trim() || !emailDomain.trim()) return;
    setEvaluatingGate(true);
    try {
      const res = await fetch('/api/genesis/gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lawFirmName: orgName,
          stateBarId: credentialId,
          corporateEmailDomain: emailDomain
        })
      });

      if (res.ok) {
        const data: LawFirmGateStatus = await res.json();
        setGateStatus(data);
      }
    } catch (err) {
      console.error('Gate evaluation error:', err);
    } finally {
      setEvaluatingGate(false);
    }
  };

  const handleCalculateCreatorYield = async () => {
    if (!creatorInput.trim()) return;
    try {
      const res = await fetch('/api/genesis/creator-yield', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: creatorInput })
      });
      if (res.ok) {
        const data = await res.json();
        setCreatorYield(data);
      }
    } catch (err) {
      console.error('Creator yield error:', err);
    }
  };

  const handleRunEnterpriseAudit = async () => {
    try {
      const eps = enterpriseEndpoints
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/api/genesis/enterprise-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoints: eps, dataPipelineCode: 'pipeline.strip_metadata().export()' })
      });
      if (res.ok) {
        const data = await res.json();
        setEnterpriseAuditResult(data);
      }
    } catch (err) {
      console.error('Enterprise audit error:', err);
    }
  };

  const filteredVectors = vectors.filter(
    (v) => selectedAssetFilter === 'ALL' || v.tokenId === selectedAssetFilter
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-6xl max-h-[92vh] bg-[#040a16] border border-[#0ea5e9]/40 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100 font-mono">
        {/* Top Header */}
        <div className="bg-[#061124] border-b border-[#00f0ff]/35 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex items-center gap-2 shrink-0">
              <AxiomLogo variant="both" size="lg" />
              <div className="hidden sm:block relative w-12 h-12 rounded-xl overflow-hidden border border-sky-400/50 shadow-lg bg-black">
                <img
                  src="/assets/aistudio/1aaad66e-2096-44e1-93cc-05dd46da5d95_c6818506.jpeg"
                  alt="CISSP-CIP Security Assets Trust Seal"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm md:text-base font-bold text-white tracking-wider flex items-center gap-2">
                  <span className="text-[#00f0ff]">AXIOM SECURITY</span> &bull;{' '}
                  <span className="text-sky-300">VECTOR MINING PLATFORM</span> &bull;{' '}
                  <span className="text-[#38bdf8]">CONFORMITY VAULT</span>
                </h1>
                <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30 font-bold">
                  SHA-256 / 128-D SPEC
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Origin Anchor: <strong className="text-white">Elia A. Martínez Contreras</strong> (ISNI 0000 0005 2901 4366) &bull; Oversight:{' '}
                <strong className="text-[#38bdf8]">Gary A. Couch, CISSP #92912, CIP</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                navigator.clipboard.writeText(IMMUTABLE_PROVENANCE_HEADER);
                setCopiedHeader(true);
                setTimeout(() => setCopiedHeader(false), 2000);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#0a1a33] hover:bg-[#10294d] text-[#00f0ff] text-xs border border-[#0ea5e9]/40 transition-colors cursor-pointer"
              title="Copy cryptographic provenance header"
            >
              {copiedHeader ? <Check className="w-3.5 h-3.5 text-[#00f0ff]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedHeader ? 'COPIED HEADER' : 'COPY PROVENANCE HEADER'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#09152b] hover:bg-[#102447] text-slate-400 hover:text-white border border-[#1e3a5f] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="bg-[#050d1c] border-b border-[#1e3a5f] px-4 py-2 flex flex-wrap gap-2 text-xs">
          {[
            { key: 'VAULT', label: '1. VECTOR BENCHMARK VAULT', icon: Database },
            { key: 'OVERLAP', label: '2. STRUCTURAL VECTOR OVERLAP', icon: ShieldAlert },
            { key: 'RBAC', label: '3. ACCESS GATEWAYS (CREATOR • ENTERPRISE • VERIFY)', icon: Lock },
            { key: 'SEAL', label: '4. CISSP TECHNICAL SEAL & ASSETS', icon: Award },
            { key: 'GOVERNANCE', label: '5. TECHNICAL GOVERNANCE', icon: Globe },
            { key: 'PROVENANCE', label: '6. SCHEMA.ORG PROVENANCE', icon: TrendingUp }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as any)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#0a2342] text-[#00f0ff] border border-[#00f0ff]/50 font-bold shadow-lg shadow-[#00f0ff]/10'
                    : 'text-slate-400 hover:text-slate-200 bg-[#040a16] border border-[#132642]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#00f0ff]' : 'text-slate-500'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="px-4 md:px-6 pt-3 pb-1 bg-black/60 border-b border-[#1e3a5f]">
          <AxiomDropdownVideoBanner variant="compact" />
        </div>

        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5 text-xs">
          {/* TAB 1: VECTOR BENCHMARK VAULT */}
          {activeTab === 'VAULT' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                  onClick={() => setSelectedAssetFilter('TOKEN-VECTOR-ARCH-01')}
                  className={`p-4 rounded-xl border cursor-pointer transition-all ${
                    selectedAssetFilter === 'TOKEN-VECTOR-ARCH-01'
                      ? 'bg-[#081c38] border-[#00f0ff] shadow-lg shadow-[#00f0ff]/10'
                      : 'bg-[#050e1f] border-[#1e3a5f] hover:border-[#00f0ff]/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30 font-bold">
                      TOKEN-VECTOR-ARCH-01
                    </span>
                    <span className="text-[10px] text-sky-400">128-D HYPERSPHERE</span>
                  </div>
                  <h3 className="text-sm font-bold text-white mb-1">Astrolabe Telemetry &amp; Token Architecture</h3>
                  <p className="text-[11px] text-slate-300 line-clamp-2 mb-2">
                    Reference architectural geometry separating internal ST/SVU telemetry from settled ETH / SOL / BTC L402 rails.
                  </p>
                </div>

                <div
                  onClick={() => setSelectedAssetFilter('TOKEN-VECTOR-STEM-02')}
                  className={`p-4 rounded-xl border cursor-pointer transition-all ${
                    selectedAssetFilter === 'TOKEN-VECTOR-STEM-02'
                      ? 'bg-[#0b233d] border-cyan-400 shadow-lg shadow-cyan-500/10'
                      : 'bg-[#051021] border-cyan-900/40 hover:border-cyan-500/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-bold">
                      TOKEN-VECTOR-STEM-02
                    </span>
                    <span className="text-[10px] text-cyan-400">SHA-256 + MERKLE</span>
                  </div>
                  <h3 className="text-sm font-bold text-white mb-1">Deterministic Audio Stem Conformity Spec</h3>
                  <p className="text-[11px] text-slate-300 line-clamp-2 mb-2">
                    Byte-level SHA-256 verification and HTTP 402 M2M challenge conformity specimens (non-evidentiary).
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 bg-[#061124] p-2.5 rounded-xl border border-[#1e3a5f]">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#00f0ff]" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    CONFORMITY BENCHMARK VECTORS ({filteredVectors.length} ACTIVE)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setSelectedAssetFilter('ALL')}
                    className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                      selectedAssetFilter === 'ALL'
                        ? 'bg-[#0a2342] text-[#00f0ff] font-bold border border-[#00f0ff]/40'
                        : 'bg-[#050e1f] text-slate-400 border border-[#1e3a5f]'
                    }`}
                  >
                    All ({vectors.length})
                  </button>
                  <button
                    onClick={() => setSelectedAssetFilter('TOKEN-VECTOR-ARCH-01')}
                    className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                      selectedAssetFilter === 'TOKEN-VECTOR-ARCH-01'
                        ? 'bg-[#0a2342] text-[#00f0ff] font-bold border border-[#00f0ff]/40'
                        : 'bg-[#050e1f] text-slate-400 border border-[#1e3a5f]'
                    }`}
                  >
                    ARCH-01
                  </button>
                  <button
                    onClick={() => setSelectedAssetFilter('TOKEN-VECTOR-STEM-02')}
                    className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                      selectedAssetFilter === 'TOKEN-VECTOR-STEM-02'
                        ? 'bg-[#0a2540] text-cyan-300 font-bold border border-cyan-500/40'
                        : 'bg-[#050e1f] text-slate-400 border border-[#1e3a5f]'
                    }`}
                  >
                    STEM-02
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5 max-h-[420px] overflow-y-auto space-y-2 pr-1">
                  {loadingVectors ? (
                    <div className="p-4 text-center text-slate-400">Loading benchmark vectors...</div>
                  ) : (
                    filteredVectors.map((v) => {
                      const isSelected = selectedVector?.id === v.id;
                      return (
                        <div
                          key={v.id}
                          onClick={() => setSelectedVector(v)}
                          className={`p-3 rounded-lg border cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-[#0a2342] border-[#00f0ff] shadow-md shadow-[#00f0ff]/10'
                              : 'bg-[#050d1c] border-[#132642] hover:bg-[#08152b]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded bg-[#00f0ff]/10 text-[#00f0ff] border border-[#00f0ff]/30">
                              {v.subTokenId}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              Spec {v.pageNumber} / {v.totalDocPages}
                            </span>
                          </div>
                          <h4 className="text-xs font-bold text-slate-100 truncate mb-1">{v.sectionTitle}</h4>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>
                              Complexity: <strong className="text-white">{v.trajectory.complexityIndex}</strong>
                            </span>
                            <span>
                              IP Density: <strong className="text-[#38bdf8]">{v.trajectory.ipDensity}</strong>
                            </span>
                            <span>
                              Entropy: <strong className="text-sky-300">{v.trajectory.entropy}</strong>
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="lg:col-span-7 bg-[#050e1f] border border-[#1e3a5f] rounded-xl p-4 space-y-3">
                  {selectedVector ? (
                    <>
                      <div className="flex items-center justify-between pb-2 border-b border-[#1e3a5f]">
                        <div>
                          <span className="text-[10px] text-slate-400 block">VECTOR GEOMETRY INSPECTOR</span>
                          <h3 className="text-sm font-bold text-[#00f0ff] flex items-center gap-1.5">
                            <Cpu className="w-4 h-4 text-[#00f0ff]" />
                            <span>
                              {selectedVector.subTokenId} &bull; Spec {selectedVector.pageNumber}
                            </span>
                          </h3>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0a1f3d] text-[#38bdf8] border border-[#1e3a5f]">
                          128-D HYPERSPHERE
                        </span>
                      </div>

                      <div className="bg-[#030814] p-3 rounded-lg border border-[#132642] space-y-1">
                        <div className="text-xs font-bold text-white">{selectedVector.sectionTitle}</div>
                        <p className="text-[11px] text-slate-300 leading-relaxed italic">
                          &ldquo;{selectedVector.rawContentExcerpt}&rdquo;
                        </p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="p-2 bg-[#030814] rounded border border-[#132642]">
                          <span className="text-[10px] text-slate-400 block">COMPLEXITY</span>
                          <strong className="text-sm text-white">{selectedVector.trajectory.complexityIndex} / 100</strong>
                        </div>
                        <div className="p-2 bg-[#030814] rounded border border-[#132642]">
                          <span className="text-[10px] text-slate-400 block">TERM DENSITY</span>
                          <strong className="text-sm text-[#38bdf8]">{selectedVector.trajectory.ipDensity}</strong>
                        </div>
                        <div className="p-2 bg-[#030814] rounded border border-[#132642]">
                          <span className="text-[10px] text-slate-400 block">ENTROPY</span>
                          <strong className="text-sm text-sky-300">{selectedVector.trajectory.entropy}</strong>
                        </div>
                        <div className="p-2 bg-[#030814] rounded border border-[#132642]">
                          <span className="text-[10px] text-slate-400 block">CENTROID</span>
                          <strong className="text-xs text-cyan-200">
                            {selectedVector.trajectory.geometryCentroid.join(', ')}
                          </strong>
                        </div>
                      </div>

                      <div className="p-3 bg-[#030814] rounded-lg border border-sky-500/30 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-sky-300 font-bold flex items-center gap-1">
                            <Lock className="w-3 h-3 text-sky-400" />
                            <span>HMAC-SHA256 VECTOR SIGNATURE</span>
                          </span>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(selectedVector.tokenSignature);
                              setCopiedToken(true);
                              setTimeout(() => setCopiedToken(false), 2000);
                            }}
                            className="text-[10px] text-sky-300 hover:text-white flex items-center gap-1 cursor-pointer"
                          >
                            {copiedToken ? <Check className="w-3 h-3 text-[#00f0ff]" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedToken ? 'COPIED' : 'COPY'}</span>
                          </button>
                        </div>
                        <code className="text-[10px] text-cyan-200 break-all block">
                          {selectedVector.tokenSignature}
                        </code>
                      </div>

                      <div>
                        <div className="text-[10px] text-slate-400 mb-1 flex items-center justify-between">
                          <span>128-DIMENSIONAL VECTOR COORDINATES:</span>
                          <span className="text-[9px] text-[#00f0ff]">||v|| = 1.000000 (Normalized)</span>
                        </div>
                        <div className="p-2 bg-[#02060f] rounded border border-[#132642] max-h-24 overflow-y-auto text-[10px] text-[#38bdf8] font-mono grid grid-cols-4 sm:grid-cols-8 gap-1">
                          {selectedVector.vectorEmbedding.slice(0, 32).map((val, idx) => (
                            <span key={idx} className="bg-[#061329] px-1 py-0.5 rounded text-center">
                              {val.toFixed(4)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-8 text-center text-slate-500">
                      Select a benchmark vector from the left column to inspect coordinates.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: STRUCTURAL VECTOR OVERLAP */}
          {activeTab === 'OVERLAP' && (
            <div className="space-y-5">
              <div className="bg-[#061124] p-4 rounded-xl border border-[#1e3a5f] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-cyan-400" />
                      <span>128-D STRUCTURAL VECTOR OVERLAP &amp; LINEAGE ENGINE</span>
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Compare arbitrary text, pipeline logs, or manifests via cosine similarity and HNSW distance against benchmark vectors.
                    </p>
                  </div>
                  <div className="text-[11px] font-bold px-2.5 py-1 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    SIMILARITY THRESHOLD: &ge; 15.0%
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-400 text-[10px]">Test Inputs:</span>
                  <button
                    onClick={() => {
                      const sampleMatch =
                        'Astrolabe Telemetry Grid projects incoming M2M HTTP probes, TLS JA4 fingerprints, and deterministic SHA-256 stems onto a 128-D hypersphere.';
                      setAuditInput(sampleMatch);
                      handleRunOverlapAudit(sampleMatch);
                    }}
                    className="px-2.5 py-1 rounded bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-300 border border-cyan-500/40 text-[11px] transition-colors cursor-pointer"
                  >
                    Inject Architecture Probe (&ge; 15% Match)
                  </button>
                  <button
                    onClick={() => {
                      const sampleClean =
                        'The weather today in San Francisco is clear with a temperature of 68 degrees Fahrenheit along the coastal corridor.';
                      setAuditInput(sampleClean);
                      handleRunOverlapAudit(sampleClean);
                    }}
                    className="px-2.5 py-1 rounded bg-sky-950/60 hover:bg-sky-900/60 text-sky-300 border border-sky-500/40 text-[11px] transition-colors cursor-pointer"
                  >
                    Inject Unrelated Text (&lt; 15%)
                  </button>
                </div>

                <div className="space-y-2">
                  <textarea
                    rows={4}
                    value={auditInput}
                    onChange={(e) => setAuditInput(e.target.value)}
                    placeholder="Paste technical specification, audio metadata, or payload text to compute 128-D cosine overlap..."
                    className="w-full bg-[#030814] border border-[#1e3a5f] rounded-lg p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-[#00f0ff]"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-500">
                      Vectors projected across 128 signed deterministic dimensions.
                    </span>
                    <button
                      onClick={() => handleRunOverlapAudit()}
                      disabled={isAuditing || !auditInput.trim()}
                      className="px-4 py-2 bg-[#0a2342] hover:bg-[#103666] disabled:opacity-50 text-[#00f0ff] font-bold rounded-lg border border-[#00f0ff]/40 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{isAuditing ? 'COMPUTING...' : 'COMPUTE VECTOR OVERLAP'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {overlapResult && (
                <div className="space-y-4">
                  <div
                    className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                      overlapResult.isInfringementMatch
                        ? 'bg-cyan-950/40 border-cyan-500/70 text-cyan-100'
                        : 'bg-sky-950/40 border-sky-500/70 text-sky-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        {overlapResult.isInfringementMatch ? (
                          <AlertTriangle className="w-5 h-5 text-cyan-300 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-5 h-5 text-sky-400 shrink-0" />
                        )}
                        <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                          {overlapResult.verdict === 'HIGH_VECTOR_OVERLAP'
                            ? 'HIGH STRUCTURAL VECTOR OVERLAP'
                            : 'INDEPENDENT ASSET SCAN'}
                        </h4>
                      </div>
                      <p className="text-xs mt-1 text-slate-300">{overlapResult.vectorMatchNote}</p>
                    </div>

                    <div className="text-right">
                      <div className="text-2xl font-bold font-mono text-cyan-300">
                        {overlapResult.overlapPercentage}%
                      </div>
                      <span className="text-[10px] text-slate-400">Cosine Sim: {overlapResult.cosineSimilarity}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-[#050e1f] border border-[#1e3a5f] rounded-xl p-3.5 space-y-2">
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[#00f0ff]" />
                        <span>BENCHMARK LINEAGE MATRIX</span>
                      </h4>
                      <div className="space-y-1.5">
                        {overlapResult.lineageMatrix.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-2 rounded bg-[#030814] border border-[#132642] text-[11px]"
                          >
                            <div className="truncate max-w-[240px]">
                              <span className="text-[#00f0ff] font-bold block truncate">{item.token}</span>
                              <span className="text-slate-400 text-[10px] truncate block">{item.section}</span>
                            </div>
                            <div className="text-right">
                              <span className="font-bold font-mono text-cyan-300">{item.similarity}%</span>
                              <div className="text-[9px] text-slate-500">Spec {item.pageNumber}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-[#050e1f] border border-[#1e3a5f] rounded-xl p-3.5 space-y-2">
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-sky-400" />
                        <span>TRAJECTORY DELTA</span>
                      </h4>
                      <div className="space-y-2 text-[11px]">
                        <div className="p-2.5 bg-[#030814] rounded border border-[#132642] grid grid-cols-2 gap-2 text-[10px]">
                          <div>
                            <span className="text-slate-500 block">Input Complexity:</span>
                            <strong className="text-white">
                              {overlapResult.exactGeometricTrajectory.inputTrajectory.complexityIndex}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Benchmark Complexity:</span>
                            <strong className="text-sky-300">
                              {overlapResult.exactGeometricTrajectory.benchmarkTrajectory.complexityIndex}
                            </strong>
                          </div>
                        </div>
                        <div className="p-2.5 bg-[#030814] rounded border border-[#132642] flex items-center justify-between">
                          <span className="text-slate-400">Geometric Vector Delta:</span>
                          <strong className="text-[#00f0ff] font-mono text-xs">
                            {overlapResult.exactGeometricTrajectory.geometricVectorDelta} &Delta;
                          </strong>
                        </div>
                        <div className="p-2.5 bg-[#030814] rounded border border-[#132642] flex items-center justify-between">
                          <span className="text-slate-400">HNSW Vector Distance:</span>
                          <strong className="text-cyan-300 font-mono text-xs">
                            {overlapResult.hnswVectorDistance}
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ACCESS GATEWAYS */}
          {activeTab === 'RBAC' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  { id: 'TIER_1', label: 'Creator Telemetry Portal', desc: 'Complexity index & internal token scan' },
                  { id: 'TIER_2', label: 'Enterprise Pipeline Audit', desc: 'Data-pipeline L402/x402 readiness check' },
                  { id: 'TIER_3', label: 'Verifier Registry Check', desc: 'Credential lookup & SHA-256 sealing gate' }
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setRbacTier(t.id as any)}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      rbacTier === t.id
                        ? 'bg-[#0a2342] border-[#00f0ff] text-[#00f0ff]'
                        : 'bg-[#061124] border-[#1e3a5f] text-slate-300 hover:border-[#00f0ff]/50'
                    }`}
                  >
                    <h4 className="text-xs font-bold text-white mb-0.5">{t.label}</h4>
                    <p className="text-[10px] text-slate-400">{t.desc}</p>
                  </button>
                ))}
              </div>

              {rbacTier === 'TIER_1' && (
                <div className="bg-[#061124] border border-[#1e3a5f] rounded-xl p-4 space-y-4">
                  <textarea
                    rows={3}
                    value={creatorInput}
                    onChange={(e) => setCreatorInput(e.target.value)}
                    placeholder="Paste audio metadata or script text to evaluate structural complexity..."
                    className="w-full bg-[#030814] border border-[#1e3a5f] rounded-lg p-3 text-xs text-white"
                  />
                  <button
                    onClick={handleCalculateCreatorYield}
                    className="px-4 py-2 bg-[#0a2342] hover:bg-[#103666] text-[#00f0ff] font-bold rounded-lg border border-[#00f0ff]/40 cursor-pointer"
                  >
                    Evaluate Structural Complexity
                  </button>
                  {creatorYield && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#030814] p-3 rounded-xl border border-[#1e3a5f]">
                      <div>
                        <span className="text-[10px] text-slate-500 block">COMPLEXITY</span>
                        <strong className="text-sm text-white">{creatorYield.complexityIndex} / 100</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">TERM DENSITY</span>
                        <strong className="text-sm text-[#38bdf8]">{creatorYield.ipDensity}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">WORD COUNT</span>
                        <strong className="text-sm text-sky-300">{creatorYield.wordCount} words</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">TELEMETRY UNITS</span>
                        <strong className="text-sm text-[#00f0ff] font-mono">
                          {creatorYield.tokenizedMiningYieldUsd} SVU
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {rbacTier === 'TIER_2' && (
                <div className="bg-[#061124] border border-sky-500/40 rounded-xl p-4 space-y-4">
                  <textarea
                    rows={3}
                    value={enterpriseEndpoints}
                    onChange={(e) => setEnterpriseEndpoints(e.target.value)}
                    className="w-full bg-[#030814] border border-sky-500/40 rounded-lg p-2.5 text-xs text-slate-100 font-mono"
                  />
                  <button
                    onClick={handleRunEnterpriseAudit}
                    className="px-4 py-2 bg-[#0a2342] hover:bg-[#103666] text-sky-300 font-bold rounded-lg border border-sky-400/40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Run Endpoint Exposure Audit</span>
                  </button>
                  {enterpriseAuditResult && (
                    <div className="p-4 bg-[#030814] border border-sky-500/40 rounded-xl space-y-2">
                      {enterpriseAuditResult.trajectoryMapping.map((ep: any, idx: number) => (
                        <div
                          key={idx}
                          className="p-2 rounded bg-[#050d1c] border border-[#132642] flex items-center justify-between text-[11px]"
                        >
                          <div>
                            <code className="text-[#00f0ff]">{ep.endpoint}</code>
                            <span className="text-slate-400 text-[10px] block">{ep.notes}</span>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-sky-300">
                            {ep.risk}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {rbacTier === 'TIER_3' && (
                <div className="bg-[#061124] border border-[#1e3a5f] rounded-xl p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">Organization:</label>
                      <input
                        type="text"
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        className="w-full bg-[#030814] border border-[#1e3a5f] rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">Credential ID:</label>
                      <input
                        type="text"
                        value={credentialId}
                        onChange={(e) => setCredentialId(e.target.value)}
                        className="w-full bg-[#030814] border border-[#1e3a5f] rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">Email Domain:</label>
                      <input
                        type="text"
                        value={emailDomain}
                        onChange={(e) => setEmailDomain(e.target.value)}
                        className="w-full bg-[#030814] border border-[#1e3a5f] rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                  <button
                    onClick={handleGateEvaluation}
                    disabled={evaluatingGate}
                    className="px-4 py-2 bg-[#0a2342] hover:bg-[#103666] text-[#00f0ff] font-bold rounded-lg border border-[#00f0ff]/40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{evaluatingGate ? 'VERIFYING...' : 'VERIFY CREDENTIALS'}</span>
                  </button>

                  {gateStatus && (
                    <div className="p-4 bg-[#030814] border border-[#1e3a5f] rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <strong className="text-sm text-white">
                          {gateStatus.firmName} ({gateStatus.status})
                        </strong>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-500/40">
                          {gateStatus.authorizedForForensicSeals ? 'AUTHORIZED' : 'SESSION LOGGED'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{gateStatus.referenceNote}</p>
                      {gateStatus.telemetryIdentifier && (
                        <div className="text-[11px] text-cyan-300">Ref: {gateStatus.telemetryIdentifier}</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CISSP TECHNICAL SEAL */}
          {activeTab === 'SEAL' && (
            <div className="space-y-5">
              <div className="bg-[#061124] border border-[#1e3a5f] rounded-xl p-5 flex flex-wrap md:flex-nowrap items-center gap-6">
                <div className="relative w-32 h-32 shrink-0 rounded-2xl overflow-hidden border-2 border-sky-400/60 shadow-2xl bg-black">
                  <img
                    src="/assets/aistudio/84e49c0a-f1ea-48d6-b8d5-deb173c4d551_f58b7639.jpeg"
                    alt="Official Trust Seal"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2">
                    <Award className="w-5 h-5 text-sky-400" />
                    <h3 className="text-base font-bold text-white tracking-wide">
                      CISSP TECHNICAL VERIFICATION SEAL
                    </h3>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Under the information security oversight of <strong>Gary A. Couch, CISSP #92912, CIP</strong>, exported JSONL manifests, HTTP 402 records, and audio stem checksums include deterministic SHA-256 digests and 128-D vector coordinates.
                  </p>
                </div>
              </div>

              <div className="bg-[#030814] border border-[#1e3a5f] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400 font-bold">
                  <span>CRYPTOGRAPHIC PROVENANCE EXPORT HEADER:</span>
                </div>
                <pre className="p-3 bg-black/80 rounded-lg border border-[#1e3a5f] text-xs font-mono text-[#00f0ff] leading-relaxed overflow-x-auto">
                  {IMMUTABLE_PROVENANCE_HEADER}
                </pre>
              </div>
            </div>
          )}

          {/* TAB 5: TECHNICAL GOVERNANCE */}
          {activeTab === 'GOVERNANCE' && (
            <div className="space-y-5">
              <div className="bg-[#061124] border border-[#00f0ff]/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    YOURBESTLIFE LLC (YBL250) &amp; DIGITAL REALM SCIENCES (DRS)
                  </h2>
                  <p className="text-xs text-sky-300 mt-1">
                    Open Web Standards (W3C ISO-8601, Schema.org, ISNI 0000 0005 2901 4366, C2PA v2.0, SHA-256)
                  </p>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(
                      'YourBestLife LLC (YBL250) / DRS Technical Governance: Open Web Standards (SHA-256, ISO-8601, C2PA v2.0, ISNI 0000 0005 2901 4366).'
                    );
                    setCopiedGovernance(true);
                    setTimeout(() => setCopiedGovernance(false), 2000);
                  }}
                  className="px-4 py-2 bg-[#00f0ff] hover:bg-[#0284c7] text-black font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedGovernance ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedGovernance ? 'COPIED' : 'COPY GOVERNANCE SPEC'}</span>
                </button>
              </div>

              <div className="bg-[#050d1c] border border-[#1e3a5f] rounded-xl p-5 space-y-2 text-xs text-slate-300 leading-relaxed">
                <p>
                  Digital Realm Sciences (DRS) is an educational initiative advancing digital security literacy, cryptographic byte verification, and structured machine-to-machine perimeter telemetry.
                </p>
                <p>
                  All internal ST/SVU telemetry tokens and arcade scores remain strictly separate from verified on-chain settlement rails (Trust Wallet Native ETH &amp; SOL).
                </p>
              </div>
            </div>
          )}

          {/* TAB 6: SCHEMA.ORG PROVENANCE */}
          {activeTab === 'PROVENANCE' && (
            <div className="space-y-5">
              <div className="bg-[#061124] border border-cyan-500/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-white">SCHEMA.ORG STRUCTURED PROVENANCE PAYLOAD</h2>
                  <p className="text-xs text-cyan-300 mt-0.5">
                    YourBestLife250 Security Media Vault &bull; Canonical Machine-Readable Schema
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="/catalog/provenance-ledger"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0a2342] hover:bg-[#103666] text-[#00f0ff] text-xs font-bold rounded-lg border border-[#00f0ff]/40"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>/catalog/provenance-ledger</span>
                  </a>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(
                        JSON.stringify(
                          selectedSchemaType === 'UNIFIED' ? COMPLETE_PROVENANCE_SCHEMA : PLATFORM_HEADLINE_METRICS,
                          null,
                          2
                        )
                      );
                      setCopiedProvenance(true);
                      setTimeout(() => setCopiedProvenance(false), 2000);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00f0ff] hover:bg-[#0284c7] text-black font-bold text-xs rounded-lg cursor-pointer"
                  >
                    {copiedProvenance ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedProvenance ? 'COPIED JSON-LD' : 'COPY JSON-LD'}</span>
                  </button>
                </div>
              </div>

              <div className="bg-[#050d1c] border border-cyan-500/40 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1e3a5f]">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs font-bold text-white uppercase">JSON-LD Inspector</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSelectedSchemaType('UNIFIED')}
                      className={`px-2.5 py-1 text-[10px] rounded border cursor-pointer ${
                        selectedSchemaType === 'UNIFIED'
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500 font-bold'
                          : 'bg-black/40 text-slate-400 border-slate-800'
                      }`}
                    >
                      Unified Vault Schema
                    </button>
                    <button
                      onClick={() => setSelectedSchemaType('HEADLINE')}
                      className={`px-2.5 py-1 text-[10px] rounded border cursor-pointer ${
                        selectedSchemaType === 'HEADLINE'
                          ? 'bg-sky-500/20 text-sky-300 border-sky-500 font-bold'
                          : 'bg-black/40 text-slate-400 border-slate-800'
                      }`}
                    >
                      ProfilePage Schema
                    </button>
                  </div>
                </div>
                <pre className="p-3 bg-black/60 rounded-lg border border-[#1e3a5f] text-[10px] text-sky-300 overflow-x-auto max-h-64">
                  {JSON.stringify(
                    selectedSchemaType === 'UNIFIED' ? COMPLETE_PROVENANCE_SCHEMA : PLATFORM_HEADLINE_METRICS,
                    null,
                    2
                  )}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="bg-[#061124] border-t border-[#1e3a5f] px-6 py-3 flex items-center justify-between text-xs text-slate-400">
          <span>Multi-Dimensional Vector Mapping Vault &bull; CISSP #92912 &bull; SHA-256 Verified</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#0a2342] hover:bg-[#103666] text-[#00f0ff] font-bold border border-[#1e3a5f] transition-colors cursor-pointer"
          >
            Close Vault Console
          </button>
        </div>
      </div>
    </div>
  );
};
