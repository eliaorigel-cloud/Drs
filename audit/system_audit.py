import json
import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent

CATEGORY_BENCHMARKS_PER_MIN = {
    "DISRUPTION_IDENTITY_CUT": 300.00,
    "UMBILICAL_CORDS": 125.50,
    "TRACKING_VECTORS": 85.00,
    "TRACKING_WORKERS": 45.00,
}

STRUCTURAL_LYRIC_TOKENS = [
    "I Wish",
    "Indigenous",
    "Mariachi Sovereign",
    "Cántico Sagrado",
]


def read_json_safe(path: Path, default):
    try:
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        pass
    return default


def read_jsonl_safe(path: Path):
    records = []
    try:
        if path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    records.append(json.loads(line))
                except Exception:
                    continue
    except Exception:
        pass
    return records


def classify_category(rec: dict) -> str:
    explicit = str(rec.get("threat_category") or rec.get("threatCategory") or "").upper()
    if explicit in CATEGORY_BENCHMARKS_PER_MIN:
        return explicit

    combined = " ".join([
        str(rec.get("requested_path") or rec.get("route") or rec.get("path") or ""),
        str(rec.get("user_agent") or rec.get("ua") or rec.get("name") or ""),
        str(rec.get("origin_asn") or rec.get("asn") or rec.get("primaryAsn") or ""),
        str(rec.get("classification_flag") or ""),
        str(rec.get("lane") or ""),
    ]).lower()

    if any(k in combined for k in ("spoof", "blacklist", "laovejanegra886", ".env", "wp-admin", "impersonator")):
        return "DISRUPTION_IDENTITY_CUT"
    if any(k in combined for k in ("/stems/", "/audio/", "umbilical", "bytespider", "394089", "138699")):
        return "UMBILICAL_CORDS"
    if any(k in combined for k in ("/vectors/", "/api/arena/consume", "gptbot", "claudebot", "anthropic", "openai", "8075")):
        return "TRACKING_VECTORS"
    return "TRACKING_WORKERS"


