# Scenario guide

Civis ships three scenarios, one per mapped region. **The streets and buildings are real
(OpenStreetMap). Every scenario value is hypothetical:** traffic demand, pollution, rainfall,
drainage, energy, residents' mood, events, budgets and targets are gameplay assumptions chosen
for balance, not measurements of these places. Each scenario carries these notes in
`assumptionNotes`, and the UI should show them.

Definitions: `packages/engine/src/scenarios/default-scenarios.ts`. Types: `scenarios/types.ts`.

## 1. The scenarios

### Clean Air: Gulberg / Liberty Market (`clean-air`, region `gulberg-liberty`, 1.2 km)

A hypothetical smog challenge around Liberty Market. Traffic is the main local pollution
source and there is little mapped open space.

| | Beginner | Standard | Expert |
|---|---|---|---|
| Starting budget / income per turn | 4 500 / 900 | 4 500 / 900 | 5 500 / 900 |
| Turns | 14 | 12 | 10 |
| Air quality ≥ (required) | 46 | 50 | 50 |
| Mobility ≥ (required) | 56 | 60 | 62 |
| Renewable-energy items (required) | 1 | 1 | 2 |
| Construction spending ≤ (required) | 18 000 | 15 000 | 12 500 |
| Bonus: sustainability ≥ | 40 | 45 | 50 |

Assumptions: 5 200 peak car trips/h, v/c 1.15, transit 600 pax/h, background pollution 40,
traffic pollution 28, storm 50 mm, drainage 24 mm, 3 hotspots, accessibility 40, energy
900 MWh, renewables 20 MWh, materials 0.3, mood −2. Events: smog episode (25%, from turn 2:
+6 pollution, −3 mood), shopping festival (15%, from turn 3: demand ×1.08, +1 mood).

### Floodproof: Lakshmi Chowk (`floodproof`, region `lakshmi-chowk`, 1 km)

A hypothetical monsoon challenge in dense older streets. **No drains, canals or water bodies
are mapped here**, so all flooding is simulated from rain falling on mapped surfaces, at
simulated hotspots where mapped buildings and roads are densest.

| | Beginner | Standard | Expert |
|---|---|---|---|
| Starting budget / income per turn | 3 000 / 650 | 3 000 / 650 | 4 000 / 650 |
| Turns | 14 | 12 | 10 |
| Flood resilience ≥ (required) | 60 | 65 | 70 |
| Worst hotspot exposure ≤ (required) | 45% | 35% | 30% |
| Satisfaction ≥ (required) | 46 | 48 | 50 |
| Water-management items (required) | 2 | 3 | 4 |
| Bonus: green items (pocket park, urban park, green roof) | 1 | 2 | 2 |

Assumptions: 4 200 trips/h, v/c 1.1, transit 1 400 pax/h, pollution 32 + 18, storm 90 mm,
drainage 18 mm, 4 hotspots, accessibility 35, energy 500 MWh, renewables 10 MWh, mood −4.
Events: monsoon downpour (30%, from turn 2: storm ×1.25, −2 mood), blocked drains (20%, from
turn 2: costs 150 PC, −1 mood).

### Gridlock: Kalma Chowk (`gridlock`, region `kalma-chowk`, 1.5 km)

A hypothetical congestion challenge on the real, grade-separated road network around Kalma
Chowk. Flyovers and underpasses do not connect to the streets they cross, so proposed links
join only at-grade streets.

| | Beginner | Standard | Expert |
|---|---|---|---|
| Starting budget / income per turn | 2 000 / 500 | 2 000 / 500 | 2 500 / 500 |
| Turns | 14 | 12 | 10 |
| Mobility ≥ (required) | 60 | 65 | 68 |
| Air quality ≥ (required) | 47 | 49 | 51 |
| Workshop-designed transport items (required) | 1 | 1 | 1 |
| Construction spending ≤ (required) | 12 000 | 10 000 | 8 500 |
| Bonus: accessibility ≥ | 48 | 52 | 55 |

Assumptions: 7 800 trips/h, v/c 1.55, transit 1 800 pax/h, pollution 30 + 26, storm 55 mm,
drainage 26 mm, 3 hotspots, accessibility 38, energy 700 MWh, renewables 15 MWh, mood −5.
Events: utility road works (20%, from turn 2: demand ×1.06, +1 pollution, −2 mood), match day
(15%, from turn 3: demand ×1.1, +1 mood).

