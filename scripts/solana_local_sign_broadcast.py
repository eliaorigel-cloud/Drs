#!/usr/bin/env python3
"""
DRS Local Self-Custody Solana (SOL) Sign & Broadcast Script
===========================================================
Run strictly on your own local hardware (VS Code, PyCharm, Termux, or terminal).
Your Base58 private key is decoded and signed 100% locally in memory and is NEVER
transmitted to any third-party server or web backend.

Dependencies:
    pip install requests base58

Usage:
    1. Replace "YOUR_LOCAL_PRIVATE_KEY_BASE58_HERE" below (or export SOLANA_PRIVATE_KEY_BASE58).
    2. Verify DESTINATION_ADDRESS and AMOUNT_SOL.
    3. Run: python solana_local_sign_broadcast.py
    4. Optional dry-run crypto verification: python solana_local_sign_broadcast.py --self-test
"""

import base64
import hashlib
import os
import struct
import sys
import time
from typing import List, Tuple

try:
    import base58
    import requests
except ImportError as exc:
    if "--self-test" not in sys.argv:
        print(f"Missing dependency ({exc}). Install with:\n  pip install requests base58")
        sys.exit(1)
    base58 = None  # type: ignore
    requests = None  # type: ignore


# ==============================================================================
# CONFIGURATION (EDIT LOCALLY - NEVER SHARE YOUR PRIVATE KEY)
# ==============================================================================
DESTINATION_ADDRESS = "5hJCwTRzcY7wChfpdHppK36sz39tvdq6S19UYNZpmKCP"
PRIVATE_KEY_BASE58 = os.environ.get("SOLANA_PRIVATE_KEY_BASE58", "YOUR_LOCAL_PRIVATE_KEY_BASE58_HERE")
AMOUNT_SOL = float(os.environ.get("SOLANA_AMOUNT_SOL", "0.001"))
SOLANA_RPC_URL = os.environ.get("SOLANA_RPC_URL", "https://api.mainnet-beta.solana.com")
# Optional: automatically register confirmed tx signature into your DRS /api/payments/m2m/verify ledger
DRS_VERIFY_URL = os.environ.get("DRS_VERIFY_URL", "")
LAMPORTS_PER_SOL = 1_000_000_000
SYSTEM_PROGRAM_BYTES = b"\x00" * 32


