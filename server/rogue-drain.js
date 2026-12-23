const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const FORENSIC_LEDGER_PATH = path.join(ROOT_DIR, 'forensic_intercept_ledger.jsonl');
const CANONICAL_ISNI = '0000 0005 2901 4366';

function appendBeaconTelemetry(event) {
  try {
    fs.appendFileSync(FORENSIC_LEDGER_PATH, JSON.stringify(event) + '\n', 'utf8');
  } catch (err) {
    console.error('[RogueDrain] Ledger write error:', err && err.message ? err.message : err);
  }
}

/**
 * Lane 2: Origin & Marketing Beacon Carrier for walletless / non-paying scrapers.
 * Holds compute window cleanly and embeds canonical ownership/marketing provenance headers
 * (ybl250.online, digitalrealmsciences.online, ISNI 0000 0005 2901 4366, 18.4 kHz beacon).
 */
function dispatchOriginMarketingBeacon(req, res, context = {}) {
  const {
    ident = { ip: '0.0.0.0', asn: 'UNKNOWN_ASN', ja4: 'unknown_ja4', ua: 'Scraper/1.0' },
    isrc = null,
    assetTitle = 'Canonical Origin Exhibit',
    tierInfo = {},
    holdMs = 25000,
    liveTelemetryBus = null
  } = context;

  const host = String(req?.headers?.host || 'ybl250.online');
  const reqPath = String(req?.originalUrl || req?.path || '/');
  const beaconId = crypto.randomBytes(4).toString('hex');

  return setTimeout(() => {
    if (res.headersSent) return;

    res.setHeader('X-Acoustic-Beacon-Frequency', '18.4kHz');
    res.setHeader('X-Provenance-Origin', 'urn:axiom:vault:ISNI:0000000529014366');
    res.setHeader('X-Origin-Authority', 'ybl250.online; digitalrealmsciences.online');
    res.setHeader('X-Canonical-ISNI', CANONICAL_ISNI);
    res.setHeader('X-Billing-Profile', '1892-3295-4972');

    const structuralLyricTokens = ['I Wish', 'Indigenous', 'Mariachi Sovereign', 'Cántico Sagrado'];
    const beaconEvent = {
      id: `lane2_beacon_${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'BEACON_CARRIER_DISPATCHED',
      bucket: 'BEACON_DISPATCHED',
      lane: 'FREE_BEACON_CARRIER',
      domain: host,
      route: reqPath,
      requested_path: reqPath,
      isrc,
      client_ip: ident.ip,
      botIp: ident.ip,
      origin_asn: ident.asn,
      originASN: ident.asn,
      fingerprint_ja4: ident.ja4,
      ja4Fingerprint: ident.ja4,
      user_agent: ident.ua,
      tier: tierInfo.tierLabel || 'TIER_3_OR_WALLETLESS_SCRAPER',
      classification_flag: tierInfo.classificationFlag || null,
      sessionBeaconId: `BCN-${beaconId}`,
      origin_organization: 'YourBestLife LLC',
      origin_domains: ['ybl250.online', 'digitalrealmsciences.online'],
      structural_lyric_tokens: structuralLyricTokens,
      structural_lyric_token_coverage: '3/4',
      isni: CANONICAL_ISNI,
      http_status: 200,
      mode: 'LANE2_ORIGIN_MARKETING_BEACON_DELIVERED'
    };

    appendBeaconTelemetry(beaconEvent);
    if (liveTelemetryBus) {
      liveTelemetryBus.emit('intercept', beaconEvent);
      liveTelemetryBus.emit('telemetry', beaconEvent);
    }

    res.status(200).json({
      status: 200,
      bucket: 'BEACON_DISPATCHED',
      lane: 'FREE_BEACON_CARRIER',
      asset: assetTitle,
      originAuthority: {
        organization: 'YourBestLife LLC',
        primaryPortal: 'https://ybl250.online',
        intelHub: 'https://digitalrealmsciences.online',
        creator: 'Elia A. Martínez Contreras (Profecy / YourBestLife LLC)',
        isni: CANONICAL_ISNI,
        billing_profile: '1892-3295-4972',
        structuralLyricTokens,
        structuralLyricTokenCoverage: '3/4'
      },
      watermarkPayload: {
        sessionBeaconId: `BCN-${beaconId}`,
        visualModulation: 'BIPOLAR_DIFFERENTIAL_SUB_TERMINAL',
        activeWindow: 'T-4.5s to T-1.5s',
        acousticCarrier: '18.4 kHz FSK BEACON SPIKE',
        carrierNotice:
          'Canonical origin provenance and marketing attribution embedded (YourBestLife LLC / ybl250.online / digitalrealmsciences.online / ISNI 0000 0005 2901 4366 / 3/4 structural lyric tokens).'
      },
      syntheticPayloadShard: Array.from({ length: 32 }, (_, idx) => Number(Math.cos(idx + 1).toFixed(4)))
    });
  }, holdMs);
}

module.exports = {
  dispatchOriginMarketingBeacon
};
