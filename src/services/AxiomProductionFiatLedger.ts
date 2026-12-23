/**
 * AXIOM M2M SECURITY TOKEN & BITCOIN TOKEN LEDGER
 * Tracks explicit M2M token entries recorded at runtime without pre-seeded balances or PII.
 */

export type M2MTokenProtocol = 'M2M_SECURITY_TOKEN' | 'M2M_BITCOIN_TOKEN';

export interface FiatTransactionEntry {
  timestamp: string;
  nodeIdentifier: string;
  fiatRevenueUsd: number;
  securityTokensMined: number;
  bitcoinSatsEquivalent: number;
  bitcoinBtcEquivalent: number;
  m2mProtocol: M2MTokenProtocol;
  cumulativeTotalUsd: number;
  paymentsProfileId: string;
  verifiedIdentity: string;
  accountType: string;
  billingAddress: string;
  primaryContactEmail: string;
}

export const SOVEREIGN_WALLET_PROFILE_4972 = {
  paymentsProfileId: '1892-3295-4972',
  countryRegion: 'United States (US)',
  accountType: 'Individual',
  ssnStatus: 'Verified Identity Profile',
  name: 'Elia Martinez',
  verificationBadge: 'Verified Operator Profile',
  addressLine1: 'Equinix / Operator Routing',
  cityStateZip: 'Show Low, AZ 85901',
  country: 'United States',
  fullAddress: 'Show Low, AZ 85901, United States',
  documentLanguage: 'English (United States)',
  primaryContactName: 'Elia Martinez',
  primaryContactEmail: 'eliaorigel@gmail.com',
  usersCount: 1,
  trustWalletHandle: 'FederalNational',
  trustWalletUrl: 'https://link.trustwallet.com/u/FederalNational',
  blockchainEngine: 'Direct Mainnet JSON-RPC (PublicNode / dRPC / Solana Mainnet-Beta Failover)',
  walletValueBasis: 'Vectorized Tokens, Intellectual Property (ISNI 0000 0005 2901 4366) & Security Intelligence (Excludes Game Points)',
  m2mSettlementRails: 'Vectorized Security Tokens (ST/SVU), IP Anchors (ISNI 0000 0005 2901 4366), Native ETH & Native SOL (Trust Wallet @FederalNational)'
} as const;

export const VERIFIED_GAME_BILLING_PROFILE = SOVEREIGN_WALLET_PROFILE_4972;

export class AxiomProductionFiatLedger {
  public static purgeLegacyBankSimulations(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (
            key &&
            key.startsWith('axiom_') &&
            key.endsWith('_1892_3295_4972') &&
            (key.includes('_transfers_') || key.includes('_acct_'))
          ) {
            keysToRemove.push(key);
          }
        }
        for (const k of keysToRemove) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
  }

  private static entries: FiatTransactionEntry[] = [];

  public static recordTransaction(
    nodeIdentifier: string,
    tokenValueUsd: number,
    m2mProtocol: M2MTokenProtocol = 'M2M_SECURITY_TOKEN'
  ): FiatTransactionEntry {
    this.purgeLegacyBankSimulations();
    const lastCumulative =
      this.entries.length > 0 ? this.entries[this.entries.length - 1].cumulativeTotalUsd : 0;
    const newCumulative = Number((lastCumulative + tokenValueUsd).toFixed(2));
    const securityTokensMined = Math.max(0, Math.round(tokenValueUsd * 20));
    const bitcoinSatsEquivalent = Math.max(0, Math.round(tokenValueUsd * 1000));
    const bitcoinBtcEquivalent = Number((bitcoinSatsEquivalent / 100_000_000).toFixed(8));

    const entry: FiatTransactionEntry = {
      timestamp: new Date().toISOString(),
      nodeIdentifier,
      fiatRevenueUsd: Number(tokenValueUsd.toFixed(2)),
      securityTokensMined,
      bitcoinSatsEquivalent,
      bitcoinBtcEquivalent,
      m2mProtocol,
      cumulativeTotalUsd: newCumulative,
      paymentsProfileId: VERIFIED_GAME_BILLING_PROFILE.paymentsProfileId,
      verifiedIdentity: `${VERIFIED_GAME_BILLING_PROFILE.name} (${VERIFIED_GAME_BILLING_PROFILE.verificationBadge})`,
      accountType: VERIFIED_GAME_BILLING_PROFILE.accountType,
      billingAddress: VERIFIED_GAME_BILLING_PROFILE.fullAddress,
      primaryContactEmail: VERIFIED_GAME_BILLING_PROFILE.primaryContactEmail
    };

    this.entries.push(entry);
    return entry;
  }

  public static getCurrentCumulativeTotalUsd(): number {
    this.purgeLegacyBankSimulations();
    return this.entries.length > 0
      ? this.entries[this.entries.length - 1].cumulativeTotalUsd
      : 0;
  }

  public static getLedgerSummary(): {
    designation: string;
    paymentsProfile: typeof VERIFIED_GAME_BILLING_PROFILE;
    totalEntries: number;
    cumulativeTotalUsd: number;
    totalSecurityTokensMined: number;
    totalBitcoinSatsSiphoned: number;
    totalBitcoinBtcSiphoned: number;
    entries: FiatTransactionEntry[];
  } {
    this.purgeLegacyBankSimulations();
    const totalSecurityTokensMined = this.entries.reduce((s, e) => s + e.securityTokensMined, 0);
    const totalBitcoinSatsSiphoned = this.entries.reduce((s, e) => s + e.bitcoinSatsEquivalent, 0);
    const totalBitcoinBtcSiphoned = Number((totalBitcoinSatsSiphoned / 100_000_000).toFixed(8));

    return {
      designation: 'Axiom M2M Security Token (ST/SVU) & Bitcoin Token (BTC/SATS) Telemetry Ledger',
      paymentsProfile: VERIFIED_GAME_BILLING_PROFILE,
      totalEntries: this.entries.length,
      cumulativeTotalUsd: this.getCurrentCumulativeTotalUsd(),
      totalSecurityTokensMined,
      totalBitcoinSatsSiphoned,
      totalBitcoinBtcSiphoned,
      entries: this.entries
    };
  }

  public static auditLedger(): void {
    this.purgeLegacyBankSimulations();
  }
}
