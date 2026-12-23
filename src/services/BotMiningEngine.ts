import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  BotVectorRecord,
  ScraperProfile,
  RadarCameraTelemetry,
  MinedCurrencyBlock,
  CurrencyMiningLedger,
  TargetAssetType,
  ScrapingIntent,
  TelemetryHit,
  IMMUTABLE_PROVENANCE_HEADER,
  SecurityVectorVaultRecord,
  SovereignVectorVaultRecord,
  PlayerArcadeEconomy
} from '../types';
import { isSyntheticOrInternalTelemetry } from '../../server/telemetry-isolation';

export const BOT_VAULT_SECRET = process.env.BOT_VAULT_SECRET || 'DRS_CISSP_92912_BOT_MINING_VAULT_2026';
export const PROFILES_STORAGE_PATH = path.join(process.cwd(), 'scraper_profiles.json');
export const MINING_LEDGER_STORAGE_PATH = path.join(process.cwd(), 'bot_mining_ledger.json');
export const SECURITY_VECTOR_VAULT_FILE = path.join(process.cwd(), 'security_vector_vault.jsonl');
export const SOVEREIGN_VECTOR_VAULT_FILE = SECURITY_VECTOR_VAULT_FILE;
export const PLAYER_ECONOMY_FILE = path.join(process.cwd(), 'player_arcade_economy.json');

// Strict real-telemetry mode: zero pre-seeded simulated scraper profiles
export class BotMiningEngine {
  private static instance: BotMiningEngine;
  private profiles: Map<string, ScraperProfile> = new Map();
  private botVectors: BotVectorRecord[] = [];
  private minedBlocks: MinedCurrencyBlock[] = [];
  private blockHeight = 1; // Real block counter starting at 1
  private playerEconomy: PlayerArcadeEconomy = {
    playerSvuBalance: 0,
    playerScore: 0,
    playerStMined: 0,
    highestWave: 1,
    totalBotsChomped: 0,
    totalTokensMinted: 0,
    activeDomainSlots: 1,
    unlockedPowerups: [],
    activeBoosters: {
      quantumZoom: false,
      computeTurbo: false,
      ja4TrapNet: false
    }
  };
  private vaultComputeBurnedUsd: number = 0;
  private vaultRecordCount: number = 0;

  private constructor() {
    this.hydrate();
  }

  public static getInstance(): BotMiningEngine {
    if (!BotMiningEngine.instance) {
      BotMiningEngine.instance = new BotMiningEngine();
    }
    return BotMiningEngine.instance;
  }

  private hydrate(): void {
    // 1. Load profiles & strip legacy debt/default flags
    try {
      if (fs.existsSync(PROFILES_STORAGE_PATH)) {
        const raw = fs.readFileSync(PROFILES_STORAGE_PATH, 'utf8');
        const list: ScraperProfile[] = JSON.parse(raw);
        let modified = false;
        for (const p of list) {
          const sanitizedStatus =
            (p.status as string) === 'DEFAULT_COMPOUNDING' || (p.status as string) === 'EVIDENTIARY_HOLD'
              ? 'ACTIVE_MINING_DRAIN'
              : p.status;
          if (
            sanitizedStatus !== p.status ||
            p.totalCompoundingDebtUsd !== 0 ||
            p.statutoryTariffPerHitUsd !== 0
          ) {
            modified = true;
          }
          this.profiles.set(p.id, {
            ...p,
            status: sanitizedStatus,
            totalCompoundingDebtUsd: 0,
            statutoryTariffPerHitUsd: 0
          });
        }
        if (modified) {
          this.persistProfiles();
        }
      }
    } catch (e) {
      console.warn('[BotMiningEngine] Could not load scraper_profiles.json; starting with 0 profiles until live ingress arrives.');
    }

    // 2. Load real mining ledger without seeding fake proof blocks
    try {
      if (fs.existsSync(MINING_LEDGER_STORAGE_PATH)) {
        const raw = fs.readFileSync(MINING_LEDGER_STORAGE_PATH, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.blocks)) {
          this.minedBlocks = parsed.blocks;
          this.blockHeight = Number(parsed.blockHeight) || (this.minedBlocks.length + 1);
        }
      }
    } catch (e) {
      console.warn('[BotMiningEngine] Could not load bot_mining_ledger.json; starting empty block ledger.');
    }

