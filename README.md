# PrepCast: cook what gets eaten

PrepCast helps college dining halls throw away less food. It tells the kitchen how much of each dish to cook, and after the meal it plans a pickup so leftover food goes to food banks and shelters instead of the trash.

Built for Arbiter Hacks V1, Theme track: Rethinking Waste.

![PrepCast home page](docs/screenshots/home.png)

## Results

We tested PrepCast on a simulated 2,400-student dining hall over 8 weeks and compared it with how kitchens usually plan.

| Over 8 weeks | Usual way | PrepCast |
|---|---|---|
| Food thrown away | 8.0 tonnes | 4.5 tonnes (44% less) |
| Share of cooked food thrown away | 24.1% | 14.8% |
| Students who got the dish they wanted | 97.8% | 98.5% |
| Dishes that ran out before closing | 12.2% | 12.6% (about the same) |
| Cost of the wasted food | $44,767 | $24,111 |

That's about 3.5 tonnes less food in the trash, or roughly 6,400 meals' worth. You can see these numbers live on the app's Impact page.

## Why we built this

We're students at UC Riverside, and we eat at the dining halls almost every day. After most meals we'd see good food getting thrown out. The kitchen isn't doing anything wrong. They just don't know how many students will show up, so they look at the last few days, add some extra "just in case," and round up.

That extra is where the waste comes from. It gets worse when things change in ways the kitchen can't see coming, like a cold or rainy day, exam week, a really popular dish on the menu, or the days before break when students leave early.

Food is the most common thing in US landfills, and the EPA says the best fix is to not make too much in the first place, and the next best is to donate what's left. PrepCast does both.

## What it does

The app has three steps, plus a home page and a guided tour that walk new users through everything. Every number has a "?" you can hover over to see what it means.

1. Plan cooking. For each dish on the menu, PrepCast says how much to make, in pans, so cooks can use it right away. It shows what the kitchen would normally make next to it, and explains why the number changed, like "Cold day, more soup." You can change the weather or how bad it is to run out and watch the plan update. You can also add your own dishes and print a prep sheet for the kitchen.
2. Leftovers. After the meal, staff type in what's left. PrepCast plans a van route to nearby food banks and shelters based on what each one accepts, how much room it has, and when it closes. The route shows up on a real map with a button that opens directions in Google Maps. You can set your kitchen's location with a ZIP code or city. Anything that can't be donated goes to compost.
3. Impact. PrepCast replays the last 8 weeks as if the kitchen had been using it, and shows how much food and money would have been saved and whether students still got fed.

There's also a "How it works" page that shows what affects demand the most and lets you upload your own data.

![Plan cooking](docs/screenshots/plan.png)

![Impact](docs/screenshots/impact.png)

## How it works

Predicting demand. A machine learning model looks at things like how many students are on campus, the day of the week, exams and breaks, the weather, and what else is on the menu that day. It predicts how many servings of each dish people will want.

Handling sold out days. When a dish runs out, we don't know how many more people wanted it. If the model ignored that, it would keep making too little of popular dishes, so it adjusts for those days.

Deciding how much to cook. Running out is usually worse than having a little extra, so PrepCast plans a bit above its prediction on purpose. How much extra depends on how costly each dish is and a "how bad is running out" setting you can change.

Planning the pickup. Leftovers are matched to the closest food bank that accepts that kind of food and has room, then the stops are put in order and checked against opening hours.

Testing it fairly. To get the results above, PrepCast only used information it would have had at the time, week by week, so it never "peeked" at the future. We compared it to a realistic version of how kitchens plan today, not a bad one.

## Project structure

```
frontend/  the website (React, TypeScript, Vite, charts, map)
backend/   the server and model (Python, FastAPI, SQLite, scikit-learn)
  prepcast/
    synth.py     makes the simulated dining hall
    features.py  prepares the data for the model
    forecast.py  predicts demand and decides how much to cook
    backtest.py  replays past weeks to measure results
    routing.py   plans the leftover pickup route
    engine.py    ties everything together
    api.py       the web server
  tests/         20 automated tests
```

## Run it

You'll need Python 3.11 or newer and Node 20 or newer.

```bash
bash run.sh
```

Then open http://127.0.0.1:8000. The first start takes about 30 seconds while it builds the simulated dining hall and trains the model.

To get exactly the numbers in the table above, start it with `PREPCAST_TODAY=2026-12-11`.

Or with Docker:

```bash
docker build -t prepcast . && docker run -p 8000:8000 prepcast
```

To run the tests: `cd backend && python -m pytest`

## Use your own data

On the "How it works" page you can upload a CSV of your kitchen's records:

```csv
date,item,category,prepared,served,ran_out,census
2026-11-02,Vegan Chili,entree,120,96,no,2350
```

Most dining services can already export something like this, so there's no new equipment or extra work besides logging leftovers after each meal.

## How we'd test it for real

We'd run PrepCast in one dining hall for a term, switching every other week between PrepCast and the kitchen's usual way. Each day we'd weigh the leftovers and note when dishes run out. The main thing we'd measure is kilograms of food wasted per 100 meals served, while making sure students still get fed just as well. We'd call it a success if waste drops by at least 25%.

## Things to know

- The data is simulated. We couldn't get real dining hall records in time, so the app creates a realistic fake one. The model only sees the same kind of numbers a real kitchen would record.
- The food banks and shelters on the map are made up. A real version would use the campus's actual partners.
- The route on the map is drawn as straight lines. The Google Maps button gives real directions.

## What's next

1. Try it in a real dining hall, hopefully at UCR.
2. Connect live weather, school calendars and meal swipes.
3. Let food banks confirm pickups from their phones.
4. Track what students leave on their plates to improve menus.
5. Share what it learns across many dining halls.

## License

MIT
