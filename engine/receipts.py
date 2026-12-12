"""Sign only observations returned by the controlled runtime."""

import os

import rfc8785
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def sign(case, report):
    seed = os.getenv("TP_SIGNING_SEED")
    if not seed:
        return report
    try:
        key = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(seed))
        body = rfc8785.dumps({"input": case.model_dump(), "report": report})
        signature = key.sign(b"toolproof/run/v1\n" + body)
        return {**report, "signature": signature.hex()}
    except (ValueError, OverflowError):
        # A JSON number outside the interoperable range cannot be signed.
        return report
