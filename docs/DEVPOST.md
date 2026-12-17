# Devpost submission text

Paste each section into the matching Devpost field. **Track: Theme: Rethinking Waste.**

---

## Project name
PrepCast

## Tagline (Elevator pitch)
Cook what gets eaten. ML that tells dining halls how much to cook, then routes the leftovers to people, not landfill.

## Theme paragraph: the waste problem and how we'd measure it

PrepCast targets **pre-consumer overproduction in campus dining halls**: food that is cooked and never served because production is planned by rule of thumb ("last few services plus a buffer, rounded up to full pans"), and the edible surplus that then goes in the dumpster instead of to people. Food is the largest single material in US landfills (about 24% of landfilled municipal waste, per the EPA), and the EPA's Wasted Food Scale ranks prevention and then donation as the best fixes, which are exactly the two steps PrepCast automates. To measure it, we would pilot PrepCast in one dining hall for a term and alternate weeks between its plan and the usual rule (an A/B by week). Every service we would log production, weighed leftovers and sell-out times. The primary metric is **kg of food wasted per 100 meals served**, with **fill rate** and **sell-out rate** as guardrails so waste is never cut by under-feeding students. Secondary metrics are **kg donated vs. composted vs. landfilled**, food cost saved, and CO₂e avoided. Our walk-forward backtest on a simulated 2,400-student hall predicts **44% less food waste at an unchanged sell-out rate and a higher fill rate**. We would call a real pilot a success at ≥25% less waste with no drop in fill rate.

## About the project (What it does / How we built it / What's next)

### Inspiration
Walk through a dining hall at closing time and you'll see full hotel pans going into the bin. Kitchens over-produce on purpose, because running out is worse than throwing out, and the buffer they add is a guess. That guess is worst exactly when demand shifts in ways no one can see from last week's numbers: a cold, rainy day, exam week, a home game, a popular dish stealing customers from the others, or the last days before break when students leave early. We wanted to replace the guess with a forecast, and make sure whatever still gets left over feeds someone.

### What it does
PrepCast runs a daily loop that follows the EPA's Wasted Food Scale: **prevent**, then **donate**, then **compost**.

- **Built for first-time users:** a home page explains the problem, the three steps and every term in plain English, each page starts with a numbered step banner, and every number has a "?" tooltip. A **guided tour** button walks a new user through the whole app step by step: it switches pages, highlights each part, and even fills in and saves example leftovers so the map appears.
- **Plan cooking:** For each dish on tomorrow's menu, PrepCast forecasts demand with an 80% range and recommends exactly how much to cook, rounded to half-pans so the line can use it directly. Next to it is what the old rule of thumb would have cooked, plus a plain-English reason for every adjustment ("Cold day +16%", "Strong competing dishes −14%"). Managers can change the weather forecast or the cost of running out and watch the plan update, then print a clean kitchen prep sheet. They can also edit the menu and **create their own dishes**. A new dish is forecast from the existing dish it is most like until it has its own history.
- **Leftovers:** After service, staff log leftovers and tick which were held safely. PrepCast plans a van route to nearby pantries, shelters and community fridges, respecting what each accepts, its capacity and its hours. It shows the route on a real street map, with a one-click "Open directions in Google Maps" link for the driver and a driver's checklist. Kitchens set their own location by ZIP code or city and state, and the map and route follow. Everything else goes to compost, never landfill.
- **Impact:** A walk-forward backtest replays recent weeks as if PrepCast had been running and compares it with the rule of thumb on the same demand: food wasted, fill rate, sell-outs, dollars and CO₂e.
- **Bring your own data:** Upload a CSV of production records, which most dining services can already export, and the model retrains in seconds.

**Results (8-week replay, 509 dish-days):** 44% less food wasted (8.0 t to 4.5 t), fill rate up from 97.8% to 98.5%, sell-outs about the same (12.2% vs 12.6%), and $20.6k of food cost saved. That is about 6,400 meals' worth of food.

### How we built it
- **Backend:** Python, FastAPI, SQLite, pandas, scikit-learn.
- **Model:** a gradient-boosted regressor predicts *servings per 1,000 students on the meal plan* (so it adjusts instantly to headcount) from 18 features: calendar, weather, menu competition and lagged demand.
- **Censored demand:** when a dish sells out, demand is unknown, because sales only show a lower bound. We correct those rows with EM-style refits so the model doesn't learn to under-cook popular dishes.
- **Calibrated uncertainty:** the ratio of actual to predicted on a held-out recent window gives empirical quantiles for any demand level, without training a separate model per quantile.
- **Decision layer:** how much to cook is a **newsvendor problem**. We cook to the demand quantile q* = Cu/(Cu+Co), where Co is the food plus disposal cost of an extra serving and Cu is the cost of a guest missing out.
- **Explainability:** counterfactual "what-if" attributions per forecast, and permutation importance globally.
- **Rescue routing:** greedy, capacity-aware assignment with stop consolidation, then nearest-neighbour routing checked against opening hours.
- **Evaluation:** a walk-forward backtest retrains each week on past data only, so nothing leaks from the future.
- **Frontend:** React and TypeScript (Vite) with Recharts, Leaflet with OpenStreetMap, and hand-written CSS.
- **Shipping:** one Docker image, and 18 automated tests.

### Challenges we ran into
- **Censored demand.** Our first model consistently under-cooked popular dishes, because sell-out days taught it demand was lower than it really was. The EM-style correction fixed it.
- **Making the baseline fair.** Beating a lazy baseline proves nothing. Our rule of thumb compares like with like (weekday vs weekend) and scales to headcount, the way a good kitchen manager would. We report the guardrail metrics next to the headline so less waste can't come from feeding fewer people.
- **No real data in 10 days.** We built a documented simulator with realistic effects. The model never sees its internals, only the logged counts a real kitchen would have, and the CSV import is ready for real records.

### Accomplishments that we're proud of
- 44% less waste with no loss in service, measured honestly with walk-forward evaluation.
- Every forecast explains itself in plain English a chef can act on.
- The whole loop, from forecast to prep sheet to leftover log to donation route to impact, works end to end in one app.

### What we learned
Forecasting is only half the problem. The decision (how much to cook given asymmetric costs) and the evaluation (is it really better, without cheating?) matter just as much. And in food waste, the cheapest kilogram to deal with is the one you never cook.

### What's next for PrepCast
1. Pilot in a real campus dining hall using the A/B protocol above.
2. Live inputs: weather API, registrar and athletics calendars, real-time meal swipes for batch cooking in waves.
3. Post-consumer plate-waste tracking to tune menus.
4. A partner app so recipients confirm capacity and get pickup alerts.
5. Learning across multiple dining halls, so a new site gets good forecasts from day one.

## Built with
python, fastapi, scikit-learn, pandas, numpy, sqlite, react, typescript, vite, recharts, leaflet, openstreetmap, docker

## Links
- Code: `<your GitHub repo URL>`
- Demo video: `<your YouTube/Vimeo URL>`
