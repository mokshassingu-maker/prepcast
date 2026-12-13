from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

DATA_DIR = Path(os.environ.get("PREPCAST_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
DB_PATH = Path(os.environ.get("PREPCAST_DB", DATA_DIR / "prepcast.db"))
STATIC_DIR = Path(
    os.environ.get(
        "PREPCAST_STATIC_DIR",
        Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
    )
)

TODAY_OVERRIDE = os.environ.get("PREPCAST_TODAY")

SIM_SEED = int(os.environ.get("PREPCAST_SEED", "7"))
SIM_HISTORY_DAYS = int(os.environ.get("PREPCAST_HISTORY_DAYS", "480"))


@dataclass(frozen=True)
class ImpactFactors:
    kg_per_meal: float = 0.544
    co2e_per_kg_food: float = 2.5
    disposal_cost_per_kg: float = 0.10


IMPACT = ImpactFactors()

DEFAULT_SHORTAGE_COST_MULTIPLIER = 6.0

CALIBRATION_FRACTION = 0.2

KITCHEN_LAT = float(os.environ.get("PREPCAST_KITCHEN_LAT", "44.9740"))
KITCHEN_LON = float(os.environ.get("PREPCAST_KITCHEN_LON", "-93.2277"))

PICKUP_SPEED_KMH = 25.0
VAN_CAPACITY_KG = 180.0
