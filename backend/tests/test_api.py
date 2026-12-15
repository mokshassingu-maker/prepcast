from conftest import TODAY


def test_overview(client):
    r = client.get("/api/overview")
    assert r.status_code == 200
    body = r.json()
    assert body["today"] == TODAY.isoformat()
    assert body["items"] >= 10


def test_plan_endpoint(client):
    r = client.get("/api/plan", params={"date": TODAY.isoformat()})
    assert r.status_code == 200
    body = r.json()
    assert body["totals"]["recommended_servings"] > 0
    assert all("drivers" in i for i in body["items"])


def test_plan_unknown_date_is_404(client):
    assert client.get("/api/plan", params={"date": "1999-01-01"}).status_code == 404


def test_closeout_validation(client):
    r = client.post(
        "/api/closeout",
        json={"date": TODAY.isoformat(), "entries": [{"item_id": 1, "prepared": 10, "leftover": 20}]},
    )
    assert r.status_code == 400


def test_closeout_routes_surplus(client):
    plan = client.get("/api/plan", params={"date": TODAY.isoformat()}).json()
    entries = [
        {
            "item_id": i["item_id"],
            "prepared": i["recommended"],
            "leftover": i["recommended"] // 10,
            "donatable": True,
        }
        for i in plan["items"]
    ]
    r = client.post("/api/closeout", json={"date": TODAY.isoformat(), "entries": entries})
    assert r.status_code == 200
    rescue = r.json()
    assert rescue["totals"]["donated_kg"] > 0
    assert client.get("/api/rescues").json()[0]["date"] == TODAY.isoformat()


def test_import_csv(client):
    csv = "date,item,category,prepared,served,ran_out\n2026-12-11,Vegan Chili,entree,40,32,no\n"
    r = client.post("/api/import", files={"file": ("log.csv", csv, "text/csv")})
    assert r.status_code == 200, r.text
    assert r.json() == {"rows": 1, "new_items": 1}
    bad = client.post("/api/import", files={"file": ("bad.csv", "foo,bar\n1,2\n", "text/csv")})
    assert bad.status_code == 400


def test_custom_dish_is_forecast_from_similar_dish(client):
    day = "2026-12-14"
    plan = client.get("/api/plan", params={"date": day}).json()
    assert plan["editable"]
    proxy = plan["items"][0]
    r = client.post(
        "/api/items",
        json={
            "name": "Spicy Tofu Ramen",
            "category": proxy["category"],
            "portion_kg": 0.35,
            "cost_per_serving": 1.8,
            "pan_size": 30,
            "hold": "hot",
            "similar_to": proxy["item_id"],
            "popularity": 0.5,
        },
    )
    assert r.status_code == 201, r.text
    new_id = r.json()["id"]
    assert client.post("/api/menu", json={"date": day, "item_id": new_id}).status_code == 204
    after = client.get("/api/plan", params={"date": day}).json()
    new = next(i for i in after["items"] if i["item_id"] == new_id)
    same = next(i for i in after["items"] if i["item_id"] == proxy["item_id"])
    assert new["is_new"]
    assert new["drivers"][0]["factor"].startswith("New dish")
    assert abs(new["expected"] - same["expected"] * 0.5) < 0.05 * same["expected"] + 1
    assert client.delete("/api/menu", params={"date": day, "item_id": new_id}).status_code == 204
    assert all(i["item_id"] != new_id for i in client.get("/api/plan", params={"date": day}).json()["items"])


def test_menu_edits_rejected_for_past_days(client):
    assert client.post("/api/menu", json={"date": "2026-11-01", "item_id": 1}).status_code == 400


def test_kitchen_log_lists_logged_days(client):
    plan = client.get("/api/plan", params={"date": "2026-12-11"}).json()
    entries = [
        {"item_id": i["item_id"], "prepared": i["recommended"], "leftover": 3, "donatable": True}
        for i in plan["items"]
    ]
    assert client.post("/api/closeout", json={"date": "2026-12-11", "entries": entries}).status_code == 200
    log = client.get("/api/log").json()
    assert {r["date"] for r in log} >= {"2026-12-11"}
    assert all(r["leftover"] == 3 for r in log if r["date"] == "2026-12-11")


def test_location_moves_the_map(client):
    r = client.put("/api/location", json={"lat": 40.7128, "lon": -74.006, "label": "New York, NY"})
    assert r.status_code == 200
    assert client.get("/api/overview").json()["location"]["label"] == "New York, NY"
    plan = client.get("/api/plan", params={"date": "2026-12-11"}).json()
    entries = [
        {"item_id": i["item_id"], "prepared": i["recommended"], "leftover": 5, "donatable": True}
        for i in plan["items"]
    ]
    rescue = client.post("/api/closeout", json={"date": "2026-12-11", "entries": entries}).json()
    assert abs(rescue["kitchen"]["lat"] - 40.7128) < 1e-6
    assert all(abs(r["lat"] - 40.7128) < 0.2 for r in rescue["recipients"])
    assert client.put("/api/location", json={"lat": 200, "lon": 0}).status_code == 422
    client.put("/api/location", json={"lat": 30.2672, "lon": -97.7431, "label": "Austin, TX"})
    moved = client.post("/api/rescues/2026-12-11/replan").json()
    assert abs(moved["kitchen"]["lat"] - 30.2672) < 1e-6
    assert moved["totals"] == rescue["totals"]
