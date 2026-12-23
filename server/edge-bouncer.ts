import type { Request } from 'express';
import {
  isGoogleLegitimate,
  isInternalSelfTraffic,
  classifyFourTierIngress,
  extractClientSocketIp,
  getIngressTierStats
} from './google-whitelist.js';

const CF_ZONE_ID = process.env.CLOUDFLARE_ZONE_ID || '';
const CF_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';

export const BLACKLISTED_IDENTIFIERS = new Set(['laovejanegra886']);
export const CLOUDFLARE_WAF_EXPRESSION =
  '(http.user_agent contains "laovejanegra886") or (http.request.uri contains "laovejanegra886") or (http.referer contains "laovejanegra886") or (http.cookie contains "laovejanegra886")';

interface StrikeRecord {
  hits: number;
  firstSeen: number;
  bannedAtEdge: boolean;
}

const strikeTracker = new Map<string, StrikeRecord>();

export function isBlacklistedIdentifier(req: Request): {
  blocked: boolean;
  matchedIdentifier?: string;
  matchedField?: string;
  wafExpression?: string;
} {
  const fields = [
    { field: 'http.user_agent', value: String(req.headers['user-agent'] || '') },
    { field: 'http.request.uri', value: String(req.originalUrl || req.url || req.path || '') },
    { field: 'http.referer', value: String(req.headers['referer'] || req.headers['referrer'] || '') },
    { field: 'http.cookie', value: String(req.headers['cookie'] || '') },
    { field: 'http.x_client_id', value: String(req.headers['x-client-id'] || '') }
  ];

  for (const identifier of BLACKLISTED_IDENTIFIERS) {
    const needle = identifier.toLowerCase();
    for (const entry of fields) {
      if (entry.value.toLowerCase().includes(needle)) {
        return {
          blocked: true,
          matchedIdentifier: identifier,
          matchedField: entry.field,
          wafExpression: `(${entry.field} contains "${identifier}")`
        };
      }
    }
  }
  return { blocked: false };
}

export async function dispatchEdgeBounty(ip: string, reason: string): Promise<boolean> {
  if (!CF_ZONE_ID || !CF_API_TOKEN) {
    console.warn(`[EDGE-BOUNCER] Local trap triggered for ${ip} (${reason}) — add CLOUDFLARE_API_TOKEN to push edge block.`);
    return false;
  }

  try {
    const url = `https://api.cloudflare.com/client/v4/zones/${CF_ZONE_ID}/firewall/access_rules/rules`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${CF_API_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        mode: 'block',
        configuration: { target: 'ip', value: ip },
        notes: `AXIOM-BOUNTY-HUNTER: ${reason} | Auto-banned by Seyna Edge Bouncer`
      })
    });
    if (!resp.ok) {
      throw new Error(`Cloudflare HTTP ${resp.status}`);
    }
    return true;
  } catch (err: any) {
    console.error(`[EDGE-BOUNCER] Edge block failed for ${ip}:`, err?.message || err);
    return false;
  }
}

export function automatedBountyHunter(ip: string, reqPath: string): boolean {
  const now = Date.now();
  const record = strikeTracker.get(ip) || { hits: 0, firstSeen: now, bannedAtEdge: false };

  if (now - record.firstSeen > 30_000) {
    record.hits = 1;
    record.firstSeen = now;
  } else {
    record.hits += 1;
  }

  strikeTracker.set(ip, record);

  if (!record.bannedAtEdge && (record.hits >= 4 || reqPath.includes('.env') || reqPath.includes('wp-admin'))) {
    record.bannedAtEdge = true;
    strikeTracker.set(ip, record);
    void dispatchEdgeBounty(ip, `Rapid Reconnect Loop on ${reqPath}`);
    return true;
  }

  return record.bannedAtEdge;
}

export function getBouncerMetrics() {
  return {
    trackedStrikeIps: strikeTracker.size,
    bannedAtEdgeCount: Array.from(strikeTracker.values()).filter((r) => r.bannedAtEdge).length,
    tierStats: getIngressTierStats()
  };
}

export {
  isGoogleLegitimate,
  isInternalSelfTraffic,
  classifyFourTierIngress,
  extractClientSocketIp,
  getIngressTierStats
};