### Baselines on the bundled map

| Region | Air | Mobility | Sustainability | Flood | Accessibility | Satisfaction |
|---|---|---|---|---|---|---|
| Gulberg (Clean Air) | 34.7 | 62.1 | 25.3 | 83.2 | 40 | 47.1 |
| Lakshmi (Floodproof) | 52.9 | 78.5 | 26.1 | 38.4 | 35 | 42.2 |
| Kalma (Gridlock) | 45.6 | 48.8 | 25.1 | 87.7 | 38 | 44 |

## 2. Rules shared by every scenario

- **Difficulty** (`DIFFICULTY_SETTINGS`): beginner = maintenance ×0.75, income ×1.2, events
  ×0.5; standard = ×1 throughout; expert = maintenance ×1.25, income ×0.85, events ×1.3.
  Targets, budgets and turn limits are set per difficulty in each scenario.
- **Completion:** when every *required* objective is met at the end of a turn. Bonus
  objectives only add score.
- **Failure:** when a required objective can no longer be met (construction spending above the
  limit), or when the last turn ends without completion.
- Income is paid at the end of each turn and scales with satisfaction (×0.85–1.15).
- The default seed is derived from the scenario and difficulty, so a new game is reproducible.
  Pass `seed` to `createGame` for variety.

## 3. Balance evidence

`packages/engine/tests/integration/scenarios.test.ts` plays every scenario at every difficulty
through the public API, as a careful player would. It builds a fixed priority plan,
saves up when the next item is unaffordable, never exceeds the spending limit, and stops
building once the required targets are met. It asserts that each game completes with a
non-negative balance and an improved focus metric. A second test repeats this for five seeds
(1, 2, 3, 42, 2026), so completion does not depend on one lucky sequence of events.

Results on the bundled data (default seeds):

| Scenario | Difficulty | Completed at turn | Spent (PC) | Main change |
|---|---|---|---|---|
| Clean Air | beginner | 5 / 14 | 7 828 | air 34.7 → 49.3 |
| Clean Air | standard | 9 / 12 | 11 022 | air 34.7 → 51.6 |
| Clean Air | expert | 7 / 10 | 9 285 | air 34.7 → 50.4 |
| Floodproof | beginner | 4 / 14 | 4 811 | flood 38.4 → 75.9 |
| Floodproof | standard | 5 / 12 | 5 148 | flood 38.4 → 78.7 |
| Floodproof | expert | 7 / 10 | 6 493 | flood 38.4 → 89.5 |
| Gridlock | beginner | 3 / 14 | 2 638 | mobility 48.8 → 62.1 |
| Gridlock | standard | 5 / 12 | 3 565 | mobility 48.8 → 65.5 |
| Gridlock | expert | 8 / 10 | 5 041 | mobility 48.8 → 71.7 |

Across the five extra seeds, completion took 3–10 turns. The starting budget covers only part
of a winning plan, so players must use income over several turns, and maintenance and events
matter more on expert. These are results for one scripted strategy; real players will find
others.

## 4. Adding or changing a scenario

1. Write a `ScenarioDefinition` (see the three defaults). Use an existing region, or prepare a
   new one (see [geographic-data.md](geographic-data.md)) and generate its sites with
   `npx tsx scripts/design-sites.ts`.
2. Keep every assumption hypothetical and say so in `assumptionNotes`. Never describe a
   simulated hazard as a real one.
3. Objective condition types: `metric-at-least`, `max-expenditure`, `build-count`
   (by categories or definition ids), `workshop-built` (optionally by category),
   `hotspot-exposure-at-most`, and `all` (every child must hold). Each value is set per
   difficulty.
4. Events: `{ id, label, description, probability, fromTurn, durationTurns, cost,
   backgroundPollutionDelta, demandMultiplier, stormMultiplier, satisfactionDelta }`.
5. `availableItems` restricts the catalog (`'all'` or a list of ids). `scoreWeights` weights
   the final metrics in the score.
6. Add a scripted plan for it to `scenarios.test.ts` and run the tests. A scenario is ready
   when it completes at every difficulty and for every seed in the test, and takes several
   turns.
7. Pass custom scenarios with `new CivisEngine({ …, scenarios: [...DEFAULT_SCENARIOS, mine] })`.
