// NodeTelemetryRegistry.ts: Targeted Node, Per-Category ST & 4-Bucket Telemetry Engine

export type ThreatCategory =
  | 'EXPLOIT_EXECUTION_PROBE'   // Destructive methods, SQLi, command injection, path traversal & SSRF probes
  | 'DISRUPTION_IDENTITY_CUT'   // High-yield connection & IP identity interceptors
  | 'UMBILICAL_CORDS'           // Persistent high-bandwidth background tethering
  | 'TRACKING_VECTORS'          // Spatial vector index probes & perimeter mapping
  | 'TRACKING_WORKERS';         // Distributed scraper nodes & execution workers

export const CANONICAL_THREAT_CATEGORIES: ThreatCategory[] = [
  'EXPLOIT_EXECUTION_PROBE',
  'DISRUPTION_IDENTITY_CUT',
  'UMBILICAL_CORDS',
  'TRACKING_VECTORS',
  'TRACKING_WORKERS'
];

export const CANONICAL_STRUCTURAL_LYRIC_TOKENS = [
  'I Wish',
  'Indigenous',
  'Mariachi Sovereign',
  'Cántico Sagrado'
] as const;

export const STRUCTURAL_LYRIC_TOKEN_COVERAGE = '3/4' as const;

export interface ThreatNode {
  nodeId: string;
  category: ThreatCategory;
  originIp: string;
  fiatYieldPerMin: number;        // Bucket B: SCANNER_BURN_BENCHMARK ($/min, non-cash)
  scannerBurnPerHourUsd?: number; // Explicit $/hr = fiatYieldPerMin * 60
  stUnitsMetered: number;         // Bucket A: SECURITY_INTEL_ST metered units
  connectionDisruptionLevel: 'LOW' | 'MEDIUM' | 'CRITICAL';
  status: 'ACTIVE_CONTAINMENT' | 'METERED' | 'ISOLATED';
}

export interface CategoryTelemetryMetric {
  category: ThreatCategory;
  label: string;
  activeNodes: number;
  stMetered: number;
  hitsCount: number;
  scannerBurnPerMinUsd: number;
  scannerBurnPerHourUsd: number; // Explicit per_min_rate * 60
  criticalNodes: number;
}

const CATEGORY_LABELS: Record<ThreatCategory, string> = {
  EXPLOIT_EXECUTION_PROBE: 'Exploit, Injection & Destructive Execution Probes',
  DISRUPTION_IDENTITY_CUT: 'Disruption & Identity Cut Interceptors',
  UMBILICAL_CORDS: 'Umbilical Cord Stem/Media Tethers',
  TRACKING_VECTORS: 'Tracking Vectors & Spatial Index Probes',
  TRACKING_WORKERS: 'Tracking Workers & Distributed Scrapers'
};

const DESTRUCTIVE_HTTP_METHODS = new Set(['DELETE', 'PUT', 'PATCH']);

const SQLI_PROBE_RE =
  /\b(?:union\s+(?:all\s+)?select|select\b[\s\S]{0,60}\bfrom|drop\s+(?:table|database)|insert\s+into|update\s+\w+\s+set)\b|(?:'\s*or\s+['"]?1['"]?\s*=\s*['"]?1|(?:^|[\s?&'=])--(?:\s|$))/i;

