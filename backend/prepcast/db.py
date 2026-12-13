from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS items (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE,
    category        TEXT NOT NULL,
    portion_kg      REAL NOT NULL,
    cost_per_serving REAL NOT NULL,
    pan_size        INTEGER NOT NULL,
    hold            TEXT NOT NULL CHECK (hold IN ('hot', 'cold', 'ambient')),
    -- A new dish with little history is forecast like a similar existing dish,
    -- scaled by how popular the kitchen expects it to be.
    similar_to      INTEGER REFERENCES items(id),
    popularity      REAL NOT NULL DEFAULT 1.0
);

-- Context a kitchen knows ahead of time: headcount on the meal plan, the academic
-- calendar and the weather forecast.
CREATE TABLE IF NOT EXISTS days (
    date        TEXT PRIMARY KEY,
    census      INTEGER NOT NULL,
    in_session  INTEGER NOT NULL,
    term_week   INTEGER NOT NULL,
    exam_week   INTEGER NOT NULL,
    game_day    INTEGER NOT NULL,
    break_eve   INTEGER NOT NULL,
    temp_c      REAL NOT NULL,
    rain        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS menu (
    date    TEXT NOT NULL REFERENCES days(date),
    item_id INTEGER NOT NULL REFERENCES items(id),
    PRIMARY KEY (date, item_id)
);

-- What actually happened at each service. `stockout` means the dish ran out, so
-- `served` is only a lower bound on demand that day.
CREATE TABLE IF NOT EXISTS service (
    date         TEXT NOT NULL,
    item_id      INTEGER NOT NULL REFERENCES items(id),
    prepared     INTEGER NOT NULL,
    served       INTEGER NOT NULL,
    leftover     INTEGER NOT NULL,
    stockout     INTEGER NOT NULL,
    donatable    INTEGER NOT NULL DEFAULT 0,
    -- True demand. Only the simulator knows it; real logs leave it NULL.
    demand       INTEGER,
    source       TEXT NOT NULL DEFAULT 'history',
    PRIMARY KEY (date, item_id)
);

CREATE TABLE IF NOT EXISTS recipients (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    kind        TEXT NOT NULL,
    x_km        REAL NOT NULL,
    y_km        REAL NOT NULL,
    accepts     TEXT NOT NULL,
    capacity_kg REAL NOT NULL,
    open_hour   REAL NOT NULL,
    close_hour  REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rescues (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    date        TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    donated_kg  REAL NOT NULL,
    composted_kg REAL NOT NULL,
    landfill_kg REAL NOT NULL,
    plan_json   TEXT NOT NULL
);
"""


def connect(path: Path | None = None) -> sqlite3.Connection:
    path = Path(path or config.DB_PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)
    _migrate(conn)
    return conn


def _migrate(conn: sqlite3.Connection) -> None:
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(items)")}
    if "similar_to" not in cols:
        conn.execute("ALTER TABLE items ADD COLUMN similar_to INTEGER REFERENCES items(id)")
    if "popularity" not in cols:
        conn.execute("ALTER TABLE items ADD COLUMN popularity REAL NOT NULL DEFAULT 1.0")
    conn.commit()


@contextmanager
def transaction(conn: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def is_empty(conn: sqlite3.Connection) -> bool:
    return conn.execute("SELECT COUNT(*) FROM items").fetchone()[0] == 0


def clear(conn: sqlite3.Connection) -> None:
    with transaction(conn):
        for table in ("rescues", "service", "menu", "days", "recipients", "items"):
            conn.execute(f"DELETE FROM {table}")
