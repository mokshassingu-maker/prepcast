from __future__ import annotations

import math
import sqlite3
from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np

from . import config
from .db import transaction


@dataclass(frozen=True)
class Item:
    name: str
    category: str
    portion_kg: float
    cost_per_serving: float
    pan_size: int
    hold: str
    take_rate: float
    star: bool = False


ITEMS: list[Item] = [
    Item("Chicken Tikka Masala", "entree", 0.34, 2.10, 30, "hot", 0.30, star=True),
    Item("Beef Bulgogi Bowl", "entree", 0.36, 2.60, 30, "hot", 0.24),
    Item("Margherita Flatbread", "entree", 0.25, 1.40, 24, "hot", 0.22),
    Item("BBQ Pulled Pork", "entree", 0.30, 2.20, 30, "hot", 0.20),
    Item("Lemon Herb Salmon", "entree", 0.22, 3.40, 20, "hot", 0.15),
    Item("Chickpea Coconut Curry", "vegetarian", 0.34, 1.10, 30, "hot", 0.12),
    Item("Black Bean Burger", "vegetarian", 0.20, 1.30, 24, "hot", 0.10),
    Item("Tomato Basil Soup", "soup", 0.30, 0.70, 40, "hot", 0.10),
    Item("Chicken Noodle Soup", "soup", 0.30, 0.90, 40, "hot", 0.11),
    Item("Garlic Roasted Potatoes", "side", 0.18, 0.45, 40, "hot", 0.28),
    Item("Seasonal Roasted Vegetables", "side", 0.15, 0.60, 40, "hot", 0.18),
    Item("Mediterranean Grain Salad", "salad", 0.22, 1.20, 30, "cold", 0.14),
    Item("Chocolate Chip Cookies", "dessert", 0.06, 0.25, 48, "ambient", 0.45),
]

RECIPIENTS = [
    ("Campus Pantry (Student Union)", "pantry", 0.4, 0.3, "cold,ambient", 40, 10, 20),
    ("Riverside Family Shelter", "shelter", 3.2, -1.8, "hot,cold,ambient", 90, 7, 21),
    ("Hope Street Community Kitchen", "kitchen", 5.5, 2.1, "hot,cold", 120, 9, 18),
    ("Northgate Community Fridge", "fridge", -2.4, 4.0, "cold,ambient", 25, 0, 24),
    ("Eastside Food Bank", "foodbank", 8.0, -3.5, "cold,ambient", 300, 8, 16),
    ("Greenway Compost Co-op", "compost", 4.0, -6.0, "compost", 1000, 6, 18),
]

DOW_FACTOR = [1.05, 1.03, 1.00, 0.98, 0.85, 0.70, 0.75]
FULL_CENSUS = 2400


@dataclass
class DayContext:
    date: date
    census: int
    in_session: bool
    term_week: int
    exam_week: bool
    game_day: bool
    break_eve: bool
    temp_c: float
    rain: bool


def _monday_on_or_before(d: date) -> date:
    return d - timedelta(days=d.weekday())


def build_calendar(start: date, end: date, today: date, rng: np.random.Generator) -> list[DayContext]:
    current_term_start = _monday_on_or_before(today) - timedelta(weeks=14)
    periods: list[tuple[date, int, str]] = []
    periods.append((current_term_start, 16, "term"))
    periods.append((current_term_start + timedelta(weeks=16), 3, "break"))
    cursor = current_term_start
    cycle = [(3, "break"), (16, "term"), (17, "summer"), (16, "term")]
    i = 0
    while cursor > start:
        weeks, kind = cycle[i % len(cycle)]
        cursor -= timedelta(weeks=weeks)
        periods.append((cursor, weeks, kind))
        i += 1
    periods.sort()

    term_scale: dict[date, float] = {p[0]: float(rng.normal(1.0, 0.04)) for p in periods}
    days: list[DayContext] = []
    d = start
    while d <= end:
        p_start, weeks, kind = next(p for p in reversed(periods) if p[0] <= d)
        week = (d - p_start).days // 7 + 1
        days_left = (p_start + timedelta(weeks=weeks) - d).days
        if kind == "term":
            census = FULL_CENSUS * term_scale[p_start]
            in_session = True
        elif kind == "summer":
            census = FULL_CENSUS * 0.28 * term_scale[p_start]
            in_session = False
        else:
            census = FULL_CENSUS * 0.10
            in_session = False
        doy = d.timetuple().tm_yday
        temp = 12 + 12 * math.sin(2 * math.pi * (doy - 110) / 365) + rng.normal(0, 3.5)
        days.append(
            DayContext(
                date=d,
                census=round(census),
                in_session=in_session,
                term_week=week if kind == "term" else 0,
                exam_week=kind == "term" and week in (8, 16),
                game_day=kind == "term" and d.weekday() == 5 and rng.random() < 0.35,
                break_eve=kind == "term" and days_left <= 3,
                temp_c=round(float(temp), 1),
                rain=bool(rng.random() < 0.3),
            )
        )
        d += timedelta(days=1)
    return days


