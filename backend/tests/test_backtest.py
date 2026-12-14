from prepcast.backtest import run_backtest


def test_backtest_beats_rule_of_thumb(engine):
    result = run_backtest(engine.tables(), weeks=3)
    assert result["dish_days"] > 0
    assert result["prepcast"]["waste_kg"] < result["baseline"]["waste_kg"]
    assert result["prepcast"]["fill_rate"] >= result["baseline"]["fill_rate"] - 0.02
    assert len(result["daily"]) == 21