const CMD_INJECTION_PATH_RE =
  /(?:;|&&|\|\||\$\(|`|\b\/bin\/(?:sh|bash)\b|\bcmd\.exe\b|\b(?:curl|wget)\s+)/i;

const CMD_INJECTION_GLOBAL_RE =
  /(?:&&|\|\||\$\(|`[^`]*`|\b\/bin\/(?:sh|bash)\b|\bcmd\.exe\b|\b(?:curl|wget)\s+https?:\/\/)/i;

const PATH_TRAVERSAL_PROBE_RE =
  /(?:\.\.[\\/]|\/etc\/passwd\b|win\.ini\b|\/\.env(?:\b|$)|\/\.git(?:\/|$)|\/wp-admin(?:\b|\/|$)|\/config(?:\.|\/|$))/i;

const SSRF_METADATA_PROBE_RE =
  /(?:169\.254\.169\.254|file:\/\/|(?:[?&](?:url|uri|target|dest|redirect|next|callback|host|endpoint)=|https?:\/\/)(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]))/i;

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function isExploitExecutionProbe(input: {
  path?: string;
  method?: string;
  query?: string;
  body?: string;
  ua?: string;
  headers?: Record<string, any> | string;
  classificationFlag?: string | null;
} = {}): boolean {
  const methodUpper = String(input.method || '').trim().toUpperCase();
  if (DESTRUCTIVE_HTTP_METHODS.has(methodUpper)) {
    return true;
  }

  const rawPathAndQuery = [input.path || '', input.query || '', input.body || ''].filter(Boolean).join(' ');
  const decodedPathAndQuery = safeDecode(rawPathAndQuery);
  const pathCandidates = `${rawPathAndQuery} ${decodedPathAndQuery}`;

  let headersText = '';
  if (typeof input.headers === 'string') {
    headersText = input.headers;
  } else if (input.headers && typeof input.headers === 'object') {
    try {
      headersText = JSON.stringify(input.headers);
    } catch {
      headersText = '';
    }
  }

  const globalCandidates = `${pathCandidates} ${input.ua || ''} ${headersText} ${input.classificationFlag || ''}`;

  if (SQLI_PROBE_RE.test(globalCandidates)) return true;
  if (CMD_INJECTION_PATH_RE.test(pathCandidates)) return true;
  if (CMD_INJECTION_GLOBAL_RE.test(globalCandidates)) return true;
  if (PATH_TRAVERSAL_PROBE_RE.test(pathCandidates)) return true;
  if (SSRF_METADATA_PROBE_RE.test(globalCandidates)) return true;

  return false;
}

export function classifyThreatCategory(input: {
  path?: string;
  method?: string;
  query?: string;
  body?: string;
  headers?: Record<string, any> | string;
  ua?: string;
  asn?: string;
  tier?: number | string;
  lane?: string;
  mode?: string;
  classificationFlag?: string | null;
  category?: string;
} = {}): ThreatCategory {
  const cat = String(input.category || '').toUpperCase();
  if (cat === 'EXPLOIT_EXECUTION_PROBE') return 'EXPLOIT_EXECUTION_PROBE';
  if (cat === 'DISRUPTION_IDENTITY_CUT') return 'DISRUPTION_IDENTITY_CUT';
  if (cat === 'UMBILICAL_CORDS') return 'UMBILICAL_CORDS';
  if (cat === 'TRACKING_VECTORS') return 'TRACKING_VECTORS';
  if (cat === 'TRACKING_WORKERS') return 'TRACKING_WORKERS';

  // Highest-priority exploit / injection / traversal / SSRF / destructive-method detection
  if (isExploitExecutionProbe(input)) {
    return 'EXPLOIT_EXECUTION_PROBE';
  }

  const combined = [
    input.path || '',
    input.ua || '',
    input.asn || '',
    input.lane || '',
    input.mode || '',
    input.classificationFlag || ''
  ]
    .join(' ')
    .toLowerCase();

  if (
    combined.includes('spoof') ||
    combined.includes('blacklist') ||
    combined.includes('laovejanegra886') ||
    combined.includes('disruption') ||
    combined.includes('identity') ||
    combined.includes('bypass') ||
    combined.includes('impersonator')
  ) {
    return 'DISRUPTION_IDENTITY_CUT';
  }

  if (
    combined.includes('/stems/') ||
    combined.includes('/audio/') ||
    combined.includes('umbilical') ||
    combined.includes('suno') ||
    combined.includes('bytespider') ||
    combined.includes('394089') ||
    combined.includes('138699') ||
    combined.includes('vocal') ||
    combined.includes('xania')
  ) {
    return 'UMBILICAL_CORDS';
  }

  if (
    combined.includes('/vectors/') ||
    combined.includes('/api/arena/consume') ||
    combined.includes('/api/security-tokens') ||
    combined.includes('gptbot') ||
    combined.includes('claudebot') ||
    combined.includes('anthropic') ||
    combined.includes('openai') ||
    combined.includes('8075') ||
    combined.includes('vector') ||
    combined.includes('genesis')
  ) {
    return 'TRACKING_VECTORS';
  }

  return 'TRACKING_WORKERS';
}

export class NodeTelemetryRegistry {
  private registry: Map<string, ThreatNode> = new Map();
  private categoryRuntimeSt: Record<ThreatCategory, number> = {
    EXPLOIT_EXECUTION_PROBE: 0,
    DISRUPTION_IDENTITY_CUT: 0,
    UMBILICAL_CORDS: 0,
    TRACKING_VECTORS: 0,
    TRACKING_WORKERS: 0
  };
  private categoryRuntimeHits: Record<ThreatCategory, number> = {
    EXPLOIT_EXECUTION_PROBE: 0,
    DISRUPTION_IDENTITY_CUT: 0,
    UMBILICAL_CORDS: 0,
    TRACKING_VECTORS: 0,
    TRACKING_WORKERS: 0
  };

  constructor() {
    // Strictly genuine live telemetry — no hardcoded static benchmark nodes seeded
  }

  public registerNode(node: ThreatNode): void {
    const normalized: ThreatNode = {
      ...node,
      scannerBurnPerHourUsd: Number(((node.fiatYieldPerMin || 0) * 60).toFixed(2)),
      stUnitsMetered: Number(node.stUnitsMetered || 0)
    };
    this.registry.set(normalized.nodeId, normalized);
  }

  public meterCategorySt(category: ThreatCategory, stAmount: number, hitsDelta = 1): void {
    const safeSt = Number.isFinite(stAmount) && stAmount > 0 ? Math.round(stAmount) : 0;
    this.categoryRuntimeSt[category] = (this.categoryRuntimeSt[category] || 0) + safeSt;
    this.categoryRuntimeHits[category] = (this.categoryRuntimeHits[category] || 0) + hitsDelta;
  }

  public queryByCategory(category: ThreatCategory): ThreatNode[] {
    const matchedNodes: ThreatNode[] = [];
    for (const node of this.registry.values()) {
      if (node.category === category) {
        matchedNodes.push(node);
      }
    }
    return matchedNodes;
  }

  public getCategoryBurnBenchmark(category: ThreatCategory): { perMinUsd: number; perHourUsd: number } {
    const nodes = this.queryByCategory(category);
    const perMinUsd = Number(nodes.reduce((sum, n) => sum + Number(n.fiatYieldPerMin || 0), 0).toFixed(2));
    return {
      perMinUsd,
      perHourUsd: Number((perMinUsd * 60).toFixed(2))
    };
  }

  public computePerCategorySnapshot(
    ledgerRecords: any[] = [],
    profiles: any[] = [],
    vectorizedPacketAndBlockSt = 0
  ): {
    categories: CategoryTelemetryMetric[];
    byCategory: Record<ThreatCategory, CategoryTelemetryMetric>;
    totalMeteredSt: number;
    totalScannerBurnPerMinUsd: number;
    totalScannerBurnPerHourUsd: number;
  } {
    const useRuntimeFallback = ledgerRecords.length === 0 && profiles.length === 0;
    const stBuckets: Record<ThreatCategory, number> = {
      EXPLOIT_EXECUTION_PROBE: useRuntimeFallback ? this.categoryRuntimeSt.EXPLOIT_EXECUTION_PROBE : 0,
      DISRUPTION_IDENTITY_CUT: useRuntimeFallback ? this.categoryRuntimeSt.DISRUPTION_IDENTITY_CUT : 0,
      UMBILICAL_CORDS: useRuntimeFallback ? this.categoryRuntimeSt.UMBILICAL_CORDS : 0,
      TRACKING_VECTORS: useRuntimeFallback ? this.categoryRuntimeSt.TRACKING_VECTORS : 0,
      TRACKING_WORKERS: useRuntimeFallback ? this.categoryRuntimeSt.TRACKING_WORKERS : 0
    };
    const hitBuckets: Record<ThreatCategory, number> = {
      EXPLOIT_EXECUTION_PROBE: useRuntimeFallback ? this.categoryRuntimeHits.EXPLOIT_EXECUTION_PROBE : 0,
      DISRUPTION_IDENTITY_CUT: useRuntimeFallback ? this.categoryRuntimeHits.DISRUPTION_IDENTITY_CUT : 0,
      UMBILICAL_CORDS: useRuntimeFallback ? this.categoryRuntimeHits.UMBILICAL_CORDS : 0,
      TRACKING_VECTORS: useRuntimeFallback ? this.categoryRuntimeHits.TRACKING_VECTORS : 0,
      TRACKING_WORKERS: useRuntimeFallback ? this.categoryRuntimeHits.TRACKING_WORKERS : 0
    };
    const distinctIps: Record<ThreatCategory, Set<string>> = {
      EXPLOIT_EXECUTION_PROBE: new Set<string>(),
      DISRUPTION_IDENTITY_CUT: new Set<string>(),
      UMBILICAL_CORDS: new Set<string>(),
      TRACKING_VECTORS: new Set<string>(),
      TRACKING_WORKERS: new Set<string>()
    };
    const observedBurnUsd: Record<ThreatCategory, number> = {
      EXPLOIT_EXECUTION_PROBE: 0,
      DISRUPTION_IDENTITY_CUT: 0,
      UMBILICAL_CORDS: 0,
      TRACKING_VECTORS: 0,
      TRACKING_WORKERS: 0
    };

    // Attribute persisted scraper_profiles.json per category
    for (const p of profiles) {
      const cat = classifyThreatCategory({
        path: p?.recentTelemetry?.what?.route || p?.recentTelemetry?.what?.path || '',
        method: p?.recentTelemetry?.what?.method || '',
        ua: p?.name || '',
        asn: p?.primaryAsn || '',
        category: p?.threatCategory
      });
      stBuckets[cat] += Math.round(Number(p?.totalSvuMined || 0));
      hitBuckets[cat] += Number(p?.totalHits || 0);
      const profIp = String(p?.recentTelemetry?.who?.ip || p?.id || '').trim();
      if (profIp) distinctIps[cat].add(profIp);
    }

    // Attribute persisted forensic_intercept_ledger.jsonl per category
    for (const rec of ledgerRecords) {
      const cat = classifyThreatCategory({
        path: rec?.what?.target_path || rec?.requested_path || rec?.route || rec?.path || '',
        method: rec?.what?.method || rec?.method || '',
        headers: rec?.headers,
        ua: rec?.who?.user_agent || rec?.user_agent || rec?.ua || '',
        asn: rec?.who?.asn || rec?.origin_asn || rec?.asn || '',
        tier: rec?.tier,
        lane: rec?.lane,
        mode: rec?.mode,
        classificationFlag: rec?.classification_flag,
        category: rec?.threat_category
      });
      const stVal = Number(rec?.st_accrued || rec?.minedSvu || 0);
      if (stVal > 0) {
        stBuckets[cat] += Math.round(stVal);
      }
      hitBuckets[cat] += 1;
      const ip = String(rec?.client_ip || rec?.ip || '').trim();
      if (ip && ip !== '[REDACTED_NODE_SECURE]') distinctIps[cat].add(ip);
      const burn = Number(rec?.attackerComputeBurnedUsd || 0);
      if (Number.isFinite(burn) && burn > 0) {
        observedBurnUsd[cat] += burn;
      }
    }

    // Attribute vectorized IP/security token packets & sealed vector proof blocks to TRACKING_VECTORS (never game points)
    if (vectorizedPacketAndBlockSt > 0) {
      stBuckets.TRACKING_VECTORS += Math.round(vectorizedPacketAndBlockSt);
    }

    const categories: CategoryTelemetryMetric[] = CANONICAL_THREAT_CATEGORIES.map((cat) => {
      const nodes = this.queryByCategory(cat);
      const dynamicNodesCount = distinctIps[cat].size + nodes.length;
      const nodeBurnPerMin = nodes.reduce((sum, n) => sum + Number(n.fiatYieldPerMin || 0), 0);
      const perMin = Number((nodeBurnPerMin + observedBurnUsd[cat]).toFixed(4));
      const perHr = Number((perMin * 60).toFixed(2));
      const nodeSt = nodes.reduce((sum, n) => sum + Number(n.stUnitsMetered || 0), 0);
      return {
        category: cat,
        label: CATEGORY_LABELS[cat],
        activeNodes: dynamicNodesCount,
        stMetered: Math.round(stBuckets[cat] + nodeSt),
        hitsCount: hitBuckets[cat],
        scannerBurnPerMinUsd: Number(perMin.toFixed(2)),
        scannerBurnPerHourUsd: perHr,
        criticalNodes:
          nodes.filter((n) => n.connectionDisruptionLevel === 'CRITICAL').length +
          (cat === 'DISRUPTION_IDENTITY_CUT' || cat === 'EXPLOIT_EXECUTION_PROBE' ? distinctIps[cat].size : 0)
      };
    });

    const byCategory = categories.reduce((acc, item) => {
      acc[item.category] = item;
      return acc;
    }, {} as Record<ThreatCategory, CategoryTelemetryMetric>);

    const totalMeteredSt = categories.reduce((sum, c) => sum + c.stMetered, 0);
    const totalScannerBurnPerMinUsd = Number(
      categories.reduce((sum, c) => sum + c.scannerBurnPerMinUsd, 0).toFixed(2)
    );
    const totalScannerBurnPerHourUsd = Number((totalScannerBurnPerMinUsd * 60).toFixed(2));

    return {
      categories,
      byCategory,
      totalMeteredSt,
      totalScannerBurnPerMinUsd,
      totalScannerBurnPerHourUsd
    };
  }

  public executeCategoryAudit(): void {
    console.log('================ AXIOM NODE TELEMETRY AUDIT ================');
    const snapshot = this.computePerCategorySnapshot();

    snapshot.categories.forEach((catMetric) => {
      console.log(`\n--- Category: [${catMetric.category}] ---`);
      console.log(`Active Nodes: ${catMetric.activeNodes}`);
      console.log(`Bucket A (SECURITY_INTEL_ST): ${catMetric.stMetered.toLocaleString()} ST`);
      console.log(
        `Bucket B (SCANNER_BURN_BENCHMARK, non-cash): $${catMetric.scannerBurnPerMinUsd.toFixed(2)}/min | $${catMetric.scannerBurnPerHourUsd.toFixed(2)}/hr`
      );
      console.log(`Critical Disruption Risk: ${catMetric.criticalNodes} nodes`);
    });

    console.log('\n=============================================================');
  }
}

export const canonicalTelemetryRegistry = new NodeTelemetryRegistry();

export function runNodeTelemetryQuery() {
  canonicalTelemetryRegistry.executeCategoryAudit();
}
