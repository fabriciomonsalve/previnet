from __future__ import annotations

import sqlite3
from typing import Optional

from flask import Flask, g, current_app


def _connect(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def get_db() -> sqlite3.Connection:
    db: Optional[sqlite3.Connection] = g.get("db")
    if db is None:
        db = _connect(current_app.config["DATABASE_PATH"])
        g.db = db
    return db


def close_db(e=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_app_db(app: Flask) -> None:
    app.teardown_appcontext(close_db)
