# Demo video script (target 2:45, hard limit 3:00)

**Before recording**
1. Start fresh, with the same numbers as the README:
   `rm -rf backend/data && source .venv/bin/activate && cd backend && PREPCAST_TODAY=2026-12-11 uvicorn prepcast.api:app --port 8000`
2. Open http://localhost:8000 and wait about 30 s, until the home page shows the "last 8 weeks" numbers. Click through every tab once so everything is warm, then go back to **Home**.
3. Browser at 1440×900 and 110% zoom, bookmarks bar hidden. Record with QuickTime (File → New Screen Recording) or Loom, with the mic on.

The exact percentages on screen can move by a point after the model retrains. Read them off the screen rather than memorizing them. Bracketed lines are what to do on screen; quoted lines are what to say.

---

### 0:00–0:20 · Home: the problem
[Home page. Point at the headline, then the three numbers in the card on the right.]

> "Dining halls cook extra just in case, and a lot of it goes in the trash. Food is the number-one thing in US landfills. PrepCast fixes that in three steps: cook the right amount, get leftovers to people, and prove it worked. Replayed over the last eight weeks, it cut food waste by 44%, and more students got the dish they wanted."

[Scroll down briefly past the 3 steps and the "Key terms" section.]

> "Everything is explained in plain English right here, like what the 'rule of thumb' is: how most kitchens decide today, using the last three meals plus 25% extra."

### 0:20–1:10 · Step 1: Plan cooking (prevent)
[Click **1 Plan cooking** in the top bar. (Tip: the **▶ Start the guided tour** button on Home walks through all of this by itself, which is handy for practice runs, but for the video drive it yourself so the pacing matches your voice.) Saturday Dec 12 is selected. Point at the four stat cards, then the table.]

> "Step one: before cooking. For each dish, PrepCast predicts how many students will want it and tells the cooks exactly how much to make, in pans. The orange outline is what the kitchen would usually cook, and the green block is PrepCast."

[Hover the chips in the "Why it changed" column on Tomato Basil Soup and Lemon Herb Salmon.]

> "And it explains every number. It's freezing, so soup goes up. Salmon goes down because a crowd favorite, chicken tikka, is on the menu too."

[Drag the weather slider to about 28 °C. Soup drops and salad rises.]

> "Change the weather and the plan changes."

[Scroll to **Change this day's menu** → **+ Create your own dish**. Type "Spicy Tofu Ramen", pick "Chicken Noodle Soup" as most like, choose "A bit more popular", then click **Add to this menu**. Point at the new row with the "new" tag.]

> "Kitchens can add their own dishes. A brand-new dish has no history, so PrepCast starts from the closest dish it knows, and learns the real numbers after a few days."

### 1:10–1:45 · Step 2: Leftovers (donate, then compost)
[Click **2 Leftovers**. Click **Fill in example leftovers**, then **Save leftovers & plan pickup**. Scroll to the map.]

> "Step two: after the meal, staff type in what's left and tick what's safe to donate. PrepCast plans one van trip to local pantries and shelters, based on what each one accepts, how much room it has and when it closes."

[Hover a numbered pin, then point at the **Open directions in Google Maps** button and the Landfill card showing 0 kg.]

> "Here's the route on a real map. The driver gets a checklist and one-tap Google Maps directions. Safe food goes to people, the rest to compost, and nothing to landfill."

### 1:45–2:25 · Step 3: Impact (proof)
[Click **3 Impact**. Point at the summary sentence, then the chart.]

> "Step three: does it actually work? We replayed the last eight weeks. Each week PrepCast only saw data from before that week, with no peeking, and we compared it with what the kitchen really cooked. It threw away 44% less food: three and a half tonnes, and about twenty thousand dollars."

[Point at the "Did students still get fed?" table.]

> "And it didn't do that by starving students. More of them got the dish they wanted."

[Drag the "How bad is running out?" slider one step right. The first time, the replay takes about 20 s, so you can cut that wait in editing.]

> "The kitchen controls the trade-off. Slide toward 'never run out', and PrepCast runs out less than the usual rule while still cutting waste by more than a third."

### 2:25–2:45 · How it works and why it can ship
[Click **How it works**.]

> "Under the hood it's a gradient-boosted model that learns from headcount, the calendar, the weather and the menu. It corrects for days a dish sold out, and picks the amount to cook using the newsvendor model from operations research. It runs on records kitchens already have: upload a CSV and it retrains in seconds. One Docker container, no new hardware. PrepCast: cook what gets eaten."

[End card: PrepCast · Cook what gets eaten · GitHub URL]

---

**Checklist:** under 3:00 · say "Theme track: Rethinking Waste" in the Devpost text · show it working live, not slides · upload to YouTube as *Unlisted* or *Public* (not Private) · paste the link into Devpost.