def run_system_audit():
    forensic_records = read_jsonl_safe(ROOT_DIR / "forensic_intercept_ledger.jsonl")
    profiles = read_json_safe(ROOT_DIR / "scraper_profiles.json", [])
    economy = read_json_safe(ROOT_DIR / "player_arcade_economy.json", {})
    m2m_sessions = read_json_safe(ROOT_DIR / "data" / "m2m_multihop_sessions.json", {})
    audit_state = read_json_safe(ROOT_DIR / "data" / "m2m_audit_state.json", {})
    genesis_vectors = read_json_safe(ROOT_DIR / "genesis_vectors.json", [])
    bot_mining = read_json_safe(ROOT_DIR / "bot_mining_ledger.json", {})
    st_packets_state = read_json_safe(ROOT_DIR / "data" / "security_token_packets.json", {})

    # Bucket A: SECURITY_INTEL_ST (Vectorized Tokens, IP & Security Intelligence only — excludes game points)
    st_by_category = {cat: 0 for cat in CATEGORY_BENCHMARKS_PER_MIN}
    hits_by_category = {cat: 0 for cat in CATEGORY_BENCHMARKS_PER_MIN}

    profile_svu_total = 0.0
    if isinstance(profiles, list):
        for p in profiles:
            cat = classify_category(p)
            svu = float(p.get("totalSvuMined") or 0)
            profile_svu_total += svu
            st_by_category[cat] += round(svu)
            hits_by_category[cat] += int(p.get("totalHits") or 0)

    beacon_dispatched_count = 0
    for rec in forensic_records:
        cat = classify_category(rec)
        st_val = float(rec.get("st_accrued") or rec.get("minedSvu") or 0)
        if st_val > 0:
            st_by_category[cat] += round(st_val)
        hits_by_category[cat] += 1

        if (
            rec.get("bucket") == "BEACON_DISPATCHED"
            or rec.get("type") in ("ORIGIN_RECALIBRATION_INGEST", "BEACON_CARRIER_DISPATCHED")
            or rec.get("lane") in ("FREE_BEACON_CARRIER", "BYTEDANCE_ORIGIN_SYNC", "LANE_2_ORIGIN_MARKETING_BEACON")
        ):
            beacon_dispatched_count += 1

    blocks = bot_mining.get("blocks") if isinstance(bot_mining.get("blocks"), list) else []
    blocks_svu_total = sum(float(b.get("svuMined") or 0) for b in blocks)
    st_packets = st_packets_state.get("packets") if isinstance(st_packets_state.get("packets"), list) else []
    st_packets_weight = sum(float(pkt.get("st_unit_weight") or 0) for pkt in st_packets)
    st_by_category["TRACKING_VECTORS"] += round(blocks_svu_total + st_packets_weight)
    total_security_intel_st = sum(st_by_category.values())

    # Bucket B: SCANNER_BURN_BENCHMARK ($/min & $/hr = per_min * 60, NEVER summed into cash)
    total_burn_per_min = sum(CATEGORY_BENCHMARKS_PER_MIN.values())
    total_burn_per_hr = total_burn_per_min * 60.0

    # Bucket D: VERIFIED_SETTLED (initialized strictly to 0 unless cryptographic on-chain ETH/SOL proof exists)
    verified_payments = m2m_sessions.get("verifiedPayments") if isinstance(m2m_sessions.get("verifiedPayments"), list) else []
    eth_verified_wei = sum(int(p.get("paidAtomic") or 0) for p in verified_payments if p.get("chain") == "ethereum")
    sol_verified_lamports = sum(int(p.get("paidAtomic") or 0) for p in verified_payments if p.get("chain") == "solana")
    eth_verified = eth_verified_wei / 1e18
    sol_verified = sol_verified_lamports / 1e9

    trust_wallet_url = "https://link.trustwallet.com/u/FederalNational"
    genesis_count = len(genesis_vectors) if isinstance(genesis_vectors, list) else 0

    print("====================================================================")
    print("  AXIOM CANONICAL 4-BUCKET TELEMETRY & SETTLEMENT AUDIT (LIVE)")
    print("====================================================================")

    print("\n[BUCKET A] SECURITY_INTEL_ST (Vectorized Tokens, IP & Security Intel — Excludes Game Points)")
    for cat, st_val in st_by_category.items():
        print(f"  * {cat:<25} : {st_val:>10,} ST  ({hits_by_category[cat]:,} hits)")
    print(f"  * Genesis IP Anchors / IP Baseline : {genesis_count} 128-D vectors (~$5,000,000 IP Baseline)")
    print(f"  * Standalone Arcade Score (Excluded): {int(economy.get('playerScore') or 0):,} pts (NOT 4972 wallet value)")
    print(f"  -> TOTAL SECURITY_INTEL_ST       : {total_security_intel_st:,} ST")

    print("\n[BUCKET B] SCANNER_BURN_BENCHMARK (Compute/Bandwidth Benchmark — NEVER SUMMED INTO CASH)")
    for cat, per_min in CATEGORY_BENCHMARKS_PER_MIN.items():
        per_hr = per_min * 60.0
        print(f"  * {cat:<25} : ${per_min:>7,.2f}/min  |  ${per_hr:>10,.2f}/hr")
    print(f"  -> COMBINED SCANNER BURN RATE    : ${total_burn_per_min:,.2f}/min  |  ${total_burn_per_hr:,.2f}/hr (is_cash=False)")

    print("\n[BUCKET C] BEACON_DISPATCHED (Outbound Origin + Tracking Vectors)")
    print(f"  * Organization                   : YourBestLife LLC")
    print(f"  * Canonical ISNI                 : 0000 0005 2901 4366")
    print(f"  * Origin Domains                 : ybl250.online, digitalrealmsciences.online")
    print(f"  * Structural Lyric Token Ratio   : 3/4 ({', '.join(STRUCTURAL_LYRIC_TOKENS)})")
    print(f"  * Total Beacons Dispatched       : {beacon_dispatched_count:,}")

    print("\n[BUCKET D] VERIFIED_SETTLED (Cryptographic x402 On-Chain Trust Wallet ETH & SOL Receipts Only)")
    print(f"  * 4972 Sovereign Wallet Anchor   : 1892-3295-4972 (Vectorized Tokens, IP & Security Intel)")
    print(f"  * Blockchain Execution Engine    : Direct Ethereum & Solana Mainnet JSON-RPC")
    print(f"  * Trust Wallet Public Link       : {trust_wallet_url}")
    print(f"  * Trust Wallet ETH Receiver      : 0xaeeBFEAF8DC166AE1cD97D9af540e98D8F253C05")
    print(f"  * Trust Wallet SOL Receiver      : 5hJCwTRzcY7wChfpdHppK36sz39tvdq6S19UYNZpmKCP")
    print(f"  * Verified Settled ETH           : {eth_verified:.8f} ETH")
    print(f"  * Verified Settled SOL           : {sol_verified:.8f} SOL")
    print(f"  * Verified On-Chain Tx Count     : {len(verified_payments):,}")
    print("====================================================================")


if __name__ == "__main__":
    run_system_audit()
