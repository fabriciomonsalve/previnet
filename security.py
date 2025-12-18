from __future__ import annotations

import hashlib

import bcrypt


class verify_pin:
    @staticmethod
    def make_lookup(pepper: str, pin: str) -> str:
        # Lookup rápido sin exponer el PIN: SHA-256(pepper + ':' + pin)
        # El bcrypt sigue siendo la verificación real.
        h = hashlib.sha256()
        h.update(f"{pepper}:{pin}".encode("utf-8"))
        return h.hexdigest()

    @staticmethod
    def hash_bcrypt(pin: str) -> str:
        hashed = bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt(rounds=12))
        return hashed.decode("utf-8")

    @staticmethod
    def check_bcrypt(pin: str, hashed: str) -> bool:
        try:
            return bcrypt.checkpw(pin.encode("utf-8"), hashed.encode("utf-8"))
        except Exception:
            return False
