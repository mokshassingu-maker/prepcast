from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from threadpoolctl import threadpool_limits

from . import config
from .features import (
    CATEGORICAL,
    FEATURES,
    Tables,
    build_frame,
    item_mean_rates,
    observed_history,
    to_matrix,
)

DRIVER_REFERENCES: dict[str, tuple[str, object]] = {
    "rain": ("Rain in the forecast", 0),
    "exam_week": ("Exam week", 0),
    "game_day": ("Home game day", 0),
    "break_eve": ("Students leaving for break", 0),
    "temp_c": ("Temperature", 15.0),
    "competition": ("Competing dishes on the menu", None),
    "dow": ("Day of the week", 2),
}


def _new_regressor() -> HistGradientBoostingRegressor:
    cat_mask = [f in CATEGORICAL for f in FEATURES]
    return HistGradientBoostingRegressor(
        max_iter=200,
        learning_rate=0.06,
        max_leaf_nodes=31,
        min_samples_leaf=20,
        l2_regularization=1.0,
        categorical_features=cat_mask,
        random_state=0,
    )


@dataclass
class DemandModel:
    regressor: HistGradientBoostingRegressor
    mean_rates: dict[int, float]
    ratios_by_category: dict[str, np.ndarray]
    global_ratios: np.ndarray
    median_competition: dict[int, float]
    trained_until: pd.Timestamp
    n_train_rows: int
    calibration_mape: float
    importances: list[tuple[str, float]] = field(default_factory=list)

    def predict_rate(self, frame: pd.DataFrame) -> np.ndarray:
        return np.clip(self.regressor.predict(to_matrix(frame)), 0.0, None)

    def ratio_quantile(self, category: str, q: float) -> float:
        ratios = self.ratios_by_category.get(category)
        if ratios is None or len(ratios) < 40:
            ratios = self.global_ratios
        return float(np.quantile(ratios, q))


def _fit_regressor(frame: pd.DataFrame, target: np.ndarray) -> HistGradientBoostingRegressor:
    reg = _new_regressor()
    reg.fit(to_matrix(frame), target)
    return reg


def _censoring_adjusted_target(frame: pd.DataFrame) -> np.ndarray:
    target = frame["rate"].to_numpy(dtype=float)
    stockout = frame.get("stockout", pd.Series(0, index=frame.index)).to_numpy(dtype=bool)
    if not stockout.any():
        return target
    adjusted = target.copy()
    for _ in range(2):
        predicted = _fit_regressor(frame, adjusted).predict(to_matrix(frame))
        adjusted[stockout] = np.maximum(target[stockout], predicted[stockout])
    return adjusted


def train(tables: Tables, until: pd.Timestamp | None = None, explain: bool = True) -> DemandModel:
    with threadpool_limits(limits=1):
        return _train(tables, until, explain)


def _train(tables: Tables, until: pd.Timestamp | None, explain: bool) -> DemandModel:
    hist = observed_history(tables, before=until)
    if len(hist) < 100:
        raise ValueError("Need at least 100 logged services to train a forecast.")
    mean_rates = item_mean_rates(hist)
    frame = build_frame(hist, hist, tables, mean_rates)
    frame = frame.sort_values("date").reset_index(drop=True)
    target = _censoring_adjusted_target(frame)

    split = int(len(frame) * (1 - config.CALIBRATION_FRACTION))
    cal_model = _fit_regressor(frame.iloc[:split], target[:split])
    cal_frame = frame.iloc[split:]
    cal_pred = np.clip(cal_model.predict(to_matrix(cal_frame)), 1e-6, None)
    cal_actual = target[split:]
    ratios = cal_actual / cal_pred
    ok = np.isfinite(ratios) & (cal_pred > 0.5)
    ratios_by_category = {
        cat: np.sort(ratios[ok & (cal_frame["category"].to_numpy() == cat)])
        for cat in cal_frame["category"].unique()
    }
    mape = float(np.mean(np.abs(ratios[ok] - 1.0)))

    final = _fit_regressor(frame, target)
    median_comp = frame.groupby("item_id")["competition"].median().to_dict()
    model = DemandModel(
        regressor=final,
        mean_rates=mean_rates,
        ratios_by_category=ratios_by_category,
        global_ratios=np.sort(ratios[ok]),
        median_competition=median_comp,
        trained_until=frame["date"].max(),
        n_train_rows=len(frame),
        calibration_mape=mape,
    )
    if explain:
        model.importances = _importances(model, cal_frame, cal_actual)
    return model


