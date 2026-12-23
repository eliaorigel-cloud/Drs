/**
 * AXIOM CYBER DEFENSE - ASYMMETRIC INGRESS VAULT (BLACK HOLE CORE)
 * Telemetry storage helpers for internal arcade currency yields and live ingress quarantine records.
 * Internal ST counters never mint or increment settled USD balances.
 */

export const VAULT_KEYS = {
  ST: 'axiom_blackhole_vault_st',
  USD: 'axiom_blackhole_vault_usd',
  TRAP_LOGS: 'axiom_ingress_quarantine_logs'
} as const;

export interface QuarantineRecord {
  timestamp: string;
  signature: string;
  action: string;
  status: string;
  target?: string;
  originAsn?: string;
}

export const AxiomBlackHoleVault = {
  ingestYield(stAmount: number): { st: number; usd: number; status: string } | null {
    try {
      const currentSt = parseInt(localStorage.getItem(VAULT_KEYS.ST) || '0', 10);
      const updatedSt = currentSt + stAmount;

      localStorage.setItem(VAULT_KEYS.ST, updatedSt.toString());
      // Purge any legacy client-side fabricated USD balance
      localStorage.removeItem(VAULT_KEYS.USD);

      return { st: updatedSt, usd: 0, status: 'INGRESS_SECURED' };
    } catch (err) {
      console.error('Ingress fault:', err);
      return null;
    }
  },

  getBalances(): { st: number; usd: number } {
    try {
      const currentSt = parseInt(localStorage.getItem(VAULT_KEYS.ST) || '0', 10);
      return { st: currentSt, usd: 0 };
    } catch {
      return { st: 0, usd: 0 };
    }
  },

  interceptUnauthorizedProbe(attackerSignature?: string, target?: string, originAsn?: string) {
    const timestamp = new Date().toISOString();
    const quarantineRecord: QuarantineRecord = {
      timestamp,
      signature: attackerSignature || 'UNKNOWN_ROGUE_PROBE',
      action: 'TRAPPED_IN_INGRESS_LOOP',
      status: 'CONTAINED_M2M_TELEMETRY',
      target: target || '/stems/master',
      originAsn: originAsn || 'Unknown ASN'
    };

    try {
      const raw = localStorage.getItem(VAULT_KEYS.TRAP_LOGS);
      const logs: QuarantineRecord[] = raw ? JSON.parse(raw) : [];
      logs.unshift(quarantineRecord);
      localStorage.setItem(VAULT_KEYS.TRAP_LOGS, JSON.stringify(logs.slice(0, 50)));
    } catch (err) {
      console.error('Quarantine logging error:', err);
    }

    return {
      error: 402,
      message: 'VECTOR_INGRESS_QUARANTINED',
      directive: 'HTTP 402 challenge issued. Internal telemetry counters incremented.',
      quarantineRecord
    };
  },

  getQuarantineLogs(): QuarantineRecord[] {
    try {
      const raw = localStorage.getItem(VAULT_KEYS.TRAP_LOGS);
      if (raw) return JSON.parse(raw);
    } catch {}
    return [];
  }
};
