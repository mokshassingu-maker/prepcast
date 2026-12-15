from __future__ import annotations

import math
import sqlite3
from dataclasses import dataclass, field

from . import config

KITCHEN = (0.0, 0.0)
NEW_STOP_PENALTY_KM = 2.5
SERVICE_MINUTES_PER_STOP = 10
MIN_DROP_KG = 2.0


@dataclass
class Lot:
    item_id: int
    name: str
    servings: int
    kg_per_serving: float
    hold: str
    donatable: bool

    @property
    def kg(self) -> float:
        return self.servings * self.kg_per_serving


@dataclass
class Recipient:
    id: int
    name: str
    kind: str
    x: float
    y: float
    accepts: set[str]
    capacity_kg: float
    open_hour: float
    close_hour: float
    remaining_kg: float = 0.0
    loads: list[dict] = field(default_factory=list)

    @property
    def pos(self) -> tuple[float, float]:
        return (self.x, self.y)


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.dist(a, b) * 1.3


def to_latlon(x_km: float, y_km: float, origin: tuple[float, float] | None = None) -> tuple[float, float]:
    lat0, lon0 = origin or (config.KITCHEN_LAT, config.KITCHEN_LON)
    lat = lat0 + y_km / 111.32
    lon = lon0 + x_km / (111.32 * math.cos(math.radians(lat0)))
    return round(lat, 6), round(lon, 6)


def _hours(km: float) -> float:
    return km / config.PICKUP_SPEED_KMH


def load_recipients(conn: sqlite3.Connection) -> list[Recipient]:
    rows = conn.execute("SELECT * FROM recipients ORDER BY id").fetchall()
    return [
        Recipient(
            id=r["id"],
            name=r["name"],
            kind=r["kind"],
            x=r["x_km"],
            y=r["y_km"],
            accepts=set(r["accepts"].split(",")),
            capacity_kg=r["capacity_kg"],
            open_hour=r["open_hour"],
            close_hour=r["close_hour"],
        )
        for r in rows
    ]


def _fits(r: Recipient, van_left_kg: float, lot: Lot) -> int:
    return int(min(r.remaining_kg, van_left_kg) // lot.kg_per_serving)


def _fmt_time(hour: float) -> str:
    h = int(hour) % 24
    m = round((hour - int(hour)) * 60)
    if m == 60:
        h, m = (h + 1) % 24, 0
    return f"{h:02d}:{m:02d}"


def plan_rescue(
    lots: list[Lot],
    recipients: list[Recipient],
    ready_hour: float = 14.5,
    origin: tuple[float, float] | None = None,
) -> dict:

    def geo(x: float, y: float) -> tuple[float, float]:
        return to_latlon(x, y, origin)

    donors = [r for r in recipients if r.kind != "compost"]
    compost = next((r for r in recipients if r.kind == "compost"), None)
    for r in recipients:
        r.remaining_kg = r.capacity_kg
        r.loads = []

    to_compost: list[dict] = []
    van_left = config.VAN_CAPACITY_KG
    chosen: list[Recipient] = []

    for lot in sorted(lots, key=lambda lt: -lt.kg):
        servings_left = lot.servings
        if not lot.donatable:
            to_compost.append(
                {
                    "name": lot.name,
                    "servings": lot.servings,
                    "kg": round(lot.kg, 1),
                    "reason": "not safe to donate",
                }
            )
            continue
        while servings_left > 0:
            min_take = min(servings_left, max(1, math.ceil(MIN_DROP_KG / lot.kg_per_serving)))

            candidates = [
                r
                for r in donors
                if lot.hold in r.accepts
                and _fits(r, van_left, lot) >= min_take
                and ready_hour + _hours(_dist(KITCHEN, r.pos)) <= r.close_hour
            ]
            if not candidates:
                break
            whole = [r for r in candidates if _fits(r, van_left, lot) >= servings_left]
            best = min(
                whole or candidates,
                key=lambda r: _dist(KITCHEN, r.pos) + (0 if r in chosen else NEW_STOP_PENALTY_KM),
            )
            take = min(servings_left, _fits(best, van_left, lot))
            kg = take * lot.kg_per_serving
            best.loads.append(
                {"item_id": lot.item_id, "name": lot.name, "servings": take, "kg": round(kg, 1)}
            )
            best.remaining_kg -= kg
            van_left -= kg
            servings_left -= take
            if best not in chosen:
                chosen.append(best)
        if servings_left > 0:
            to_compost.append(
                {
                    "name": lot.name,
                    "servings": servings_left,
                    "kg": round(servings_left * lot.kg_per_serving, 1),
                    "reason": "no recipient capacity in reach",
                }
            )

    stops = []
    pos, clock, total_km = KITCHEN, ready_hour, 0.0
    pending = list(chosen)
    while pending:
        nxt = min(pending, key=lambda r: _dist(pos, r.pos))
        pending.remove(nxt)
        leg = _dist(pos, nxt.pos)
        arrive = clock + _hours(leg)
        if arrive > nxt.close_hour:
            for load in nxt.loads:
                to_compost.append({**load, "reason": f"{nxt.name} closed before arrival"})
            continue
        arrive = max(arrive, nxt.open_hour)
        total_km += leg
        pos, clock = nxt.pos, arrive + SERVICE_MINUTES_PER_STOP / 60
        stops.append(
            {
                "recipient_id": nxt.id,
                "name": nxt.name,
                "kind": nxt.kind,
                "x": nxt.x,
                "y": nxt.y,
                "lat": geo(nxt.x, nxt.y)[0],
                "lon": geo(nxt.x, nxt.y)[1],
                "arrival": _fmt_time(arrive),
                "kg": round(sum(ld["kg"] for ld in nxt.loads), 1),
                "items": nxt.loads,
            }
        )
    if stops:
        total_km += _dist(pos, KITCHEN)
        clock += _hours(_dist(pos, KITCHEN))

    donated_kg = sum(s["kg"] for s in stops)
    compost_kg = sum(c["kg"] for c in to_compost)
    landfill_kg = 0.0
    if compost is None:
        landfill_kg, compost_kg = compost_kg, 0.0
    elif compost_kg > compost.capacity_kg:
        landfill_kg, compost_kg = compost_kg - compost.capacity_kg, compost.capacity_kg

    return {
        "ready_at": _fmt_time(ready_hour),
        "back_at": _fmt_time(clock) if stops else None,
        "distance_km": round(total_km, 1),
        "stops": stops,
        "compost": to_compost,
        "compost_site": None if compost is None else {"name": compost.name, "x": compost.x, "y": compost.y},
        "kitchen": dict(zip(("lat", "lon"), geo(*KITCHEN), strict=True)),
        "recipients": [
            {
                "id": r.id,
                "name": r.name,
                "kind": r.kind,
                "x": r.x,
                "y": r.y,
                "lat": geo(r.x, r.y)[0],
                "lon": geo(r.x, r.y)[1],
                "accepts": sorted(r.accepts),
                "capacity_kg": r.capacity_kg,
                "hours": f"{_fmt_time(r.open_hour)}-{_fmt_time(r.close_hour)}",
            }
            for r in recipients
        ],
        "totals": {
            "donated_kg": round(donated_kg, 1),
            "meals": int(donated_kg / config.IMPACT.kg_per_meal),
            "composted_kg": round(compost_kg, 1),
            "landfill_kg": round(landfill_kg, 1),
        },
    }