def _importances(model: DemandModel, frame: pd.DataFrame, actual: np.ndarray) -> list[tuple[str, float]]:
    rng = np.random.default_rng(0)
    base_err = np.mean(np.abs(model.predict_rate(frame) - actual))
    scores = []
    for feat in FEATURES:
        shuffled = frame.copy()
        shuffled[feat] = rng.permutation(shuffled[feat].to_numpy())
        err = np.mean(np.abs(model.predict_rate(shuffled) - actual))
        scores.append((feat, float(max(err - base_err, 0.0))))
    total = sum(s for _, s in scores) or 1.0
    return sorted(((f, s / total) for f, s in scores), key=lambda t: -t[1])


def critical_ratio(cost_per_serving: float, portion_kg: float, shortage_multiplier: float) -> float:
    over = cost_per_serving + portion_kg * config.IMPACT.disposal_cost_per_kg
    under = shortage_multiplier * cost_per_serving
    return under / (under + over)


def round_to_half_pan(servings: float, pan_size: int) -> int:
    half = max(1, pan_size // 2)
    return int(max(1, math.ceil(servings / half)) * half)


@dataclass
class Recommendation:
    date: str
    item_id: int
    name: str
    category: str
    census: int
    expected: float
    low: float
    high: float
    service_level: float
    recommended: int
    pans: float
    drivers: list[dict]


def plan_rows(
    tables: Tables, rows: pd.DataFrame, model: DemandModel, history_before: pd.Timestamp
) -> pd.DataFrame:
    hist = observed_history(tables, before=history_before)
    return build_frame(rows, hist, tables, model.mean_rates)


def recommend(
    model: DemandModel,
    frame: pd.DataFrame,
    items: pd.DataFrame,
    shortage_multiplier: float = config.DEFAULT_SHORTAGE_COST_MULTIPLIER,
    service_level: float | None = None,
    explain: bool = True,
) -> list[Recommendation]:
    info = items.set_index("id")
    with threadpool_limits(limits=1):
        rates = model.predict_rate(frame)
    out: list[Recommendation] = []
    for idx, row in enumerate(frame.itertuples(index=False)):
        real_id = int(getattr(row, "real_item_id", row.item_id))
        popularity = float(getattr(row, "popularity", 1.0))
        item = info.loc[real_id]
        expected = rates[idx] * row.census / 1000.0 * popularity
        q = (
            service_level
            if service_level is not None
            else critical_ratio(item.cost_per_serving, item.portion_kg, shortage_multiplier)
        )
        target = expected * model.ratio_quantile(item.category, q)
        recommended = round_to_half_pan(target, int(item.pan_size))
        drivers = _drivers(model, frame.iloc[[idx]], rates[idx]) if explain else []
        if real_id != int(row.item_id):
            proxy = str(info.loc[int(row.item_id)]["name"])
            drivers = [
                {"factor": f"New dish, forecast from {proxy}", "effect": round(popularity - 1, 3)},
                *drivers[:2],
            ]
        out.append(
            Recommendation(
                date=pd.Timestamp(row.date).date().isoformat(),
                item_id=real_id,
                name=str(item["name"]),
                category=str(item.category),
                census=int(row.census),
                expected=round(float(expected), 1),
                low=round(float(expected * model.ratio_quantile(item.category, 0.1)), 1),
                high=round(float(expected * model.ratio_quantile(item.category, 0.9)), 1),
                service_level=round(float(q), 3),
                recommended=recommended,
                pans=round(recommended / int(item.pan_size), 2),
                drivers=drivers,
            )
        )
    return out


def _drivers(model: DemandModel, row: pd.DataFrame, base_rate: float) -> list[dict]:
    drivers = []
    current = row.iloc[0]
    for feat, (label, reference) in DRIVER_REFERENCES.items():
        if reference is None:
            reference = model.median_competition.get(int(current["item_id"]), current[feat])
        if float(current[feat]) == float(reference):
            continue
        cf = row.copy()
        cf[feat] = reference
        cf_rate = float(model.predict_rate(cf)[0])
        if cf_rate <= 0:
            continue
        effect = base_rate / cf_rate - 1.0
        if abs(effect) >= 0.03:
            detail = label
            if feat == "temp_c":
                detail = f"{'Cold' if current[feat] < reference else 'Warm'} day ({current[feat]:.0f}°C)"
            elif feat == "dow":
                detail = pd.Timestamp(current["date"]).strftime("%A")
            elif feat == "competition":
                detail = "Strong competing dishes" if effect < 0 else "Light competition on the menu"
            drivers.append({"factor": detail, "effect": round(effect, 3)})
    drivers.sort(key=lambda d: -abs(d["effect"]))
    return drivers[:3]
