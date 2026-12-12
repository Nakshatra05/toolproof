"""Verify a Toolproof hosted receipt or report array against the pinned release key."""

import argparse
import json
from pathlib import Path

import rfc8785
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

PUBLIC = "a1f1199d1b5731048739d3f09b1efbba60d28e9e45fde27fe3f0f13467d7ba57"


def verify(entry, public=PUBLIC):
    report = dict(entry["report"])
    signature = bytes.fromhex(report.pop("signature"))
    payload = {
        "input": {"context": [], "policy": "observe", **entry["input"]},
        "report": report,
    }
    Ed25519PublicKey.from_public_bytes(bytes.fromhex(public)).verify(
        signature, b"toolproof/run/v1\n" + rfc8785.dumps(payload)
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("file", type=Path)
    a = p.parse_args()
    try:
        entries = json.loads(a.file.read_bytes())
        if not isinstance(entries, list):
            entries = [entries]
        if not entries:
            raise ValueError("empty input")
        for entry in entries:
            verify(entry)
    except (OSError, ValueError, TypeError, KeyError, InvalidSignature):
        print(
            "Verification failed. One or more reports are unsigned, invalid or modified."
        )
        return 1
    print(f"{len(entries)} hosted reports verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
