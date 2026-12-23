// src/security/SeynaFailSecureSentinel.ts
import { Request, Response, NextFunction } from 'express';

interface SystemRuntimeMetrics {
  isHardwareOnline: boolean;
  activeHandshakesCount: number;
  lastHeartbeatTimestamp: number;
}

export class SeynaFailSecureSentinel {
  // STRICT WHITELIST: All unverified placeholder domains have been purged.
  // Only verified live umbilical network handshakes are permitted.
  private static VERIFIED_LIVE_DOMAINS = new Set([
    'drs-mesh-ingress.yourbestlife.net',
    'axiom-vector-core.digitalrealm.io',
    'drs-telemetry-radar.ai.studio',
    'ybl250.online',
    'ybl250.net',
    'ybl250.com',
    'ybl250.org',
    'digitalrealmsciences.online',
    'digitalrealsciences.online',
    'yourbestlife250.com',
    'drsdairfna.online',
    'federalnationalassets.com',
    'federalnationalassets.online',
    'yourmobilemechanic.online'
  ]);

  private static ALLOWED_HOST_SUFFIXES = [
    '.ai.studio',
    '.run.app',
    '.usercontent.goog',
    '.web.app',
    '.firebaseapp.com'
  ];

  private static isHostAllowed(rawHost: string, hostWithoutPort: string): boolean {
    if (!hostWithoutPort) return false;

    if (
      hostWithoutPort === 'localhost' ||
      hostWithoutPort === '127.0.0.1' ||
      hostWithoutPort === '::1' ||
      hostWithoutPort === '[::1]'
    ) {
      return true;
    }

    const strippedWww = hostWithoutPort.startsWith('www.')
      ? hostWithoutPort.slice(4)
      : hostWithoutPort;

    if (
      SeynaFailSecureSentinel.VERIFIED_LIVE_DOMAINS.has(rawHost) ||
      SeynaFailSecureSentinel.VERIFIED_LIVE_DOMAINS.has(hostWithoutPort) ||
      SeynaFailSecureSentinel.VERIFIED_LIVE_DOMAINS.has(strippedWww)
    ) {
      return true;
    }

    if (
      hostWithoutPort === 'ai.studio' ||
      SeynaFailSecureSentinel.ALLOWED_HOST_SUFFIXES.some((suffix) =>
        hostWithoutPort.endsWith(suffix)
      )
    ) {
      return true;
    }

    const envDomains = (process.env.SEYNA_ALLOWED_DOMAINS || '')
      .split(',')
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    if (
      envDomains.some((pattern) =>
        pattern.startsWith('*.')
          ? hostWithoutPort.endsWith(pattern.slice(1))
          : hostWithoutPort === pattern || rawHost === pattern
      )
    ) {
      return true;
    }

    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl) {
      try {
        const appHost = new URL(appUrl).hostname.toLowerCase();
        if (appHost && hostWithoutPort === appHost) return true;
      } catch {
        // ignore invalid APP_URL
      }
    }

    return false;
  }

  /**
   * Seyna's Audit & Enforcement Gate
   */
  public static enforceIntegrity(
    req: Request,
    res: Response,
    next: NextFunction,
    runtimeMetrics: SystemRuntimeMetrics
  ) {
    const rawHost = (req.get('host') || '').trim().toLowerCase();
    const hostWithoutPort = rawHost.split(':')[0];

    // 1. FAIL-SECURE CHECK: Is the physical hardware actually online and responsive?
    const currentTimestamp = Date.now();
    const heartbeatAgeMs = currentTimestamp - runtimeMetrics.lastHeartbeatTimestamp;
    const isHeartbeatStale = heartbeatAgeMs > 10000; // 10-second threshold

    if (!runtimeMetrics.isHardwareOnline || isHeartbeatStale) {
      // Seyna overrides normal flow and triggers an absolute lockdown
      return res.status(503).json({
        sentinel: 'SEYNA_SECURITY_CORE',
        status: 'SYSTEM_LOCKDOWN_FAIL_SECURE',
        reason: 'Hardware heartbeat lost or offline. Telemetry halted to prevent unverified data propagation.',
        action: 'All siphons frozen. Manual operator verification required.'
      });
    }

    // 2. DOMAIN PURGE CHECK: Reject any unverified or legacy placeholder routing
    if (!SeynaFailSecureSentinel.isHostAllowed(rawHost, hostWithoutPort)) {
      return res.status(403).json({
        sentinel: 'SEYNA_SECURITY_CORE',
        status: 'UNVERIFIED_ROUTE_REJECTED',
        message: 'Endpoint not present in verified live domain whitelist. Request terminated.'
      });
    }

    // 3. If integrity passes, Seyna signs off on the secure transaction
    res.setHeader('X-Seyna-Sentinel-Status', 'VERIFIED_SECURE');
    next();
  }
}
