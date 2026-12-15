from __future__ import annotations

import csv
import io
import json
import logging
import sqlite3
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import date, timedelta

import pandas as pd

from . import config, db, synth
from .backtest import run_backtest
from .features import Tables, load_tables
from .forecast import DemandModel, plan_rows, recommend, train
from .routing import Lot, load_recipients, plan_rescue

log = logging.getLogger("prepcast")


class Engine:
    def __init__(self, conn: sqlite3.Connection, today: date | None = None):
        self.conn = conn
        self.today = today or (
            date.fromisoformat(config.TODAY_OVERRIDE) if config.TODAY_OVERRIDE else date.today()
        )
        self._lock = threading.RLock()
        self._pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="prepcast")
        self._model: DemandModel | None = None
        self._model_future: Future | None = None
        self._backtests: dict[tuple, Future] = {}
        if not db.is_empty(conn) and self._simulation_is_stale():
            log.info("Simulated history is out of date: regenerating it up to %s", self.today)
            db.clear(conn)
        if db.is_empty(conn):
            log.info("Empty database: generating the simulated dining hall")
            synth.seed_database(conn, self.today)

    def _simulation_is_stale(self) -> bool:
        real = self.conn.execute("SELECT COUNT(*) FROM service WHERE source != 'history'").fetchone()[0]
        last = self.conn.execute("SELECT MAX(date) FROM service").fetchone()[0]
        expected = (self.today - timedelta(days=1)).isoformat()
        return real == 0 and last != expected

    def tables(self) -> Tables:
        with self._lock:
            return load_tables(self.conn)

    def _train(self) -> DemandModel:
        model = train(self.tables())
        with self._lock:
            self._model = model
        log.info(
            "Model trained on %d rows (calibration MAPE %.3f)", model.n_train_rows, model.calibration_mape
        )
        return model

    def start_training(self) -> Future:
        with self._lock:
            if self._model_future is None or self._model_future.done():
                self._model_future = self._pool.submit(self._train)
            return self._model_future

    def model(self) -> DemandModel:
        with self._lock:
            if self._model is not None:
                return self._model
            fut = self._model_future or self.start_training()
        return fut.result()

    def model_status(self) -> str:
        with self._lock:
            if self._model_future is not None and not self._model_future.done():
                return "training"
            return "ready" if self._model is not None else "idle"

    def _fingerprint(self) -> str:
        n, last, total = self.conn.execute(
            "SELECT COUNT(*), MAX(date), COALESCE(SUM(prepared + served * 7), 0) FROM service WHERE date < ?",
            (self.today.isoformat(),),
        ).fetchone()
        return f"{n}-{last}-{total}"

    def _cached_backtest(self, weeks: int, shortage: float) -> dict:
        path = config.DATA_DIR / "cache" / f"backtest-{weeks}-{shortage:g}-{self._fingerprint()}.json"
        if path.exists():
            return json.loads(path.read_text())
        end = pd.Timestamp(self.today - timedelta(days=1))
        result = run_backtest(self.tables(), weeks, shortage, end=end)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(result))
        return result

    def backtest(self, weeks: int, shortage: float, block: bool = False) -> dict | None:
        key = (weeks, round(shortage, 2))
        with self._lock:
            fut = self._backtests.get(key)
            if fut is None or (fut.done() and fut.exception() is not None):
                fut = self._pool.submit(self._cached_backtest, weeks, round(shortage, 2))
                self._backtests[key] = fut
        if block:
            return fut.result()
        return fut.result() if fut.done() else None

    def invalidate(self) -> None:
        with self._lock:
            self._backtests.clear()
        self.start_training()

    def upcoming_days(self, limit: int = 14) -> list[dict]:
        rows = self.conn.execute(
            "SELECT d.*, COUNT(m.item_id) AS menu_size FROM days d JOIN menu m ON m.date = d.date "
            "WHERE d.date >= ? GROUP BY d.date ORDER BY d.date LIMIT ?",
            (self.today.isoformat(), limit),
        ).fetchall()
        logged = {
            r[0]
            for r in self.conn.execute(
                "SELECT DISTINCT date FROM service WHERE date >= ?", (self.today.isoformat(),)
            )
        }
        return [{**dict(r), "logged": r["date"] in logged} for r in rows]

    def plan(
        self,
        day: date,
        shortage: float = config.DEFAULT_SHORTAGE_COST_MULTIPLIER,
        service_level: float | None = None,
        temp_c: float | None = None,
        rain: bool | None = None,
    ) -> dict:
        tables = self.tables()
        ts = pd.Timestamp(day)
        ctx = tables.days[tables.days["date"] == ts]
        if ctx.empty:
            raise KeyError(f"No calendar entry for {day}")
        if temp_c is not None:
            tables.days.loc[tables.days["date"] == ts, "temp_c"] = temp_c
        if rain is not None:
            tables.days.loc[tables.days["date"] == ts, "rain"] = int(rain)
        rows = tables.menu[tables.menu["date"] == ts][["date", "item_id"]]
        if rows.empty:
            raise KeyError(f"No menu planned for {day}")

        model = self.model()
        frame = self._featurise(tables, rows, model, ts)
        recs = recommend(model, frame, tables.items, shortage, service_level)

        items = tables.items.set_index("id")
        hist = tables.service[tables.service["date"] < ts].sort_values("date")
        census = int(tables.days.loc[tables.days["date"] == ts, "census"].iloc[0])
        census_by_date = tables.days.set_index("date")["census"]
        out_items = []
        for r in recs:
            item = items.loc[r.item_id]
            same_kind = (hist["date"].dt.weekday >= 5) == (day.weekday() >= 5)
            past = hist[(hist["item_id"] == r.item_id) & same_kind]
            recent = list(zip(past["served"], past["date"].map(census_by_date)))
            usual = synth.staff_prep(recent, census, int(item.pan_size), r.expected)
            out_items.append(
                {
                    **r.__dict__,
                    "usual": usual,
                    "pan_size": int(item.pan_size),
                    "portion_kg": float(item.portion_kg),
                    "cost_per_serving": float(item.cost_per_serving),
                    "hold": item.hold,
                    "is_new": pd.notna(item.get("similar_to"))
                    and int((hist["item_id"] == r.item_id).sum()) < 3,
                }
            )
        c = tables.days[tables.days["date"] == ts].iloc[0]

        def kg(key: str) -> float:
            return round(sum(i[key] * i["portion_kg"] for i in out_items), 1)

        return {
            "date": day.isoformat(),
            "context": {
                "census": int(c.census),
                "in_session": bool(c.in_session),
                "term_week": int(c.term_week),
                "exam_week": bool(c.exam_week),
                "game_day": bool(c.game_day),
                "break_eve": bool(c.break_eve),
                "temp_c": float(c.temp_c),
                "rain": bool(c.rain),
                "weekday": day.strftime("%A"),
            },
            "shortage_multiplier": shortage,
            "editable": day >= self.today
            and self.conn.execute("SELECT 1 FROM service WHERE date = ?", (day.isoformat(),)).fetchone()
            is None,
            "items": out_items,
            "totals": {
                "recommended_kg": kg("recommended"),
                "usual_kg": kg("usual"),
                "expected_kg": kg("expected"),
                "recommended_servings": sum(i["recommended"] for i in out_items),
                "usual_servings": sum(i["usual"] for i in out_items),
            },
        }

    @staticmethod
    def _featurise(tables: Tables, rows: pd.DataFrame, model: DemandModel, ts: pd.Timestamp) -> pd.DataFrame:
        items = tables.items.set_index("id")
        served_count = tables.service[tables.service["date"] < ts].groupby("item_id").size()
        rows = rows.copy()
        rows["real_item_id"] = rows["item_id"]
        rows["popularity"] = 1.0
        cold = (
            rows["item_id"]
            .map(lambda i: served_count.get(i, 0) < 3 and pd.notna(items.loc[i].get("similar_to")))
            .astype(bool)
        )
        proxied = rows[cold].copy()
        proxied["item_id"] = proxied["real_item_id"].map(lambda i: int(items.loc[i]["similar_to"]))
        proxied["popularity"] = proxied["real_item_id"].map(lambda i: float(items.loc[i]["popularity"]))
        frames = [plan_rows(tables, rows[~cold], model, history_before=ts)] if (~cold).any() else []
        frames += [
            plan_rows(tables, proxied.iloc[[k]], model, history_before=ts) for k in range(len(proxied))
        ]
        return pd.concat(frames, ignore_index=True)

    def items(self) -> list[dict]:
        return [dict(r) for r in self.conn.execute("SELECT * FROM items ORDER BY category, name")]

    def add_item(self, data: dict) -> dict:
        name = data["name"].strip()
        if not name:
            raise ValueError("Dish name is required")
        if self.conn.execute("SELECT 1 FROM items WHERE name = ?", (name,)).fetchone():
            raise ValueError(f"A dish called {name!r} already exists")
        if self.conn.execute("SELECT 1 FROM items WHERE id = ?", (data["similar_to"],)).fetchone() is None:
            raise KeyError("The similar dish was not found")
        with self._lock, db.transaction(self.conn):
            cur = self.conn.execute(
                "INSERT INTO items (name, category, portion_kg, cost_per_serving, pan_size, hold, similar_to, popularity) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    name,
                    data["category"],
                    data["portion_kg"],
                    data["cost_per_serving"],
                    data["pan_size"],
                    data["hold"],
                    data["similar_to"],
                    data["popularity"],
                ),
            )
        return dict(self.conn.execute("SELECT * FROM items WHERE id = ?", (cur.lastrowid,)).fetchone())

    def _check_editable(self, day: date) -> None:
        if day < self.today:
            raise ValueError("Past menus can't be changed")
        if self.conn.execute("SELECT 1 FROM service WHERE date = ?", (day.isoformat(),)).fetchone():
            raise ValueError("Leftovers were already logged for this day")
        if self.conn.execute("SELECT 1 FROM days WHERE date = ?", (day.isoformat(),)).fetchone() is None:
            raise KeyError(f"No calendar entry for {day}")

    def add_to_menu(self, day: date, item_id: int) -> None:
        self._check_editable(day)
        if self.conn.execute("SELECT 1 FROM items WHERE id = ?", (item_id,)).fetchone() is None:
            raise KeyError(f"Unknown dish {item_id}")
        with self._lock, db.transaction(self.conn):
            self.conn.execute("INSERT OR IGNORE INTO menu VALUES (?, ?)", (day.isoformat(), item_id))

    def remove_from_menu(self, day: date, item_id: int) -> None:
        self._check_editable(day)
        n = self.conn.execute("SELECT COUNT(*) FROM menu WHERE date = ?", (day.isoformat(),)).fetchone()[0]
        if n <= 1:
            raise ValueError("A menu needs at least one dish")
        with self._lock, db.transaction(self.conn):
            self.conn.execute("DELETE FROM menu WHERE date = ? AND item_id = ?", (day.isoformat(), item_id))

    def location(self) -> dict:
        row = self.conn.execute("SELECT value FROM settings WHERE key = 'location'").fetchone()
        if row:
            return json.loads(row["value"])
        return {"lat": config.KITCHEN_LAT, "lon": config.KITCHEN_LON, "label": "Minneapolis, MN"}

    def set_location(self, lat: float, lon: float, label: str) -> dict:
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError("Latitude or longitude out of range")
        loc = {"lat": round(lat, 6), "lon": round(lon, 6), "label": label.strip()[:120] or "My kitchen"}
        with self._lock, db.transaction(self.conn):
            self.conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('location', ?)", (json.dumps(loc),)
            )
        return loc

    def closeout(self, day: date, entries: list[dict], ready_hour: float = 14.5) -> dict:
        items = {r["id"]: r for r in self.conn.execute("SELECT * FROM items")}
        with self._lock, db.transaction(self.conn):
            self.conn.execute("DELETE FROM service WHERE date = ? AND source = 'logged'", (day.isoformat(),))
            for e in entries:
                item = items.get(e["item_id"])
                if item is None:
                    raise KeyError(f"Unknown item {e['item_id']}")
                prepared, leftover = int(e["prepared"]), int(e["leftover"])
                if leftover > prepared or prepared < 0 or leftover < 0:
                    raise ValueError(f"{item['name']}: leftover must be between 0 and prepared")
                self.conn.execute(
                    "INSERT OR REPLACE INTO service (date, item_id, prepared, served, leftover, stockout, donatable, source) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, 'logged')",
                    (
                        day.isoformat(),
                        item["id"],
                        prepared,
                        prepared - leftover,
                        leftover,
                        int(bool(e.get("ran_out"))),
                        int(bool(e.get("donatable"))),
                    ),
                )
            plan = self._plan_and_store(day, ready_hour)
        self.invalidate()
        return plan

    def replan(self, day: date, ready_hour: float = 14.5) -> dict:
        with self._lock, db.transaction(self.conn):
            return self._plan_and_store(day, ready_hour)

    def _plan_and_store(self, day: date, ready_hour: float) -> dict:
        rows = self.conn.execute(
            "SELECT s.item_id, s.leftover, s.donatable, i.name, i.portion_kg, i.hold "
            "FROM service s JOIN items i ON i.id = s.item_id WHERE s.date = ? AND s.leftover > 0",
            (day.isoformat(),),
        ).fetchall()
        if (
            not rows
            and self.conn.execute("SELECT 1 FROM service WHERE date = ?", (day.isoformat(),)).fetchone()
            is None
        ):
            raise KeyError(f"Nothing logged for {day}")
        lots = [
            Lot(
                item_id=r["item_id"],
                name=r["name"],
                servings=r["leftover"],
                kg_per_serving=r["portion_kg"],
                hold="ambient" if r["hold"] == "ambient" else "cold",
                donatable=bool(r["donatable"]),
            )
            for r in rows
        ]
        loc = self.location()
        plan = plan_rescue(lots, load_recipients(self.conn), ready_hour, origin=(loc["lat"], loc["lon"]))
        self.conn.execute("DELETE FROM rescues WHERE date = ?", (day.isoformat(),))
        self.conn.execute(
            "INSERT INTO rescues (date, donated_kg, composted_kg, landfill_kg, plan_json) VALUES (?, ?, ?, ?, ?)",
            (
                day.isoformat(),
                plan["totals"]["donated_kg"],
                plan["totals"]["composted_kg"],
                plan["totals"]["landfill_kg"],
                json.dumps(plan),
            ),
        )
        return plan

    def kitchen_log(self, limit: int = 200) -> list[dict]:
        rows = self.conn.execute(
            "SELECT s.date, s.item_id, i.name, i.category, i.portion_kg, i.similar_to IS NOT NULL AS custom, "
            "s.prepared, s.served, s.leftover, s.stockout, s.donatable "
            "FROM service s JOIN items i ON i.id = s.item_id "
            "WHERE s.source != 'history' ORDER BY s.date DESC, i.name LIMIT ?",
            (limit,),
        ).fetchall()
        return [
            {**dict(r), "custom": bool(r["custom"]), "leftover_kg": round(r["leftover"] * r["portion_kg"], 1)}
            for r in rows
        ]

    def rescues(self) -> list[dict]:
        rows = self.conn.execute("SELECT * FROM rescues ORDER BY date DESC").fetchall()
        return [
            {**{k: v for k, v in dict(r).items() if k != "plan_json"}, "plan": json.loads(r["plan_json"])}
            for r in rows
        ]

    def import_csv(self, text: str) -> dict:
        reader = csv.DictReader(io.StringIO(text))
        required = {"date", "item", "prepared", "served"}
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            raise ValueError(f"CSV needs columns: {', '.join(sorted(required))}")
        added_items, rows = 0, 0
        with self._lock, db.transaction(self.conn):
            for line_no, rec in enumerate(reader, start=2):
                try:
                    d = date.fromisoformat(rec["date"].strip()).isoformat()
                    prepared, served = int(rec["prepared"]), int(rec["served"])
                except (ValueError, AttributeError) as exc:
                    raise ValueError(f"Line {line_no}: {exc}") from exc
                if served > prepared:
                    raise ValueError(f"Line {line_no}: served exceeds prepared")
                name = rec["item"].strip()
                row = self.conn.execute("SELECT id FROM items WHERE name = ?", (name,)).fetchone()
                if row is None:
                    cur = self.conn.execute(
                        "INSERT INTO items (name, category, portion_kg, cost_per_serving, pan_size, hold) "
                        "VALUES (?, ?, 0.25, 1.5, 24, 'hot')",
                        (name, (rec.get("category") or "other").strip().lower()),
                    )
                    item_id = cur.lastrowid
                    added_items += 1
                else:
                    item_id = row["id"]
                if self.conn.execute("SELECT 1 FROM days WHERE date = ?", (d,)).fetchone() is None:
                    if not rec.get("census"):
                        raise ValueError(f"Line {line_no}: {d} is not in the calendar; add a census column")
                    self.conn.execute(
                        "INSERT INTO days VALUES (?, ?, 1, 0, 0, 0, 0, 15, 0)", (d, int(rec["census"]))
                    )
                self.conn.execute("INSERT OR IGNORE INTO menu VALUES (?, ?)", (d, item_id))
                ran_out = str(rec.get("ran_out", "")).strip().lower() in {"1", "true", "yes", "y"}
                self.conn.execute(
                    "INSERT OR REPLACE INTO service (date, item_id, prepared, served, leftover, stockout, source) "
                    "VALUES (?, ?, ?, ?, ?, ?, 'import')",
                    (d, item_id, prepared, served, prepared - served, int(ran_out)),
                )
                rows += 1
        self.invalidate()
        return {"rows": rows, "new_items": added_items}

    def impact(self) -> dict:
        bt = self.backtest(8, config.DEFAULT_SHORTAGE_COST_MULTIPLIER)
        r = self.conn.execute(
            "SELECT COUNT(*) n, COALESCE(SUM(donated_kg),0) d, COALESCE(SUM(composted_kg),0) c, "
            "COALESCE(SUM(landfill_kg),0) l FROM rescues"
        ).fetchone()
        rescue = {
            "days": r["n"],
            "donated_kg": round(r["d"], 1),
            "meals": int(r["d"] / config.IMPACT.kg_per_meal),
            "composted_kg": round(r["c"], 1),
            "landfill_kg": round(r["l"], 1),
        }
        prevention = None
        if bt is not None:
            prevention = {
                k: bt[k]
                for k in (
                    "kg_saved",
                    "waste_reduction",
                    "cost_saved",
                    "co2e_saved_kg",
                    "meals_equivalent",
                    "annualized",
                    "start",
                    "end",
                )
            }
            prevention["baseline_waste_kg"] = bt["baseline"]["waste_kg"]
            prevention["prepcast_waste_kg"] = bt["prepcast"]["waste_kg"]
        return {
            "status": "ready" if bt is not None else "running",
            "prevention": prevention,
            "rescue": rescue,
            "factors": config.IMPACT.__dict__,
        }

    def overview(self) -> dict:
        model = self._model
        counts = self.conn.execute(
            "SELECT (SELECT COUNT(*) FROM items) items, (SELECT COUNT(*) FROM service) services, "
            "(SELECT MIN(date) FROM service) first, (SELECT MAX(date) FROM service) last"
        ).fetchone()
        return {
            "hall": "Maple Hall (simulated)",
            "today": self.today.isoformat(),
            "items": counts["items"],
            "services": counts["services"],
            "history_from": counts["first"],
            "history_to": counts["last"],
            "model_status": self.model_status(),
            "model": None
            if model is None
            else {
                "trained_until": model.trained_until.date().isoformat(),
                "rows": model.n_train_rows,
                "calibration_mape": round(model.calibration_mape, 4),
                "importances": [{"feature": f, "share": round(s, 4)} for f, s in model.importances[:8]],
            },
            "default_shortage_multiplier": config.DEFAULT_SHORTAGE_COST_MULTIPLIER,
            "location": self.location(),
        }
