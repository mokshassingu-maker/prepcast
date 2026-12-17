# PrepCast: cook what gets eaten

**PrepCast stops food waste before it happens.** It tells a campus dining hall how much of each dish to cook tomorrow, and after service it routes the safe leftovers to food pantries and shelters instead of the dumpster.

> Arbiter Hacks V1 · **Theme track: Rethinking Waste**

![PrepCast home page](docs/screenshots/home.png)

| In a walk-forward replay of 8 weeks (509 dish-days) | Rule of thumb | PrepCast |
|---|---|---|
| Food wasted | 8.0 t | **4.5 t (−44%)** |
| Share of cooked food wasted | 24.1% | **14.8%** |
| Share of demand served (fill rate) | 97.8% | **98.5%** |
| Dishes that sold out before close | 12.2% | 12.6% (about the same) |
| Food cost of waste | $44,767 | **$24,111** |

That works out to about **3.5 t less food in the bin in 8 weeks**: roughly 6,400 meals' worth of food and 8.8 t CO₂e. All numbers come from the simulated dining hall described below, and the app reproduces them live on its Impact page.

---

## The problem

Food is the most common material in US landfills, at about 24% of municipal solid waste landfilled, and landfilled food causes an estimated 58% of the methane that escapes from municipal landfills ([EPA](https://epa.gov/land-research/quantifying-methane-emissions-landfilled-food-waste)). The EPA's [Wasted Food Scale](https://epa.gov/sustainable-management-food/sustainable-management-food-basics) ranks **prevention** first, then **donation**, with composting and disposal at the bottom.

Campus dining halls are a good place to start, because they cook in bulk every day for a population whose size they already know. Most still plan production by rule of thumb: *"look at what we served the last few times, add a buffer, and round up to full pans."* That buffer is the waste. It is largest exactly when demand changes in ways the rule can't see coming: rain, a cold snap, exam week, a home game, a crowd-favorite dish that pulls people away from the others, or the days before break when students go home early.

## What it does

PrepCast covers the top two rungs of the Wasted Food Scale, in one daily loop. It is built so that someone who has never seen it can follow along: a **home page** explains the problem, the three steps and every term in plain English ("rule of thumb", "fill rate", "likely range", …), each page opens with a numbered step banner, and every column has a **?** tooltip.

1. **Plan cooking (prevent).** For each dish on tomorrow's menu, PrepCast forecasts demand with a calibrated range and recommends an amount to cook, rounded to half-pans so the line can use it as-is. It shows what the old rule of thumb would have cooked, and why the forecast moved (for example "Cold day +16%" or "Strong competing dishes −14%"). A manager can change the weather forecast or the cost of running out and see the plan update. The plan prints as a clean kitchen prep sheet with dish photos and a "Done" tick box per dish. **Kitchens can edit the menu and create their own dishes.** A new dish has no history, so PrepCast forecasts it from the existing dish it is most like, scaled by how popular the kitchen expects it to be ("a bit more popular than Chicken Noodle Soup"). Once it has been served a few times, it switches to the new dish's own data.
2. **Leftovers (donate, then compost).** After service, staff log leftovers and mark which were held safely (a "Fill in example leftovers" button helps first-time visitors). PrepCast builds a van route that takes donatable food to nearby recipients, respecting what each accepts, its capacity and its opening hours. It draws the route on a **real street map** (OpenStreetMap via Leaflet, no API key needed), offers a one-click **"Open directions in Google Maps"** link for the driver, and produces a driver's checklist. The kitchen location can be set by ZIP code, "City, State" or "Use my location", and the map and route move there. Everything else goes to compost, so landfill is the last resort.
3. **Impact (measure).** A walk-forward backtest replays recent weeks as if PrepCast had been running and scores it against the rule of thumb on the same demand: food wasted, fill rate, sell-outs, cost and emissions. Logged close-outs show where the surplus went, and a "Your kitchen log" table lists every dish you have logged, including your own dishes.

New here? Press **▶ Guided tour** in the top bar or on the home page. It switches pages for you, highlights each part and explains it in plain English.
4. **How it works.** Shows the model's accuracy, what drives demand, and a CSV import so a real kitchen can load its own production records.

![Plan cooking](docs/screenshots/plan.png)

![Impact](docs/screenshots/impact.png)

## How it works

### Forecasting demand (`backend/prepcast/forecast.py`, `features.py`)

- **Rate, not count.** The model predicts *servings per 1,000 students on the meal plan*. Headcount is known in advance, so the forecast adjusts as soon as campus empties.
- **Gradient-boosted trees** (scikit-learn `HistGradientBoostingRegressor`) on 18 features: dish, day of week, week of term, exam week, game day, the days before a break, temperature, rain, menu size, **menu competition** (how strong the other dishes in the same category are that day) and lagged demand for the dish.
- **Sell-outs are censored data.** When a dish runs out, `served` is only a lower bound on demand. Training naively on it teaches a model to under-cook popular dishes. PrepCast refits and raises the censored rows to the model's estimate (EM-style passes) before the final fit.
- **Calibrated uncertainty.** A model trained without the newest 20% of history predicts that period. The distribution of actual/predicted gives empirical quantiles, so any demand level (P10, P80, …) is available without training one model per quantile.
- **Explanations.** Each forecast is explained counterfactually: PrepCast sets one factor back to a typical value (no rain, 15 °C, a Wednesday, typical competition) and reports how much the forecast moves. Global drivers come from permutation importance on held-out days.

### Deciding how much to cook: a newsvendor problem

Cooking one serving too many costs its food plus disposal (*Cₒ*). Cooking one too few costs a substitute meal and an unhappy guest (*Cᵤ*). Expected cost is lowest when you cook to the demand quantile

```
q* = Cᵤ / (Cᵤ + Cₒ)
```

PrepCast computes `q*` per dish from its food cost and portion weight, and from a "cost of running out" setting (default 6× food cost, about the 86th percentile). The Impact page lets you move that setting and watch the waste/sell-out trade-off: at 7× PrepCast still wastes 39% less than the rule of thumb **and** sells out less often (11.6% vs 12.2%).

### Rescue routing (`backend/prepcast/routing.py`)

Lots are placed largest first, each with the nearest recipient that accepts that kind of food, has room and can be reached before closing. A new stop carries a distance penalty, so loads consolidate. Small leftover pieces aren't split off, because a stop has to be worth making. Stops are ordered nearest-neighbour from the kitchen and their arrival times are checked against opening hours. Food that can't be placed goes to compost, and to landfill only if compost capacity runs out. The input is small (a few lots and a handful of recipients), so the code favours clarity over a full vehicle-routing solver.

### Honest evaluation (`backend/prepcast/backtest.py`)

For each of the last N weeks the model is **retrained only on data from before that week**, then plans each day with only what was known that morning. Both strategies are scored against the same demand. The baseline is a fair rule of thumb, not a straw man: the last three services on the same kind of day (weekday or weekend), **scaled to today's headcount**, plus 25%, rounded up to full pans.

### Architecture

```
frontend/  React + TypeScript (Vite), Recharts, Leaflet, no UI framework
backend/   FastAPI · SQLite · pandas · scikit-learn
  prepcast/
    synth.py     simulated dining hall (calendar, weather, menus, demand, staff prep)
    features.py  feature engineering shared by training, backtest and planning
    forecast.py  model, censoring fix, calibration, newsvendor, explanations
    backtest.py  walk-forward evaluation
    routing.py   surplus rescue planner
    engine.py    app state: caching, background training, close-out, CSV import
    api.py       HTTP API, also serves the built UI
  tests/         20 tests: model accuracy, plan behaviour, custom dishes, kitchen log, location, routing rules, API, backtest
```

Training runs on a background thread and takes a few seconds. Backtests are cached on disk and keyed by a fingerprint of the data, so the dashboard opens instantly after the first run. One process and one SQLite file mean a dining office can run it on the laptop it already has.

## Run it

**Docker (one command):**

```bash
docker build -t prepcast . && docker run -p 8000:8000 prepcast
# open http://localhost:8000
```

**Locally** (Python 3.11+, Node 20+):

```bash
./run.sh            # creates a venv, installs, builds the UI, serves on :8000
```

or by hand:

```bash
cd backend && pip install -r requirements-dev.txt
(cd ../frontend && npm ci && npm run build)
uvicorn prepcast.api:app --port 8000
```

On first start PrepCast generates the simulated dining hall (about 16 months of history), trains the model and runs the default 8-week backtest, which takes 20–40 seconds. Set `PREPCAST_TODAY=2026-12-11` for exactly the numbers above. Without it, the simulation is anchored to the real date and results shift slightly.

**Tests:** `cd backend && python -m pytest` (20 tests, about 15 s).

**Frontend dev server:** `cd frontend && npm run dev` (proxies `/api` to `:8000`).

### Use your own data

Upload a CSV on the *How it works* page (or `POST /api/import`):

```csv
date,item,category,prepared,served,ran_out,census
2026-11-02,Vegan Chili,entree,120,96,no,2350
```

Most dining services already export production records like these from their menu-management software, so getting started needs no new hardware and no new data entry beyond the daily leftover log.

## Feasibility

- **No new hardware.** Inputs are numbers kitchens already track: production counts, headcount, the academic calendar and a weather forecast.
- **Fits the existing workflow.** The output is a printed prep sheet in pans, and the close-out log takes about two minutes after service.
- **Donation is legally protected in the US.** The Bill Emerson Good Samaritan Food Donation Act shields good-faith donors, and campus food-recovery programs already run on this model. PrepCast handles the logistics.
- **Cheap to run.** One container, a SQLite file and CPU-only ML. Retraining takes seconds.

## Measuring whether it worked (Theme track)

**The specific problem:** pre-consumer overproduction in campus dining halls, meaning food that is cooked and never served because production is planned by rule of thumb, plus the edible surplus that ends up in the dumpster instead of reaching people. **How we would measure it:** run PrepCast in one dining hall for a term, and alternate weeks between its plan and the usual rule (an A/B by week). Log production, leftovers (weighed in kg) and sell-out times every day. The primary metric is **kg of food wasted per 100 meals served**, with **fill rate** and **sell-out rate** as guardrails, so waste can't be cut by simply under-feeding students. Secondary metrics are **kg donated vs. composted vs. landfilled** (from the close-out log and receipts from the recipients), food cost saved, and kg CO₂e avoided. The backtest on simulated data predicts about 44% less waste at an unchanged sell-out rate. A pilot would be judged a success at ≥25% less waste with no drop in fill rate.

## Assumptions and limitations

- **The demo data is simulated.** We had no access to a real dining hall's records during the hackathon, so `synth.py` generates a realistic, reproducible one. Its effects (headcount, weather, exams, game days, break departures and menu cannibalization) are documented in the code. The model never sees the simulator's internals: it learns only from logged `prepared`/`served` counts, exactly as it would from real data. The backtest scores against the simulator's true demand. With real logs it falls back to `served`, which is a lower bound on sell-out days.
- Impact factors are configurable in `config.py`: 0.544 kg per meal (Feeding America's 1.2 lb), 2.5 kg CO₂e per kg of food wasted (a conservative lifecycle figure from the commonly cited 2–4 range), and $0.10/kg disposal. Annual figures assume a 32-week academic year.
- Recipients are fictional. They are stored as km offsets from the kitchen and placed on the map around the kitchen location (Minneapolis by default; change it in the app by ZIP or city, or set `PREPCAST_KITCHEN_LAT` / `PREPCAST_KITCHEN_LON`). Location search uses the free Zippopotam.us and OpenStreetMap Nominatim services from the browser. The route on the map is drawn as straight lines; the Google Maps button gives real turn-by-turn directions. A real deployment would load the campus's partner list and use road travel times.

## What's next

1. **Pilot with a real dining hall** using the A/B protocol above, starting from its production-record exports.
2. **Live inputs:** weather API, the registrar's calendar and athletics schedules, and meal-swipe counts in real time for intraday batch cooking (cook to the forecast in waves, not all at once).
3. **Plate-waste tracking:** add post-consumer waste bins with a scale, so menus can be tuned towards dishes people actually finish.
4. **Partner app:** let recipients confirm capacity each afternoon and receive pickup notices automatically.
5. **Multi-site:** pool learning across dining halls, with the item as a shared embedding, so a new hall gets good forecasts from day one.

## Acknowledgements

Built with help from Claude, an AI coding assistant, for code, testing and writing.

## License

MIT