def plan_menu(rng: np.random.Generator) -> list[int]:
    by_cat: dict[str, list[int]] = {}
    for idx, it in enumerate(ITEMS):
        by_cat.setdefault(it.category, []).append(idx)
    entrees = [i for i in by_cat["entree"] if not ITEMS[i].star]
    menu = list(rng.choice(entrees, size=int(rng.integers(2, 4)), replace=False))
    if rng.random() < 0.35:
        menu.append(by_cat["entree"][0])
    menu += list(rng.choice(by_cat["vegetarian"], size=int(rng.integers(1, 3)), replace=False))
    menu.append(int(rng.choice(by_cat["soup"])))
    menu += list(rng.choice(by_cat["side"], size=int(rng.integers(1, 3)), replace=False))
    menu += by_cat["salad"] + by_cat["dessert"]
    return sorted(int(i) for i in menu)


def true_demand_mean(ctx: DayContext, item_idx: int, menu: list[int]) -> float:
    it = ITEMS[item_idx]
    diners = ctx.census * 0.55 * DOW_FACTOR[ctx.date.weekday()]
    if ctx.rain:
        diners *= 1.08
    if ctx.exam_week:
        diners *= 1.10
    if ctx.game_day:
        diners *= 0.80
    if ctx.break_eve:
        diners *= 0.62

    take = it.take_rate
    if it.category == "soup":
        take *= float(np.clip(1 + 0.035 * (15 - ctx.temp_c), 0.5, 1.8)) * (1.15 if ctx.rain else 1.0)
    elif it.category == "salad":
        take *= float(np.clip(1 + 0.03 * (ctx.temp_c - 15), 0.6, 1.6))
    if it.category == "entree":
        n_entrees = sum(1 for j in menu if ITEMS[j].category == "entree")
        take *= math.sqrt(3 / n_entrees)
        star_on = any(ITEMS[j].star for j in menu)
        if star_on and not it.star:
            take *= 0.82
    return diners * take


def staff_prep(recent: list[tuple[int, int]], census: int, pan_size: int, fallback: float) -> int:
    if recent:
        base = float(np.mean([served / max(c, 1) for served, c in recent[-3:]])) * census
    else:
        base = fallback
    return ceil_to_pan(base * 1.25, pan_size)


def ceil_to_pan(servings: float, pan_size: int) -> int:
    return int(max(1, math.ceil(servings / pan_size)) * pan_size)


def seed_database(conn: sqlite3.Connection, today: date | None = None) -> None:
    today = today or date.today()
    rng = np.random.default_rng(config.SIM_SEED)
    start = today - timedelta(days=config.SIM_HISTORY_DAYS)
    end = today + timedelta(days=14)
    calendar = build_calendar(start, end, today, rng)

    with transaction(conn):
        conn.executemany(
            "INSERT INTO items (id, name, category, portion_kg, cost_per_serving, pan_size, hold) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            [
                (i + 1, it.name, it.category, it.portion_kg, it.cost_per_serving, it.pan_size, it.hold)
                for i, it in enumerate(ITEMS)
            ],
        )
        conn.executemany(
            "INSERT INTO recipients (name, kind, x_km, y_km, accepts, capacity_kg, open_hour, close_hour) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            RECIPIENTS,
        )
        history: dict[tuple[int, bool], list[tuple[int, int]]] = {}
        for ctx in calendar:
            conn.execute(
                "INSERT INTO days VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    ctx.date.isoformat(),
                    ctx.census,
                    int(ctx.in_session),
                    ctx.term_week,
                    int(ctx.exam_week),
                    int(ctx.game_day),
                    int(ctx.break_eve),
                    ctx.temp_c,
                    int(ctx.rain),
                ),
            )
            menu = plan_menu(rng)
            conn.executemany("INSERT INTO menu VALUES (?, ?)", [(ctx.date.isoformat(), i + 1) for i in menu])
            if ctx.date >= today:
                continue
            weekend = ctx.date.weekday() >= 5
            for i in menu:
                past = history.setdefault((i, weekend), [])
                mean = true_demand_mean(ctx, i, menu)
                demand = int(rng.poisson(mean * rng.lognormal(0, 0.12)))
                prepared = staff_prep(
                    past, ctx.census, ITEMS[i].pan_size, ctx.census * 0.55 * ITEMS[i].take_rate
                )
                served = min(demand, prepared)
                past.append((served, ctx.census))
                conn.execute(
                    "INSERT INTO service (date, item_id, prepared, served, leftover, stockout, demand) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (
                        ctx.date.isoformat(),
                        i + 1,
                        prepared,
                        served,
                        prepared - served,
                        int(demand > prepared),
                        demand,
                    ),
                )
