export type HitCategory = 
  | 'Human/Browser' 
  | 'Rogue Scraper' 
  | 'ByteDance / Spider' 
  | 'Commercial AI Agent'
  | 'Meta / Facebook Crawler'
  | 'Targeted Subject Recon (Canary Hit)'
  | 'Automated Crawler';

export interface ForensicWho {
  ip: string;
  asn: string;
  country: string;
  city?: string;
  user_agent: string;
  fingerprint_ja4?: string;
  client_type?: string;
}

export interface ForensicWhat {
  target_domain: string;
  target_path: string;
  method?: string;
  l402_action?: string;
  challenge_macaroon?: string;
  preimage_verified?: boolean;
  disposition?: string;
  payload_preview?: string | null;
}

export interface TelemetryHit {
  id: string;
  timestamp: string;
  isoTimestamp?: string;
  ip: string;
  domain?: string;
  org?: string;
  asn?: string;
  country?: string;
  city?: string;
  path: string;
  method?: string;
  ua: string;
  fingerprintJa4?: string;
  clientType?: string;
  l402Action?: string;
  challengeMacaroon?: string;
  preimageVerified?: boolean;
  disposition?: string;
  payloadPreview?: string | null;
  who?: ForensicWho;
  what?: ForensicWhat;
  category: HitCategory;
  headers: Record<string, any>;
  isTarget: boolean;
  status?: number;
  tollTriggered?: boolean;
  requiredSvu?: number;
  enterpriseSurcharge?: boolean;
  paymentHash?: string;
  isCanaryHit?: boolean;
  identityContext?: string;
  l402?: {
    macaroon: string;
    invoice: string;
    wwwAuthenticate: string;
    rawWire: string;
    body: {
      status: number;
      error: string;
      message: string;
      toll?: string;
      node: string;
      protocol?: string;
      domain?: string;
      vectorTokenId?: string;
      minedSvu?: string;
      frozenCapitalUsd?: string;
      governance?: string;
    };
  };
  // Axiom Anti-BDCS Phase 1 Anonymization & Vault Isolation fields
  targetId?: string; // e.g. "Target-Alpha", "Bot-01", "Scraper-04"
  threatCategory?: string; // e.g. "Automated Crawler", "Credential Stuffer", "JA4 Fingerprint Match"
  threatStatus?: 'INTERCEPTED' | 'VAULTED';
  attackerComputeBurnedUsd?: number; // e.g. 0.0042
  attackerComputeBurnedFormatted?: string; // e.g. "$0.004"
  isMasked?: boolean;
  isRealExternal?: boolean;
  vaultReferenceId?: string;
  vectorTokenId?: string; // e.g. "TOKEN-VECTOR-A7F9B2C4"
  minedSvu?: number; // e.g. 145.0
  frozenAssetClass?: string;
}

export interface SecurityVectorVaultRecord {
  vectorTokenId: string;
  timestamp: string;
  botId: string;
  botName: string;
  corporateOwner: string;
  targetDomain: string;
  targetPath: string;
  threatCategory: string;
  ja4FingerprintComplexity: number;
  asnRiskScore: number;
  minedSvu: number;
  attackerComputeBurnedUsd: number;
  frozenAssetClass: string;
  status: 'FROZEN_IN_VAULT';
  structuralHash: string;
  tokenSignature: string;
  dimensions: number;
  provenanceHeader: string;
}

// Backwards-compatibility alias during security transition
export type SovereignVectorVaultRecord = SecurityVectorVaultRecord;

export interface PlayerArcadeEconomy {
  playerSvuBalance: number;
  playerScore: number;
  playerStMined: number;
  highestWave: number;
  totalBotsChomped: number;
  totalTokensMinted: number;
  activeDomainSlots: number;
  unlockedPowerups: string[];
  activeBoosters: {
    quantumZoom: boolean;
    computeTurbo: boolean;
    ja4TrapNet: boolean;
  };
}

export interface StreamMessage {
  type: 'INIT' | 'HIT' | 'CLEAR';
  history?: TelemetryHit[];
  hit?: TelemetryHit;
}

export interface RadarBlip {
  id: string;
  hit: TelemetryHit;
  angle: number; // in radians 0 to 2*PI
  distance: number; // 0 to 1 normalized radius
  createdAt: number; // timestamp
  alpha: number; // fading opacity
}