    // 3. Load vault telemetry counts first so minted token baseline reflects real records only
    let hydratedCount = 0;
    let hydratedBurnUsd = 0;
    try {
      if (fs.existsSync(SECURITY_VECTOR_VAULT_FILE)) {
        const rawVault = fs.readFileSync(SECURITY_VECTOR_VAULT_FILE, 'utf8');
        const lines = rawVault.trim().split('\n').filter(Boolean);
        hydratedCount = lines.length;
        for (const line of lines) {
          try {
            const rec = JSON.parse(line);
            const burn = Number(rec?.attackerComputeBurnedUsd);
            if (Number.isFinite(burn) && burn > 0) {
              hydratedBurnUsd += burn;
            }
          } catch {}
        }
      }
    } catch (e) {
      console.warn('[BotMiningEngine] Could not scan security_vector_vault.jsonl on hydrate:', e);
    }
    this.vaultRecordCount = hydratedCount;
    this.vaultComputeBurnedUsd = Math.round(hydratedBurnUsd * 1000) / 1000;

    // 4. Load player economy cleanly (zero seeded inflation)
    try {
      if (fs.existsSync(PLAYER_ECONOMY_FILE)) {
        const raw = fs.readFileSync(PLAYER_ECONOMY_FILE, 'utf8');
        const loaded = JSON.parse(raw);
        this.playerEconomy = {
          ...this.playerEconomy,
          ...loaded,
          playerSvuBalance: typeof loaded.playerSvuBalance === 'number' ? loaded.playerSvuBalance : 0,
          playerScore: typeof loaded.playerScore === 'number' ? loaded.playerScore : 0,
          playerStMined: typeof loaded.playerStMined === 'number' ? loaded.playerStMined : 0,
          highestWave: typeof loaded.highestWave === 'number' && loaded.highestWave >= 1 ? loaded.highestWave : 1,
          totalBotsChomped: typeof loaded.totalBotsChomped === 'number' ? loaded.totalBotsChomped : 0,
          totalTokensMinted: typeof loaded.totalTokensMinted === 'number' ? loaded.totalTokensMinted : hydratedCount
        };
      } else {
        this.playerEconomy.totalTokensMinted = hydratedCount;
        this.persistPlayerEconomy();
      }
    } catch (e) {
      this.playerEconomy.totalTokensMinted = hydratedCount;
      console.warn('[BotMiningEngine] Could not load player_arcade_economy.json; initialized at 0.');
    }
  }

  private persistProfiles(): void {
    try {
      const arr = Array.from(this.profiles.values());
      fs.writeFileSync(PROFILES_STORAGE_PATH, JSON.stringify(arr, null, 2), 'utf8');
    } catch (e) {
      console.error('[BotMiningEngine] Error writing scraper_profiles.json:', e);
    }
  }

  private persistLedger(): void {
    try {
      const data = {
        blockHeight: this.blockHeight,
        totalBlocks: this.minedBlocks.length,
        blocks: this.minedBlocks.slice(0, 200) // keep latest 200 blocks
      };
      fs.writeFileSync(MINING_LEDGER_STORAGE_PATH, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
      console.error('[BotMiningEngine] Error writing bot_mining_ledger.json:', e);
    }
  }

  public persistPlayerEconomy(): void {
    try {
      fs.writeFileSync(PLAYER_ECONOMY_FILE, JSON.stringify(this.playerEconomy, null, 2), 'utf8');
    } catch (e) {
      console.error('[BotMiningEngine] Error writing player_arcade_economy.json:', e);
    }
  }

  public persistSecurityVectorVault(record: SecurityVectorVaultRecord): void {
    try {
      fs.appendFileSync(SECURITY_VECTOR_VAULT_FILE, JSON.stringify(record) + '\n', 'utf8');
      this.vaultRecordCount += 1;
      const burn = Number(record.attackerComputeBurnedUsd);
      if (Number.isFinite(burn) && burn > 0) {
        this.vaultComputeBurnedUsd = Math.round((this.vaultComputeBurnedUsd + burn) * 1000) / 1000;
      }
      this.playerEconomy.totalTokensMinted += 1;
      this.persistPlayerEconomy();
    } catch (e) {
      console.error('[BotMiningEngine] Error writing security_vector_vault.jsonl:', e);
    }
  }

  // Backwards-compatible alias
  public persistSovereignVectorVault(record: SecurityVectorVaultRecord): void {
    this.persistSecurityVectorVault(record);
  }

  public calculateJa4Complexity(ja4: string): number {
    if (!ja4) return 35;
    let score = 40;
    if (ja4.includes('0123456789ab') || ja4.includes('browser001')) score += 35;
    if (ja4.startsWith('t13')) score += 15;
    const parts = ja4.split('_');
    if (parts.length >= 3) score += 10;
    return Math.min(100, Math.max(25, score));
  }

  public calculateAsnRiskScore(asn: string, org: string = ''): number {
    const combined = `${asn} ${org}`.toUpperCase();
    if (combined.includes('AS138699') || combined.includes('BYTEDANCE') || combined.includes('TIKTOK')) return 98;
    if (combined.includes('AS32934') || combined.includes('META') || combined.includes('FACEBOOK')) return 92;
    if (combined.includes('AS16509') || combined.includes('AMAZON') || combined.includes('AWS')) return 88;
    if (combined.includes('AS8075') || combined.includes('MICROSOFT') || combined.includes('OPENAI')) return 85;
    if (combined.includes('AS14061') || combined.includes('DIGITALOCEAN')) return 78;
    if (combined.includes('AS13335') || combined.includes('CLOUDFLARE')) return 60;
    return 50;
  }

  /**
   * Deterministically computes a 128-D normalized signed vector for any scraper hit
   * mathematically binding its structural geometry and forensic trajectory.
   */
  public computeBotVector(
    botSlug: string,
    ip: string,
    asn: string,
    ja4: string,
    targetPath: string,
    method: string,
    headersStr: string,
    dimensions: number = 128
  ): number[] {
    const rawFeed = `${botSlug}|${ip}|${asn}|${ja4}|${targetPath}|${method}|${headersStr}`;
    const vector = new Array(dimensions).fill(0);

    const tokens = rawFeed.toLowerCase().replace(/[^a-z0-9]/g, ' ').split(/\s+/).filter(t => t.length > 0);
    
    for (const token of tokens) {
      const hash1 = crypto.createHash('sha256').update(token).digest();
      const hash2 = crypto.createHash('sha256').update(hash1).digest();

      for (let i = 0; i < dimensions; i++) {
        const byteVal = hash1[i % hash1.length];
        const signByte = hash2[i % hash2.length];
        const sign = (signByte & 1) === 1 ? 1.0 : -1.0;
        vector[i] += sign * (byteVal / 255.0);
      }
    }

    // Geometry topology weight
    const ipParts = ip.split('.').map(Number);
    if (ipParts.length === 4) {
      for (let i = 0; i < 4; i++) {
        vector[i] += (ipParts[i] / 255.0) * 2.0;
      }
    }

    // JA4 structural projection
    const ja4Hash = crypto.createHash('sha256').update(ja4).digest();
    for (let i = 0; i < 16; i++) {
      vector[20 + i] += ((ja4Hash[i] % 100) / 50.0 - 1.0);
    }

    // L2 Normalize
    let sumSq = 0;
    for (let i = 0; i < dimensions; i++) {
      sumSq += vector[i] * vector[i];
    }
    const norm = Math.sqrt(sumSq) || 1.0;
    return vector.map(v => Math.round((v / norm) * 10000) / 10000);
  }

  /**
   * Identifies or registers a scraper bot from incoming telemetry
   */
  public classifyScraper(hit: TelemetryHit): { botId: string; name: string; corporate: string; isNew: boolean } {
    const ua = (hit.ua || '').toLowerCase();
    const asn = (hit.asn || '').toUpperCase();
    const ip = hit.ip || '';

    // ByteDance
    if (ua.includes('bytespider') || ua.includes('bytedance') || asn.includes('AS138699')) {
      return { botId: 'bytedance-spider', name: 'ByteDance Spider v4.2', corporate: 'ByteDance Ltd.', isNew: false };
    }
    // OpenAI
    if (ua.includes('gptbot') || ua.includes('openai') || asn.includes('AS8075')) {
      return { botId: 'openai-gptbot', name: 'OpenAI GPTBot / CC-Index', corporate: 'Microsoft / OpenAI', isNew: false };
    }
    // Anthropic
    if (ua.includes('claude') || ua.includes('anthropic')) {
      return { botId: 'anthropic-claude', name: 'Anthropic Claude-Web Scraper', corporate: 'Anthropic PBC', isNew: false };
    }
    // Meta
    if (/facebookexternalhit|meta-externalagent|meta-webindexer/i.test(ua) || asn.includes('AS32934')) {
      return { botId: 'meta-externalagent', name: 'Meta-ExternalAgent / WebIndexer', corporate: 'Meta Platforms, Inc.', isNew: false };
    }
    // AWS Recon
    if (asn.includes('AS16509') || ip.startsWith('198.51.100.') || /aws|amazon/i.test(hit.org || '')) {
      return { botId: 'aws-recon-ashburn', name: 'Amazon AWS Recon Node (us-east-1)', corporate: 'Amazon.com, Inc.', isNew: false };
    }
    // Scrapy / Headless python
    if (/scrapy|python|curl|wget|aiohttp/i.test(ua) || asn.includes('AS14061')) {
      return { botId: 'scrapy-stealth', name: 'Python Scrapy Stealth Recon', corporate: 'Rogue Datacenter Actor', isNew: false };
    }

    // Dynamic registration for unknown scrapers
    const slug = `bot-${crypto.createHash('md5').update(`${ip}-${asn}-${ua.slice(0, 30)}`).digest('hex').slice(0, 8)}`;
    return {
      botId: slug,
      name: `Autonomous Ingress Actor (${asn || 'Unk ASN'})`,
      corporate: hit.org || 'Unverified Corporate Ingress',
      isNew: !this.profiles.has(slug)
    };
  }

  /**
   * Classify target asset and intent
   */
  public classifyAssetAndIntent(pathStr: string, method: string): { asset: TargetAssetType; intent: ScrapingIntent } {
    const p = pathStr.toLowerCase();
    if (p.includes('/stems') || p.includes('/catalog')) {
      return { asset: 'AUDIO_MASTER_STEMS', intent: 'AI_PRETRAINING_EXTRACTION' };
    }
    if (p.includes('/thesis') || p.includes('chop-shop')) {
      return { asset: 'THESIS_GEOMETRY', intent: 'AI_PRETRAINING_EXTRACTION' };
    }
    if (p.includes('/stream') || p.includes('/telemetry')) {
      return { asset: 'REALTIME_TELEMETRY', intent: 'RECONNAISSANCE_PROBE' };
    }
    if (p.includes('/.env') || p.includes('/admin') || p.includes('/vault') || p.includes('/wp-login')) {
      return { asset: 'SYSTEM_CREDENTIALS', intent: 'RECONNAISSANCE_PROBE' };
    }
    if (p.includes('/vector') || p.includes('/benchmark')) {
      return { asset: 'VECTOR_BENCHMARK', intent: 'METADATA_HARVESTING' };
    }
    return { asset: 'GENERAL_INDEX', intent: 'METADATA_HARVESTING' };
  }

  /**
   * MINE EACH BOT WITH ALL THAT IT BRINGS:
   * Converts bot ingress payload, headers complexity, JA4 spoofing penalty,
   * and enterprise ASN weight into minted internal currency (Sovereign Vector Units / SVU).
   */
  public processHit(hit: TelemetryHit): {
    botVector: BotVectorRecord;
    profile: ScraperProfile;
    minedBlock: MinedCurrencyBlock;
    radarCamera: RadarCameraTelemetry;
  } {
    const isSyntheticOrInternal = isSyntheticOrInternalTelemetry(hit);
    const classification = this.classifyScraper(hit);
    const { asset, intent } = this.classifyAssetAndIntent(hit.path, hit.method || 'GET');

    const existingProfile = this.profiles.get(classification.botId);
    let profile = existingProfile ? (isSyntheticOrInternal ? { ...existingProfile } : existingProfile) : undefined;
    if (!profile) {
      // Auto-enroll new scraper profile
      const tokenId = `TOKEN-BOT-${classification.botId.toUpperCase().slice(0, 12)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      profile = {
        id: classification.botId,
        name: classification.name,
        corporateOwner: classification.corporate,
        primaryAsn: hit.asn || 'AS-AUTO',
        knownSubnets: [hit.ip ? `${hit.ip.split('.').slice(0, 3).join('.')}.0/24` : '0.0.0.0/0'],
        knownJa4Fingerprints: [hit.fingerprintJa4 || 't13d1516h2_8da67007ff03_0123456789ab'],
        tokenId,
        status: 'NEW_REGISTRATION',
        totalHits: 0,
        totalPayloadBytesIngested: 0,
        totalSvuMined: 0,
        totalCompoundingDebtUsd: 0,
        firstSeen: new Date().toISOString(),
        lastSeen: new Date().toISOString(),
        targetedAssets: {
          audioStemsPct: 20,
          thesisGeometryPct: 20,
          evidenceDossierPct: 20,
          telemetryPct: 20,
          credentialsPct: 20
        },
        recentTelemetry: {
          who: {
            ip: hit.ip,
            asn: `${hit.asn} ${hit.org}`,
            country: hit.country || 'US',
            city: hit.city || 'Edge',
            user_agent: hit.ua,
            ja4: hit.fingerprintJa4 || 't13d1516h2_8da67007ff03_0123456789ab',
            client_type: hit.clientType || 'Automated Node'
          },
          what: {
            domain: hit.domain || 'digitalrealmsciences.online',
            path: hit.path,
            method: hit.method || 'GET',
            intent,
            asset,
            httpStatus: hit.status || 402
          },
          whereFrom: {
            country: hit.country || 'US',
            city: hit.city || 'Edge',
            facility: `${hit.org || 'Datacenter'} Ingress Node`,
            coordinates: [37.7749, -122.4194],
            bgpAsnPath: `${hit.asn || 'AS0'} -> Border Gateway -> Edge`
          },
          whereGoing: {
            destinationVault: `Target Resource (${hit.path})`,
            protocol: 'HTTP/1.1 TLS 1.3 L402 Intercept',
            targetDomain: hit.domain || 'digitalrealmsciences.online'
          },
          whatCollecting: {
            resource: `Automated Request Resource: ${hit.path}`,
            estimatedBytes: 1024,
            sensitivity: 'MEDIUM',
            targetAssetClass: 'Perimeter Telemetry Vector'
          }
        },
        statutoryTariffPerHitUsd: 0,
        enforcementNotes: 'Auto-enrolled scraper from incoming network intercept.'
      };
      if (!isSyntheticOrInternal) {
        this.profiles.set(classification.botId, profile);
      }
    }

    // Calculate mining yield using JA4 complexity & ASN risk scores
    const headersStr = JSON.stringify(hit.headers || {});
    const headerComplexity = Math.min(20, Math.floor(headersStr.length / 40));
    const ja4Complexity = this.calculateJa4Complexity(hit.fingerprintJa4 || '');
    const asnRisk = this.calculateAsnRiskScore(hit.asn || '', hit.org || '');
    const isProtectedAsset = asset === 'AUDIO_MASTER_STEMS' || asset === 'THESIS_GEOMETRY' || asset === 'SYSTEM_CREDENTIALS';

    // Native Sovereign Vector Units (SVU) Tokenization Formula:
    // Base Proof: 15.0 SVU + (JA4 Complexity * 0.45) + (ASN Risk * 0.65) + (headerComplexity * 2.0) + (isProtectedAsset ? 100.0 : 0)
    const minedSvu = Math.round((15.0 + (ja4Complexity * 0.45) + (asnRisk * 0.65) + (headerComplexity * 2.0) + (isProtectedAsset ? 100.0 : 0)) * 10) / 10;

    // Estimate payload harvested
    const estimatedBytes = isProtectedAsset ? 2450000 : 51200;

    // Update profile metrics (real external traffic only)
    if (!isSyntheticOrInternal) {
      profile.totalHits += 1;
      profile.totalPayloadBytesIngested += estimatedBytes;
      profile.totalSvuMined += minedSvu;
      profile.totalCompoundingDebtUsd = 0;
      profile.lastSeen = new Date().toISOString();
    }

    // Compute 128-D signed vector for this bot hit
    const vectorEmbedding = this.computeBotVector(
      profile.id,
      hit.ip,
      hit.asn || 'AS0',
      hit.fingerprintJa4 || 't13d1516h2_8da67007ff03_0123456789ab',
      hit.path,
      hit.method || 'GET',
      headersStr,
      128
    );

    // Cryptographic Vector Token Minting: TOKEN-VECTOR-[HASH]
    const structuralHash = crypto.createHash('sha256').update(JSON.stringify(vectorEmbedding)).digest('hex');
    const vectorTokenId = `TOKEN-VECTOR-${structuralHash.slice(0, 10).toUpperCase()}`;

    const tokenSignature = crypto.createHmac('sha256', BOT_VAULT_SECRET)
      .update(`${vectorTokenId}|${structuralHash}|${minedSvu}|${hit.id}`)
      .digest('hex');

    // Create Mined Currency Block
    const newBlockHeight = isSyntheticOrInternal ? this.blockHeight : this.blockHeight++;
    const minedBlock: MinedCurrencyBlock = {
      blockHeight: newBlockHeight,
      blockHash: crypto.createHash('sha256').update(`${newBlockHeight}-${profile.id}-${tokenSignature}`).digest('hex'),
      botId: profile.id,
      botName: profile.name,
      corporateEntity: profile.corporateOwner,
      svuMined: minedSvu,
      bytesHarvested: estimatedBytes,
      ja4PenaltyApplied: ja4Complexity >= 60,
      timestamp: new Date().toISOString(),
      txProof: `TX-PROOF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`
    };
    if (!isSyntheticOrInternal) {
      this.minedBlocks.unshift(minedBlock);
      if (this.minedBlocks.length > 200) this.minedBlocks.pop();
    }

    // Freeze captured asset in security_vector_vault.jsonl (real external traffic only)
    const vaultRecord: SovereignVectorVaultRecord = {
      vectorTokenId,
      timestamp: new Date().toISOString(),
      botId: profile.id,
      botName: profile.name,
      corporateOwner: profile.corporateOwner,
      targetDomain: hit.domain || 'digitalrealmsciences.online',
      targetPath: hit.path,
      threatCategory: hit.threatCategory || 'Automated Crawler',
      ja4FingerprintComplexity: ja4Complexity,
      asnRiskScore: asnRisk,
      minedSvu,
      attackerComputeBurnedUsd: hit.attackerComputeBurnedUsd || 0.008,
      frozenAssetClass: asset,
      status: 'FROZEN_IN_VAULT',
      structuralHash,
      tokenSignature,
      dimensions: 128,
      provenanceHeader: IMMUTABLE_PROVENANCE_HEADER
    };
    if (!isSyntheticOrInternal) {
      this.persistSovereignVectorVault(vaultRecord);
    }

    // Create Bot Vector Record
    const botVector: BotVectorRecord = {
      id: `botvec_${crypto.randomBytes(4).toString('hex')}`,
      tokenId: vectorTokenId,
      botId: profile.id,
      botName: profile.name,
      corporateEntity: profile.corporateOwner,
      asn: hit.asn || 'AS0',
      ip: hit.ip,
      geoOrigin: {
        country: hit.country || 'US',
        city: hit.city || 'Edge Ingress',
        lat: profile.recentTelemetry.whereFrom.coordinates[0],
        lng: profile.recentTelemetry.whereFrom.coordinates[1],
        datacenter: profile.recentTelemetry.whereFrom.facility
      },
      targetDomain: hit.domain || 'digitalrealmsciences.online',
      targetPath: hit.path,
      targetAssetType: asset,
      scrapingIntent: intent,
      ja4Fingerprint: hit.fingerprintJa4 || 't13d1516h2_8da67007ff03_0123456789ab',
      dimensions: 128,
      vectorEmbedding,
      structuralHash,
      tokenSignature,
      minedBlock: {
        blockHeight: newBlockHeight,
        blockHash: minedBlock.blockHash,
        svuMined: minedSvu,
        timestamp: minedBlock.timestamp
      },
      provenanceHeader: IMMUTABLE_PROVENANCE_HEADER,
      timestamp: new Date().toISOString()
    };

    this.botVectors.unshift(botVector);
    if (this.botVectors.length > 300) this.botVectors.pop();

    // Update profile's recent telemetry
    profile.recentTelemetry = {
      who: {
        ip: hit.ip,
        asn: `${hit.asn} ${hit.org}`,
        country: hit.country || 'US',
        city: hit.city || 'Edge',
        user_agent: hit.ua,
        ja4: hit.fingerprintJa4 || 't13d1516h2_8da67007ff03_0123456789ab',
        client_type: hit.clientType || 'Automated Datacenter Node'
      },
      what: {
        domain: hit.domain || 'digitalrealmsciences.online',
        path: hit.path,
        method: hit.method || 'GET',
        intent,
        asset,
        httpStatus: hit.status || 402
      },
      whereFrom: profile.recentTelemetry.whereFrom,
      whereGoing: {
        destinationVault: `${asset} Security Vault (${hit.path})`,
        protocol: 'HTTP/2 TLS 1.3 Vector Token Gate',
        targetDomain: hit.domain || 'digitalrealmsciences.online'
      },
      whatCollecting: {
        resource: `${asset} (${hit.path})`,
        estimatedBytes,
        sensitivity: isProtectedAsset ? 'CRITICAL' : 'HIGH',
        targetAssetClass: `Frozen Ingress Vector [${asset}]`
      }
    };

    // Construct Radar / Camera optical telemetry with Vector Token
    const radarCamera: RadarCameraTelemetry = {
      opticalMode: 'CAMERA_OPTIC',
      targetLock: true,
      zoomLevel: 4.0,
      who: {
        ip: hit.ip,
        asn: hit.asn || 'AS0',
        org: hit.org || 'Autonomous Node',
        country: hit.country || 'US',
        city: hit.city || 'Edge',
        userAgent: hit.ua,
        ja4: hit.fingerprintJa4 || 't13d1516h2_8da67007ff03_0123456789ab',
        clientType: hit.clientType || 'Automated Headless / Datacenter Node'
      },
      what: {
        domain: hit.domain || 'digitalrealmsciences.online',
        path: hit.path,
        method: hit.method || 'GET',
        httpStatus: hit.status || 402,
        l402Action: 'VECTOR_TOKEN_GATE',
        disposition: 'FROZEN_IN_SECURITY_VAULT'
      },
      whereFrom: {
        country: hit.country || 'US',
        city: hit.city || 'Edge',
        datacenter: profile.recentTelemetry.whereFrom.facility,
        coordinates: profile.recentTelemetry.whereFrom.coordinates,
        bgpPath: profile.recentTelemetry.whereFrom.bgpAsnPath
      },
      whereGoing: {
        targetRepository: profile.recentTelemetry.whereGoing.destinationVault,
        ingressPort: 443,
        sslTlsVersion: 'TLS 1.3 / OpenSSL 3.0',
        destinationGeo: 'Axiom Defense Node (ybl250.online)'
      },
      whatCollecting: {
        assetType: asset,
        classification: profile.recentTelemetry.whatCollecting.targetAssetClass,
        estimatedHarvestVolume: `${(estimatedBytes / 1024 / 1024).toFixed(2)} MB / hit`,
        threatGrade: isProtectedAsset ? 'SEVERE' : 'ELEVATED'
      },
      vectorToken: vectorTokenId,
      svuMined: minedSvu,
      miningBlockId: minedBlock.txProof,
      provenanceSeal: 'CISSP #92912 CRYPTOGRAPHIC VECTOR SEAL'
    };

    // Save state (real external traffic only)
    if (!isSyntheticOrInternal) {
      this.persistProfiles();
      this.persistLedger();
    }

    return { botVector, profile, minedBlock, radarCamera };
  }

  public getProfiles(): ScraperProfile[] {
    return Array.from(this.profiles.values());
  }

  public getProfileById(id: string): ScraperProfile | null {
    return this.profiles.get(id) || null;
  }

  public getVectors(): BotVectorRecord[] {
    return this.botVectors;
  }

  public getCurrencyLedger(): CurrencyMiningLedger {
    const profilesArr = Array.from(this.profiles.values());
    const totalCirculatingSvu = profilesArr.reduce((acc, p) => acc + p.totalSvuMined, 0);

    return {
      currencyName: 'Security Vector Units',
      currencySymbol: 'SVU',
      subUnitName: 'Nano-Vectors (nVec)',
      totalCirculatingSvu: Math.round(totalCirculatingSvu * 100) / 100,
      totalBotsMined: this.profiles.size,
      totalBlocksMinted: Math.max(this.minedBlocks.length, this.blockHeight - 1),
      totalStatutoryDebtUsd: 0,
      exchangeRateUsdPerSvu: 0.5,
      recentBlocks: this.minedBlocks.slice(0, 50),
      treasuryAllocations: {
        forensicDefenseReservePct: 40,
        creatorRoyaltyVaultPct: 35,
        cisspAuditPoolPct: 25
      }
    };
  }

  public getSecurityVectorVaultRecords(limit: number = 50): SecurityVectorVaultRecord[] {
    try {
      if (fs.existsSync(SECURITY_VECTOR_VAULT_FILE)) {
        const content = fs.readFileSync(SECURITY_VECTOR_VAULT_FILE, 'utf8');
        const lines = content.trim().split('\n').filter(Boolean);
        return lines.slice(-limit).reverse().map(l => {
          try { return JSON.parse(l); } catch { return null; }
        }).filter(Boolean);
      }
    } catch (e) {
      console.error('[BotMiningEngine] Error reading security_vector_vault.jsonl:', e);
    }
    return [];
  }

  // Backwards-compatible alias
  public getSovereignVectorVaultRecords(limit: number = 50): SecurityVectorVaultRecord[] {
    return this.getSecurityVectorVaultRecords(limit);
  }

  public getSecurityVectorVaultStats(): {
    totalTokensMinted: number;
    totalSvuVaultBalance: number;
    attackerCapitalFrozenUsd: number;
    totalVaultRecords: number;
  } {
    const recordsCount = this.vaultRecordCount;
    const totalCirculatingSvu = Array.from(this.profiles.values()).reduce((acc, p) => acc + p.totalSvuMined, 0);

    return {
      totalTokensMinted: recordsCount,
      totalSvuVaultBalance: Math.round(totalCirculatingSvu * 10) / 10,
      attackerCapitalFrozenUsd: Math.round(this.vaultComputeBurnedUsd * 1000) / 1000,
      totalVaultRecords: recordsCount
    };
  }

  // Backwards-compatible alias
  public getSovereignVectorVaultStats() {
    return this.getSecurityVectorVaultStats();
  }

  public getPlayerEconomy(): PlayerArcadeEconomy {
    return { ...this.playerEconomy };
  }

  public chompBot(
    hitId: string,
    botId?: string,
    opts?: { svuEarned?: number; scoreEarned?: number; waveNumber?: number; deferTokenMint?: boolean }
  ): {
    success: boolean;
    earnedSvu: number;
    scoreEarned: number;
    newBalance: number;
    playerScore: number;
    playerStMined: number;
    highestWave: number;
    totalBotsChomped: number;
    totalTokensMinted: number;
    message: string;
  } {
    const rawSvu = Number(opts?.svuEarned);
    const earnedSvu = Number.isFinite(rawSvu) && rawSvu > 0
      ? Math.round(rawSvu * 10) / 10
      : 45.0;
    const rawScore = Number(opts?.scoreEarned);
    const scoreEarned = Number.isFinite(rawScore) && rawScore > 0
      ? Math.round(rawScore)
      : Math.round(earnedSvu * 10);
    const stDelta = Math.max(1, Math.round(earnedSvu));

    this.playerEconomy.playerSvuBalance = Math.round((this.playerEconomy.playerSvuBalance + earnedSvu) * 10) / 10;
    this.playerEconomy.playerScore = Math.max(0, Number(this.playerEconomy.playerScore || 0)) + scoreEarned;
    this.playerEconomy.playerStMined = Math.max(0, Number(this.playerEconomy.playerStMined || 0)) + stDelta;
    if (Number.isFinite(Number(opts?.waveNumber)) && Number(opts?.waveNumber) > (this.playerEconomy.highestWave || 1)) {
      this.playerEconomy.highestWave = Math.round(Number(opts?.waveNumber));
    }
    this.playerEconomy.totalBotsChomped += 1;
    if (!opts?.deferTokenMint) {
      this.playerEconomy.totalTokensMinted += 1;
    }
    this.persistPlayerEconomy();

    return {
      success: true,
      earnedSvu,
      scoreEarned,
      newBalance: this.playerEconomy.playerSvuBalance,
      playerScore: this.playerEconomy.playerScore,
      playerStMined: this.playerEconomy.playerStMined,
      highestWave: this.playerEconomy.highestWave,
      totalBotsChomped: this.playerEconomy.totalBotsChomped,
      totalTokensMinted: this.playerEconomy.totalTokensMinted,
      message: `Perimeter Bot Chomped (${botId || hitId})! +${earnedSvu} SVU (+${scoreEarned} pts) minted to vector vault.`
    };
  }

  public purchasePowerup(powerupId: string): { success: boolean; newBalance: number; message: string } {
    const catalog: Record<string, { cost: number; name: string }> = {
      'QUANTUM_RADAR_ZOOM': { cost: 250, name: 'Radar Quantum Zoom Booster' },
      'COMPUTE_DRAIN_TURBO': { cost: 500, name: 'Attacker Compute Drain Turbo' },
      'JA4_TRAP_NET': { cost: 750, name: 'JA4 Vector Trap Net' },
      'EXTRA_DOMAIN_SLOT': { cost: 1500, name: 'Additional Catch-All Domain Slot' },
      'HIVE_PASS_10_DOMAINS': { cost: 5000, name: 'Axiom 10-Domain Hive Pass' }
    };

    const item = catalog[powerupId];
    if (!item) {
      return { success: false, newBalance: this.playerEconomy.playerSvuBalance, message: 'Invalid powerup ID' };
    }

    if (this.playerEconomy.playerSvuBalance < item.cost) {
      return {
        success: false,
        newBalance: this.playerEconomy.playerSvuBalance,
        message: `Insufficient SVU balance. Required: ${item.cost} SVU, Available: ${this.playerEconomy.playerSvuBalance} SVU. Chomp more perimeter bots to mine SVU!`
      };
    }

    this.playerEconomy.playerSvuBalance = Math.round((this.playerEconomy.playerSvuBalance - item.cost) * 10) / 10;
    if (!this.playerEconomy.unlockedPowerups.includes(powerupId)) {
      this.playerEconomy.unlockedPowerups.push(powerupId);
    }

    if (powerupId === 'QUANTUM_RADAR_ZOOM') this.playerEconomy.activeBoosters.quantumZoom = true;
    if (powerupId === 'COMPUTE_DRAIN_TURBO') this.playerEconomy.activeBoosters.computeTurbo = true;
    if (powerupId === 'JA4_TRAP_NET') this.playerEconomy.activeBoosters.ja4TrapNet = true;
    if (powerupId === 'EXTRA_DOMAIN_SLOT') this.playerEconomy.activeDomainSlots += 1;
    if (powerupId === 'HIVE_PASS_10_DOMAINS') this.playerEconomy.activeDomainSlots = 10;

    this.persistPlayerEconomy();
    return {
      success: true,
      newBalance: this.playerEconomy.playerSvuBalance,
      message: `Unlocked ${item.name} for ${item.cost} SVU!`
    };
  }
}

export const botMiningEngine = BotMiningEngine.getInstance();
