from __future__ import annotations

import sqlite3
from dataclasses import dataclass

import numpy as np
import pandas as pd

FEATURES = [
    "item_id",
    "category_code",
    "dow",
    "is_weekend",
    "in_session",
    "term_week",
    "exam_week",
    "game_day",
    "break_eve",
    "temp_c",
    "rain",
    "menu_size",
    "same_cat_count",
    "competition",
    "lag_rate_last",
    "lag_rate_mean3",
    "lag_rate_mean8",
    "days_since_last",
]
CATEGORICAL = ["item_id", "category_code"]
CATEGORIES = ["entree", "vegetarian", "soup", "side", "salad", "dessert", "other"]


@dataclass
class Tables:
    items: pd.DataFrame
    days: pd.DataFrame
    menu: pd.DataFrame
    service: pd.DataFrame


def load_tables(conn: sqlite3.Connection) -> Tables:
    items = pd.read_sql_query("SELECT * FROM items", conn)
    days = pd.read_sql_query("SELECT * FROM days", conn, parse_dates=["date"])
    menu = pd.read_sql_query("SELECT * FROM menu", conn, parse_dates=["date"])
    service = pd.read_sql_query("SELECT * FROM service", conn, parse_dates=["date"])
    return Tables(items=items, days=days, menu=menu, service=service)


def item_mean_rates(history: pd.DataFrame) -> dict[int, float]:
    return history.groupby("item_id")["rate"].mean().to_dict()


def build_frame(
    rows: pd.DataFrame,
    history: pd.DataFrame,
    tables: Tables,
    mean_rates: dict[int, float],
) -> pd.DataFrame:
    days = tables.days.set_index("date")
    cat_of = tables.items.set_index("id")["category"].to_dict()

    keep = [c for c in rows.columns if c == "date" or c not in tables.days.columns]
    frame = rows[keep].copy()
    frame["is_target"] = True
    hist = history[["date", "item_id", "rate"]].copy()
    hist["is_target"] = False
    combined = pd.concat([hist, frame], ignore_index=True)
    combined = combined.sort_values(["item_id", "date", "is_target"])
    combined = combined.drop_duplicates(["item_id", "date"], keep="last")

    grouped = combined.groupby("item_id", sort=False)
    prev = grouped["rate"].shift(1)
    combined["lag_rate_last"] = prev
    combined["lag_rate_mean3"] = prev.groupby(combined["item_id"]).transform(
        lambda s: s.rolling(3, min_periods=1).mean()
    )
    combined["lag_rate_mean8"] = prev.groupby(combined["item_id"]).transform(
        lambda s: s.rolling(8, min_periods=1).mean()
    )
    observed_date = combined["date"].where(combined["rate"].notna())
    last_seen = observed_date.groupby(combined["item_id"]).shift(1)
    last_seen = last_seen.groupby(combined["item_id"]).ffill()
    combined["days_since_last"] = (combined["date"] - last_seen).dt.days
    for col in ("lag_rate_last", "lag_rate_mean3", "lag_rate_mean8"):
        combined[col] = combined.groupby("item_id")[col].ffill()

    frame = combined[combined["is_target"]].drop(columns="is_target").copy()
    frame = frame.merge(days, left_on="date", right_index=True, how="left")

    frame["category"] = frame["item_id"].map(cat_of).fillna("other")
    frame["category_code"] = (
        frame["category"].map({c: i for i, c in enumerate(CATEGORIES)}).fillna(len(CATEGORIES) - 1)
    )
    frame["dow"] = frame["date"].dt.weekday
    frame["is_weekend"] = (frame["dow"] >= 5).astype(int)

    menu = tables.menu.copy()
    menu["category"] = menu["item_id"].map(cat_of).fillna("other")
    menu["mean_rate"] = menu["item_id"].map(mean_rates).fillna(0.0)
    per_day = menu.groupby("date").size().rename("menu_size")
    per_day_cat = menu.groupby(["date", "category"]).agg(
        cat_count=("item_id", "size"), cat_rate=("mean_rate", "sum")
    )
    frame = frame.merge(per_day, left_on="date", right_index=True, how="left")
    frame = frame.merge(per_day_cat, left_on=["date", "category"], right_index=True, how="left")
    own_rate = frame["item_id"].map(mean_rates).fillna(0.0)
    frame["same_cat_count"] = frame["cat_count"].fillna(1) - 1
    frame["competition"] = (frame["cat_rate"].fillna(0.0) - own_rate).clip(lower=0)
    frame = frame.drop(columns=["cat_count", "cat_rate"])

    frame["days_since_last"] = frame["days_since_last"].fillna(60).clip(upper=60)
    for col in ("lag_rate_last", "lag_rate_mean3", "lag_rate_mean8"):
        frame[col] = frame[col].fillna(own_rate)
    return frame.reset_index(drop=True)


def observed_history(tables: Tables, before: pd.Timestamp | None = None) -> pd.DataFrame:
    svc = tables.service
    if before is not None:
        svc = svc[svc["date"] < before]
    hist = svc.merge(tables.days[["date", "census"]], on="date", how="left")
    hist["rate"] = hist["served"] / hist["census"].clip(lower=1) * 1000.0
    return hist.sort_values(["date", "item_id"]).reset_index(drop=True)


def to_matrix(frame: pd.DataFrame) -> np.ndarray:
    return frame[FEATURES].to_numpy(dtype=float)
