from prepcast.routing import Lot, Recipient, plan_rescue


def recipient(id, name, kind, x, y, accepts, cap, open_h=0, close_h=24):
    return Recipient(id, name, kind, x, y, set(accepts.split(",")), cap, open_h, close_h)


def test_donatable_food_goes_to_people_and_rest_to_compost():
    recipients = [
        recipient(1, "Near Pantry", "pantry", 1, 0, "cold", 10),
        recipient(2, "Far Shelter", "shelter", 6, 0, "cold,ambient", 100),
        recipient(3, "Compost", "compost", 3, 3, "compost", 1000),
    ]
    lots = [
        Lot(1, "Curry", 60, 0.3, "cold", donatable=True),
        Lot(2, "Salad", 20, 0.2, "cold", donatable=False),
    ]
    plan = plan_rescue(lots, recipients)
    assert plan["totals"]["donated_kg"] == 18.0
    assert plan["totals"]["composted_kg"] == 4.0
    assert [s["name"] for s in plan["stops"]] == ["Far Shelter"]


def test_lot_splits_when_no_single_partner_has_room():
    recipients = [
        recipient(1, "Near Pantry", "pantry", 1, 0, "cold", 10),
        recipient(2, "Far Shelter", "shelter", 6, 0, "cold", 12),
    ]
    plan = plan_rescue([Lot(1, "Curry", 60, 0.3, "cold", donatable=True)], recipients)
    assert plan["totals"]["donated_kg"] == 18.0
    assert [s["name"] for s in plan["stops"]] == ["Near Pantry", "Far Shelter"]
    assert all(s["kg"] >= 2 for s in plan["stops"])


def test_closed_recipient_is_not_used():
    recipients = [
        recipient(1, "Closed Early", "pantry", 1, 0, "cold", 100, 8, 12),
        recipient(2, "Compost", "compost", 3, 3, "compost", 1000),
    ]
    plan = plan_rescue([Lot(1, "Curry", 10, 0.3, "cold", True)], recipients, ready_hour=14.5)
    assert plan["stops"] == []
    assert plan["totals"]["composted_kg"] == 3.0


def test_respects_acceptance():
    recipients = [recipient(1, "Cold only", "fridge", 1, 1, "cold", 50)]
    plan = plan_rescue([Lot(1, "Cookies", 50, 0.06, "ambient", True)], recipients)
    assert plan["stops"] == []
    assert plan["totals"]["landfill_kg"] == 3.0