# ==============================================================================
# PURE-PYTHON RFC 8032 ED25519 (ZERO NATIVE COMPILER NEEDED - TERMUX SAFE)
# ==============================================================================
_P = 2**255 - 19
_Q = 2**252 + 27742317777372353535851937790883648493
_D = (-121665 * pow(121666, _P - 2, _P)) % _P
_I = pow(2, (_P - 1) // 4, _P)


def _ed_xrecover(y: int) -> int:
    xx = (y * y - 1) * pow(_D * y * y + 1, _P - 2, _P)
    x = pow(xx, (_P + 3) // 8, _P)
    if (x * x - xx) % _P != 0:
        x = (x * _I) % _P
    if x % 2 != 0:
        x = _P - x
    return x


_BY = (4 * pow(5, _P - 2, _P)) % _P
_BX = _ed_xrecover(_BY)
_B = (_BX % _P, _BY % _P, 1, (_BX * _BY) % _P)


def _ed_add(p1: Tuple[int, int, int, int], p2: Tuple[int, int, int, int]) -> Tuple[int, int, int, int]:
    x1, y1, z1, t1 = p1
    x2, y2, z2, t2 = p2
    a = ((y1 - x1) * (y2 - x2)) % _P
    b = ((y1 + x1) * (y2 + x2)) % _P
    c = (2 * _D * t1 * t2) % _P
    d = (2 * z1 * z2) % _P
    e = b - a
    f = d - c
    g = d + c
    h = b + a
    return ((e * f) % _P, (g * h) % _P, (f * g) % _P, (e * h) % _P)


def _ed_scalarmult(pt: Tuple[int, int, int, int], e: int) -> Tuple[int, int, int, int]:
    res = (0, 1, 1, 0)
    cur = pt
    while e > 0:
        if e & 1:
            res = _ed_add(res, cur)
        cur = _ed_add(cur, cur)
        e >>= 1
    return res


def _ed_encodepoint(pt: Tuple[int, int, int, int]) -> bytes:
    x, y, z, _ = pt
    zi = pow(z, _P - 2, _P)
    xp = (x * zi) % _P
    yp = (y * zi) % _P
    bits = yp | ((xp & 1) << 255)
    return bits.to_bytes(32, "little")


def _ed_secret_expand(seed: bytes) -> Tuple[int, bytes]:
    if len(seed) != 32:
        raise ValueError("Ed25519 seed must be exactly 32 bytes")
    h = hashlib.sha512(seed).digest()
    a = int.from_bytes(h[:32], "little")
    a &= (1 << 254) - 8
    a |= 1 << 254
    return a, h[32:]


def ed25519_publickey(seed: bytes) -> bytes:
    a, _ = _ed_secret_expand(seed)
    return _ed_encodepoint(_ed_scalarmult(_B, a))


def ed25519_sign(message: bytes, seed: bytes) -> bytes:
    a, prefix = _ed_secret_expand(seed)
    pk = _ed_encodepoint(_ed_scalarmult(_B, a))
    r = int.from_bytes(hashlib.sha512(prefix + message).digest(), "little") % _Q
    big_r = _ed_encodepoint(_ed_scalarmult(_B, r))
    k = int.from_bytes(hashlib.sha512(big_r + pk + message).digest(), "little") % _Q
    s = (r + k * a) % _Q
    return big_r + s.to_bytes(32, "little")


# ==============================================================================
# SOLANA WIRE SERIALIZATION & RPC CLIENT
# ==============================================================================
def encode_compact_u16(val: int) -> bytes:
    if val < 0 or val > 0xFFFF:
        raise ValueError("compact-u16 out of range")
    out = bytearray()
    rem = val
    while True:
        elem = rem & 0x7F
        rem >>= 7
        if rem == 0:
            out.append(elem)
            break
        out.append(elem | 0x80)
    return bytes(out)


def decode_solana_keypair(secret_b58: str) -> Tuple[bytes, bytes]:
    raw = base58.b58decode(secret_b58.strip())
    if len(raw) == 64:
        seed, embedded_pub = raw[:32], raw[32:]
        derived_pub = ed25519_publickey(seed)
        if derived_pub != embedded_pub:
            raise ValueError("Invalid 64-byte Solana keypair: embedded public key mismatch")
        return seed, derived_pub
    if len(raw) == 32:
        seed = raw
        return seed, ed25519_publickey(seed)
    raise ValueError(f"Expected 32-byte or 64-byte Base58 private key, got {len(raw)} bytes")


def build_transfer_message(
    sender_pub: bytes,
    dest_pub: bytes,
    recent_blockhash_b58: str,
    lamports: int,
) -> bytes:
    if len(sender_pub) != 32 or len(dest_pub) != 32:
        raise ValueError("Solana public keys must be 32 bytes")
    if lamports <= 0:
        raise ValueError("Transfer lamports must be > 0")

    blockhash_bytes = base58.b58decode(recent_blockhash_b58) if base58 else b"\x11" * 32
    if len(blockhash_bytes) != 32:
        raise ValueError("Recent blockhash must decode to 32 bytes")

    if sender_pub == dest_pub:
        account_keys: List[bytes] = [sender_pub, SYSTEM_PROGRAM_BYTES]
        program_id_idx = 1
        instr_accounts = bytes([0, 0])
    else:
        account_keys = [sender_pub, dest_pub, SYSTEM_PROGRAM_BYTES]
        program_id_idx = 2
        instr_accounts = bytes([0, 1])

    # Legacy Message Header: 1 signer, 0 readonly signed, 1 readonly unsigned (System Program)
    header = bytes([1, 0, 1])
    keys_section = encode_compact_u16(len(account_keys)) + b"".join(account_keys)

    # SystemProgram::Transfer = instruction index 2 (u32 LE) + lamports (u64 LE)
    ix_data = struct.pack("<IQ", 2, lamports)
    ix_bytes = (
        bytes([program_id_idx])
        + encode_compact_u16(len(instr_accounts))
        + instr_accounts
        + encode_compact_u16(len(ix_data))
        + ix_data
    )

    instructions_section = encode_compact_u16(1) + ix_bytes
    return header + keys_section + blockhash_bytes + instructions_section


def build_signed_transaction(message_bytes: bytes, seed: bytes) -> Tuple[bytes, str]:
    sig = ed25519_sign(message_bytes, seed)
    tx_bytes = encode_compact_u16(1) + sig + message_bytes
    sig_b58 = base58.b58encode(sig).decode("ascii") if base58 else sig.hex()
    return tx_bytes, sig_b58


def rpc_post(method: str, params: list) -> dict:
    resp = requests.post(
        SOLANA_RPC_URL,
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        headers={"Content-Type": "application/json"},
        timeout=15,
    )
    resp.raise_for_status()
    payload = resp.json()
    if "error" in payload and payload["error"]:
        raise RuntimeError(f"Solana RPC {method} error: {payload['error']}")
    return payload.get("result")


def run_self_test() -> None:
    # Official RFC 8032 Section 7.1 TEST 1 vector
    rfc_seed = bytes.fromhex(
        "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"
    )
    rfc_expected_pub = bytes.fromhex(
        "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
    )
    rfc_expected_sig = bytes.fromhex(
        "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155"
        "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
    )
    pub = ed25519_publickey(rfc_seed)
    assert pub == rfc_expected_pub, f"Public key mismatch: {pub.hex()}"
    sig = ed25519_sign(b"", rfc_seed)
    assert sig == rfc_expected_sig, f"Signature mismatch: {sig.hex()}"

    dest_dummy = b"\x22" * 32
    msg = build_transfer_message(pub, dest_dummy, "11111111111111111111111111111111", 1_000_000)
    assert msg[:3] == bytes([1, 0, 1]), "Unexpected legacy header"
    assert len(msg) == 3 + 1 + 96 + 32 + 1 + (1 + 1 + 2 + 1 + 12), f"Unexpected msg len: {len(msg)}"
    tx_bytes, _ = build_signed_transaction(msg, rfc_seed)
    assert tx_bytes[0] == 1 and len(tx_bytes) == 1 + 64 + len(msg)
    print("[SELF-TEST PASSED] RFC 8032 Ed25519 & Solana transfer serialization verified.")


def main() -> None:
    if "--self-test" in sys.argv:
        run_self_test()
        return

    if not PRIVATE_KEY_BASE58 or PRIVATE_KEY_BASE58 == "YOUR_LOCAL_PRIVATE_KEY_BASE58_HERE":
        print("Error: Replace YOUR_LOCAL_PRIVATE_KEY_BASE58_HERE (or set SOLANA_PRIVATE_KEY_BASE58) locally.")
        sys.exit(1)

    dest_bytes = base58.b58decode(DESTINATION_ADDRESS.strip())
    if len(dest_bytes) != 32:
        raise ValueError("Invalid DESTINATION_ADDRESS: must decode to 32 bytes")

    seed, sender_pub = decode_solana_keypair(PRIVATE_KEY_BASE58)
    sender_b58 = base58.b58encode(sender_pub).decode("ascii")
    lamports = int(round(AMOUNT_SOL * LAMPORTS_PER_SOL))

    print(f"Sender (local key): {sender_b58}")
    print(f"Destination:        {DESTINATION_ADDRESS}")
    print(f"Amount:             {AMOUNT_SOL:.9f} SOL ({lamports} lamports)")

    bal_res = rpc_post("getBalance", [sender_b58, {"commitment": "confirmed"}])
    bal_lamports = int(bal_res.get("value", 0))
    print(f"Sender Balance:     {bal_lamports / LAMPORTS_PER_SOL:.9f} SOL")
    if bal_lamports < lamports + 5000:
        raise RuntimeError("Insufficient SOL balance to cover transfer amount + 5000 lamport network fee.")

    bh_res = rpc_post("getLatestBlockhash", [{"commitment": "finalized"}])
    recent_blockhash = bh_res["value"]["blockhash"]

    msg_bytes = build_transfer_message(sender_pub, dest_bytes, recent_blockhash, lamports)
    tx_bytes, expected_sig = build_signed_transaction(msg_bytes, seed)
    tx_b64 = base64.b64encode(tx_bytes).decode("ascii")

    print("Broadcasting locally-signed transaction to Solana Mainnet...")
    tx_sig = rpc_post(
        "sendTransaction",
        [tx_b64, {"encoding": "base64", "preflightCommitment": "confirmed", "maxRetries": 3}],
    )
    print(f"Broadcast Signature: {tx_sig}")
    print(f"Explorer: https://explorer.solana.com/tx/{tx_sig}")

    finalized = False
    for _ in range(20):
        time.sleep(2)
        st = rpc_post("getSignatureStatuses", [[tx_sig], {"searchTransactionHistory": True}])
        info = (st.get("value") or [None])[0]
        if info:
            if info.get("err"):
                raise RuntimeError(f"Transaction failed on-chain: {info['err']}")
            status = info.get("confirmationStatus")
            print(f"Status: {status}")
            if status == "finalized":
                finalized = True
                break

    if DRS_VERIFY_URL and finalized:
        verify_resp = requests.post(
            DRS_VERIFY_URL,
            json={
                "chain": "solana",
                "txHash": tx_sig,
                "minNativeAmount": AMOUNT_SOL,
                "agentId": "LOCAL_HARDWARE_SIGNER",
            },
            timeout=15,
        )
        print("DRS M2M Verification Response:", verify_resp.status_code, verify_resp.text)


if __name__ == "__main__":
    main()
