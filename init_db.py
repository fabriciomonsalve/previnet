from __future__ import annotations

import os
import sqlite3

from dotenv import load_dotenv

from security import verify_pin


SCHEMA = """
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1,
  rol_principal TEXT NOT NULL,
  pin_lookup TEXT NOT NULL UNIQUE,
  pin_hash TEXT NOT NULL,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER,
  evento TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(usuario_id) REFERENCES usuarios(id)
);

CREATE TABLE IF NOT EXISTS jornada_trabajador (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trabajador_id INTEGER NOT NULL,
  fecha TEXT NOT NULL,
  estado_jornada TEXT NOT NULL CHECK (estado_jornada IN ('ABIERTA','CERRADA')),
  paso_actual TEXT NOT NULL,
  inicio_jornada TEXT NOT NULL,
  termino_jornada TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(trabajador_id) REFERENCES usuarios(id),
  UNIQUE(trabajador_id, fecha)
);

CREATE TABLE IF NOT EXISTS jornada_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jornada_id INTEGER,
  trabajador_id INTEGER,
  evento TEXT NOT NULL,
  detalle TEXT,
  ip TEXT,
  user_agent TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(jornada_id) REFERENCES jornada_trabajador(id),
  FOREIGN KEY(trabajador_id) REFERENCES usuarios(id)
);
"""


def main() -> None:
    load_dotenv()

    db_path = os.environ.get("DATABASE_PATH", "./previnet.db")
    pepper = os.environ.get("PIN_LOOKUP_PEPPER", "dev-pepper")

    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)

    # Usuarios de ejemplo (PINs de demo). Cambiar en producción.
    seed = [
        ("Juan Trabajador", 1, "trabajador", "1234"),
        ("Camila Trabajadora", 1, "trabajador", "1111"),
        ("Joaquin Trabajadora", 1, "trabajador", "3333"),
        ("Daniella Trabajadora", 1, "trabajador", "2222"),
        ("Sofía Supervisor", 1, "supervisor", "2345"),
        ("Pablo Prevencionista", 1, "prevencionista", "3456"),
        ("Ana Admin", 1, "admin", "4567"),
        ("Ariel Auditor", 1, "auditor", "5678"),
        ("Usuario Inactivo", 0, "trabajador", "9999"),
    ]

    for nombre, activo, rol, pin in seed:
        pin_lookup = verify_pin.make_lookup(pepper, pin)
        pin_hash = verify_pin.hash_bcrypt(pin)
        conn.execute(
            """
            INSERT OR IGNORE INTO usuarios (nombre, activo, rol_principal, pin_lookup, pin_hash)
            VALUES (?, ?, ?, ?, ?)
            """,
            (nombre, activo, rol, pin_lookup, pin_hash),
        )

    conn.commit()
    conn.close()

    print(f"DB inicializada en: {db_path}")
    print("Usuarios demo: trabajador1=1234, trabajador2=1111, supervisor=2345, prevencionista=3456, admin=4567, auditor=5678, inactivo=9999")


if __name__ == "__main__":
    main()