export interface GenesisVectorRecord {
  id: string;
  tokenId: 'TOKEN-VECTOR-ARCH-01' | 'TOKEN-VECTOR-STEM-02' | 'TOKEN-DCS-GENESIS-70P' | 'TOKEN-DCS-GENESIS-17P';
  subTokenId: string;
  assetId: string;
  assetTitle: string;
  pageNumber: number;
  totalDocPages: number;
  sectionTitle: string;
  contentSummary: string;
  rawContentExcerpt: string;
  dimensions: number;
  vectorEmbedding: number[];
  structuralHash: string;
  tokenSignature: string;
  trajectory: {
    textDensity: number;
    ipDensity: number;
    complexityIndex: number;
    entropy: number;
    geometryCentroid: [number, number, number];
  };
  evidenceMetadata: {
    authorship: string;
    securityOversight: string;
    cisspNumber: string;
    isni: string;
    uccFiling: string;
    dossierReference: string;
    legalBasis: string;
    compliance: string;
    sourceDocument: string;
    mintedAt: string;
  };
}

export interface VectorOverlapResult {
  isInfringementMatch: boolean;
  overlapPercentage: number;
  matchedTokenId: string;
  matchedSubTokenId: string;
  matchedSection: string;
  matchedPage: number;
  cosineSimilarity: number;
  hnswVectorDistance: number;
  verdict: 'HIGH_VECTOR_OVERLAP' | 'INDEPENDENT_ASSET_SCAN';
  vectorMatchNote: string;
  provenanceHeader: string;
  exactGeometricTrajectory: {
    inputTrajectory: { textDensity: number; ipDensity: number; complexityIndex: number; entropy: number };
    benchmarkTrajectory: { textDensity: number; ipDensity: number; complexityIndex: number; entropy: number };
    geometricVectorDelta: number;
  };
  lineageMatrix: Array<{
    pageNumber: number;
    section: string;
    similarity: number;
    token: string;
  }>;
  generatedAt: string;
}

export interface LawFirmGateStatus {
  firmName: string;
  stateBarId: string;
  emailDomain: string;
  status: 'CLEAN' | 'TELEMETRY_LOGGED' | 'NEW_FIRM';
  telemetryIdentifier?: string;
  tokenizedTrackingUrl?: string;
  authorizedForForensicSeals: boolean;
  referenceNote: string;
}

export const IMMUTABLE_PROVENANCE_HEADER = `[ CRYPTOGRAPHIC VECTOR RECORD | SHA-256 + 128-D MANIFEST ]
Framework: Axiom Vector Telemetry Architecture
System Architect: CISSP Security Engineer (#92912, CIP) / YourBestLife LLC
Verification Engine: Multi-Dimensional Vector Token Mapping Vault`;

export type TargetAssetType = 
  | 'AUDIO_MASTER_STEMS' 
  | 'THESIS_GEOMETRY' 
  | 'VECTOR_BENCHMARK' 
  | 'REALTIME_TELEMETRY' 
  | 'SYSTEM_CREDENTIALS' 
  | 'GENERAL_INDEX';

export type ScrapingIntent = 
  | 'AI_PRETRAINING_EXTRACTION' 
  | 'COMPETITIVE_SCRAPING' 
  | 'METADATA_HARVESTING' 
  | 'RECONNAISSANCE_PROBE';

export type ScraperStatus = 
  | 'ACTIVE_MINING_DRAIN' 
  | 'METERED_TELEMETRY' 
  | 'CONTAINMENT_HOLD' 
  | 'NEW_REGISTRATION';

export interface BotVectorRecord {
  id: string;
  tokenId: string; // e.g. TOKEN-BOT-BYTEDANCE-7F9A
  botId: string;
  botName: string;
  corporateEntity: string;
  asn: string;
  ip: string;
  geoOrigin: {
    country: string;
    city: string;
    lat: number;
    lng: number;
    datacenter: string;
  };
  targetDomain: string;
  targetPath: string;
  targetAssetType: TargetAssetType;
  scrapingIntent: ScrapingIntent;
  ja4Fingerprint: string;
  dimensions: number;
  vectorEmbedding: number[]; // 128-D normalized signed coordinates
  structuralHash: string;
  tokenSignature: string; // HMAC-SHA256 bound to geometry
  minedBlock: {
    blockHeight: number;
    blockHash: string;
    svuMined: number;
    attackerComputeBurnedUsd?: number;
    timestamp: string;
  };
  provenanceHeader: string;
  timestamp: string;
}

