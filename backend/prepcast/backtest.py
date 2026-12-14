from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd

from . import config
from .features import Tables
from .forecast import plan_rows, recommend, train


@dataclass
class StrategyTotals:
    prepared: int
    wasted: int
    waste_kg: float
    waste_cost: float
    stockouts: int
    dish_days: int
    unmet_servings: int
    demand: int

    @property
    def waste_rate(self) -> float:
        return self.wasted / max(self.prepared, 1)

    @property
    def stockout_rate(self) -> float:
        return self.stockouts / max(self.dish_days, 1)

    @property
    def fill_rate(self) -> float:
        return 1 - self.unmet_servings / max(self.demand, 1)

    def as_dict(self) -> dict:
        d = asdict(self)
        d.update(
            waste_rate=round(self.waste_rate, 4),
            stockout_rate=round(self.stockout_rate, 4),
            fill_rate=round(self.fill_rate, 4),
            waste_kg=round(self.waste_kg, 1),
            waste_cost=round(self.waste_cost, 2),
        )
        return d


def _totals(prep: np.ndarray, demand: np.ndarray, kg: np.ndarray, cost: np.ndarray) -> StrategyTotals:
    waste = np.clip(prep - demand, 0, None)
    unmet = np.clip(demand - prep, 0, None)
    return StrategyTotals(
        prepared=int(prep.sum()),
        wasted=int(waste.sum()),
        waste_kg=float((waste * kg).sum()),
        waste_cost=float((waste * cost).sum()),
        stockouts=int((unmet > 0).sum()),
        dish_days=len(prep),
        unmet_servings=int(unmet.sum()),
        demand=int(demand.sum()),
    )


def run_backtest(
    tables: Tables,
    weeks: int = 8,
    shortage_multiplier: float = config.DEFAULT_SHORTAGE_COST_MULTIPLIER,
    service_level: float | None = None,
    end: pd.Timestamp | None = None,
) -> dict:
    svc = tables.service
    if end is not None:
        svc = svc[svc["date"] <= end]
    last_day = svc["date"].max()
    start = last_day - pd.Timedelta(days=7 * weeks - 1)
    records = []
    for w in range(weeks):
        week_start = start + pd.Timedelta(days=7 * w)
        model = train(tables, until=week_start, explain=False)
        for offset in range(7):
            day = week_start + pd.Timedelta(days=offset)
            day_rows = svc[svc["date"] == day]
            if day_rows.empty:
                continue
            frame = plan_rows(tables, day_rows[["date", "item_id"]], model, history_before=day)
            recs = recommend(model, frame, tables.items, shortage_multiplier, service_level, explain=False)
            by_item = {r.item_id: r for r in recs}
            for row in day_rows.itertuples(index=False):
                demand = row.demand if pd.notna(row.demand) else row.served
                rec = by_item[row.item_id]
                records.append(
                    {
                        "date": day,
                        "item_id": int(row.item_id),
                        "demand": int(demand),
                        "baseline": int(row.prepared),
                        "prepcast": int(rec.recommended),
                        "expected": rec.expected,
                    }
                )

    df = pd.DataFrame(records)
    items = tables.items.set_index("id")
    df["kg"] = df["item_id"].map(items["portion_kg"])
    df["cost"] = df["item_id"].map(items["cost_per_serving"])
    df["name"] = df["item_id"].map(items["name"])

    def totals(col: str, frame: pd.DataFrame = df) -> StrategyTotals:
        return _totals(
            frame[col].to_numpy(),
            frame["demand"].to_numpy(),
            frame["kg"].to_numpy(),
            frame["cost"].to_numpy(),
        )

    base, pc = totals("baseline"), totals("prepcast")

    daily = []
    for day, g in df.groupby("date"):
        daily.append(
            {
                "date": day.date().isoformat(),
                "baseline_waste_kg": round(float((np.clip(g.baseline - g.demand, 0, None) * g.kg).sum()), 1),
                "prepcast_waste_kg": round(float((np.clip(g.prepcast - g.demand, 0, None) * g.kg).sum()), 1),
                "demand": int(g.demand.sum()),
            }
        )

    per_item = []
    for (item_id, name), g in df.groupby(["item_id", "name"]):
        b, p = totals("baseline", g), totals("prepcast", g)
        per_item.append(
            {
                "item_id": int(item_id),
                "name": name,
                "days": len(g),
                "baseline_waste_kg": round(b.waste_kg, 1),
                "prepcast_waste_kg": round(p.waste_kg, 1),
                "baseline_stockout_rate": round(b.stockout_rate, 3),
                "prepcast_stockout_rate": round(p.stockout_rate, 3),
            }
        )
    per_item.sort(key=lambda r: -(r["baseline_waste_kg"] - r["prepcast_waste_kg"]))

    abs_err = np.abs(df["expected"] - df["demand"])
    kg_saved = base.waste_kg - pc.waste_kg
    yearly_factor = 32 * 7 / max(df["date"].nunique(), 1)
    return {
        "weeks": weeks,
        "start": start.date().isoformat(),
        "end": last_day.date().isoformat(),
        "dish_days": len(df),
        "forecast_wape": round(float(abs_err.sum() / max(df["demand"].sum(), 1)), 4),
        "baseline": base.as_dict(),
        "prepcast": pc.as_dict(),
        "waste_reduction": round(1 - pc.waste_kg / base.waste_kg, 4) if base.waste_kg else 0.0,
        "kg_saved": round(kg_saved, 1),
        "cost_saved": round(base.waste_cost - pc.waste_cost, 2),
        "co2e_saved_kg": round(kg_saved * config.IMPACT.co2e_per_kg_food, 1),
        "meals_equivalent": round(kg_saved / config.IMPACT.kg_per_meal),
        "annualized": {
            "kg_saved": round(kg_saved * yearly_factor),
            "cost_saved": round((base.waste_cost - pc.waste_cost) * yearly_factor),
            "co2e_saved_kg": round(kg_saved * yearly_factor * config.IMPACT.co2e_per_kg_food),
        },
        "daily": daily,
        "per_item": per_item,
    }
