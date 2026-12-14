import numpy as np
import pandas as pd

from prepcast.forecast import critical_ratio, round_to_half_pan


def test_critical_ratio_balances_costs():
    q = critical_ratio(cost_per_serving=1.0, portion_kg=0.0, shortage_multiplier=2.0)
    assert abs(q - 2 / 3) < 1e-9
    assert critical_ratio(1.0, 0.3, 4.0) > critical_ratio(1.0, 0.3, 2.0)


def test_round_to_half_pan():
    assert round_to_half_pan(31, 30) == 45
    assert round_to_half_pan(15, 30) == 15
    assert round_to_half_pan(0, 30) == 15


def test_model_is_reasonably_accurate(engine):
    model = engine.model()
    assert model.calibration_mape < 0.25
    assert 0.9 < np.median(model.global_ratios) < 1.1


def test_plan_adapts_to_headcount(engine):
    days = engine.upcoming_days(14)
    plan = engine.plan(pd.Timestamp(days[0]["date"]).date())
    assert plan["items"], "menu should not be empty"
    for item in plan["items"]:
        assert item["low"] <= item["expected"] <= item["high"]
        assert item["recommended"] % max(1, item["pan_size"] // 2) == 0


def test_weather_override_moves_soup(engine):
    days = engine.upcoming_days(14)
    for d in days:
        day = pd.Timestamp(d["date"]).date()
        plan = engine.plan(day)
        soups = [i for i in plan["items"] if i["category"] == "soup"]
        if soups:
            cold = engine.plan(day, temp_c=-2)["items"]
            warm = engine.plan(day, temp_c=28)["items"]
            cold_soup = next(i for i in cold if i["category"] == "soup")
            warm_soup = next(i for i in warm if i["category"] == "soup")
            assert cold_soup["expected"] > warm_soup["expected"]
            return
    raise AssertionError("no soup on the upcoming menu")