export interface BotStrippedForensics {
  why: {
    motive: string;
    intentSummary: string;
    targetObjective: string;
    riskSeverity: 'CRITICAL' | 'HIGH' | 'MAXIMUM' | 'EXTREME';
  };
  what: {
    engine: string;
    ja4Fingerprint: string;
    targetAsset: string;
    httpMethod: string;
    payloadEntropy: string;
    headersCaptured: number;
  };
  where: {
    originASN: string;
    clientIp: string;
    originCountry: string;
    cloudDatacenter: string;
    targetDomain: string;
    destinationSector: string;
  };
  financialExhaustion: {
    startingCapitalUsd: number;
    startingCapitalFormatted: string;
    siphonedCapitalUsd: number;
    capitalRemainingUsd: number;
    capitalRemainingFormatted: string;
    extractedEnergySvu: number;
    drainPercentage: number;
    retentionSeconds: number;
    disposition: string;
  };
}

export interface ScraperTelemetrySnapshot {
  who: {
    ip: string;
    asn: string;
    country: string;
    city: string;
    user_agent: string;
    ja4: string;
    client_type?: string;
  };
  what: {
    domain: string;
    path: string;
    method: string;
    intent: ScrapingIntent;
    asset: TargetAssetType;
    httpStatus?: number;
  };
  whereFrom: {
    country: string;
    city: string;
    facility: string;
    coordinates: [number, number];
    bgpAsnPath: string;
  };
  whereGoing: {
    destinationVault: string;
    protocol: string;
    targetDomain: string;
  };
  whatCollecting: {
    resource: string;
    estimatedBytes: number;
    sensitivity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
    targetAssetClass: string;
  };
}

export interface ScraperProfile {
  id: string; // e.g. bytedance-spider
  name: string;
  corporateOwner: string;
  primaryAsn: string;
  knownSubnets: string[];
  knownJa4Fingerprints: string[];
  tokenId: string;
  status: ScraperStatus;
  totalHits: number;
  totalPayloadBytesIngested: number;
  totalSvuMined: number;
  totalCompoundingDebtUsd: number;
  firstSeen: string;
  lastSeen: string;
  targetedAssets: {
    audioStemsPct: number;
    thesisGeometryPct: number;
    evidenceDossierPct: number;
    telemetryPct: number;
    credentialsPct: number;
  };
  recentTelemetry: ScraperTelemetrySnapshot;
  statutoryTariffPerHitUsd: number;
  enforcementNotes: string;
}

export interface RadarCameraTelemetry {
  opticalMode: 'CAMERA_OPTIC' | 'RADAR_SWEEP' | 'SPECTRAL_VECTOR';
  targetLock: boolean;
  zoomLevel: number;
  who: {
    ip: string;
    asn: string;
    org: string;
    country: string;
    city: string;
    userAgent: string;
    ja4: string;
    clientType: string;
  };
  what: {
    domain: string;
    path: string;
    method: string;
    httpStatus: number;
    l402Action: string;
    disposition: string;
  };
  whereFrom: {
    country: string;
    city: string;
    datacenter: string;
    coordinates: [number, number];
    bgpPath: string;
  };
  whereGoing: {
    targetRepository: string;
    ingressPort: number;
    sslTlsVersion: string;
    destinationGeo: string;
  };
  whatCollecting: {
    assetType: TargetAssetType;
    classification: string;
    estimatedHarvestVolume: string;
    threatGrade: 'SEVERE' | 'ELEVATED' | 'MONITORED';
  };
  vectorToken: string;
  svuMined: number;
  miningBlockId: string;
  provenanceSeal: string;
}

export interface MinedCurrencyBlock {
  blockHeight: number;
  blockHash: string;
  botId: string;
  botName: string;
  corporateEntity: string;
  svuMined: number;
  bytesHarvested: number;
  ja4PenaltyApplied: boolean;
  timestamp: string;
  txProof: string;
}

export interface CurrencyMiningLedger {
  currencyName: string;
  currencySymbol: string;
  subUnitName: string;
  totalCirculatingSvu: number;
  totalBotsMined: number;
  totalBlocksMinted: number;
  totalStatutoryDebtUsd: number;
  exchangeRateUsdPerSvu: number;
  recentBlocks: MinedCurrencyBlock[];
  treasuryAllocations: {
    forensicDefenseReservePct: number;
    creatorRoyaltyVaultPct: number;
    cisspAuditPoolPct: number;
  };
}export interface UserSession {
  isAuthenticated: boolean;
  userEmail: string;
  role: 'CREATOR' | 'ENTERPRISE' | 'LEGAL_COUNSEL' | 'GUEST';
  roleTitle: string;
  firmName?: string;
  stateBarId?: string;
  vectorTokenId: string;
  sessionStartedAt: string;
  securityClearance: 'TIER-1' | 'TIER-2' | 'TIER-3-LEGAL' | 'UNVERIFIED';
}
