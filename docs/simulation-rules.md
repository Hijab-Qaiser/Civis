# Simulation rules

Civis uses simple, deterministic and explainable rules. They are **educational gameplay
models, not engineering or environmental models**. No metric is a measurement, and the
coefficients are tuning values chosen for clear trade-offs, not empirical results. Every
metric is labelled `simulated` and every result carries `SIMULATION_DISCLAIMER`.

- Code: `packages/engine/src/simulation/` (`metrics.ts`, `spatial.ts`, `network.ts`).
- Constants: `DEFAULT_SIMULATION_RULES` in `simulation/rules.ts`. Pass other rules to
  `computeSimulation({ …, rules })` to experiment.
- Scenario baselines (trip demand, pollution, rainfall and so on): `assumptions` in each
  scenario (see [scenarios.md](scenarios.md)).

Two helpers appear throughout:

- `saturate(x, k) = 1 − e^(−x/k)` for x > 0, otherwise 0. This gives diminishing returns: it
  reaches 63% at x = k and 95% at x = 3k.
- `clamp(x)` keeps a value within 0–100.

Metrics are published rounded to one decimal place.

## 1. What the real map contributes

| Input | Source | Used for |
|---|---|---|
| Building footprints and (mapped or estimated) heights | OSM | Activity (floor area), impervious surface, flood hotspots, collisions |
| Road geometry, class, width (often estimated), lanes, bridges and tunnels | OSM | Lane-km capacity, impervious surface, retrofit targets and lengths, road access |
| Road topology (shared OSM nodes only) | OSM | Network circuity and the value of proposed links |
| Green areas, land use, POIs | OSM | Baseline green cover, restricted areas, activity, facility retrofits |
| Gateways (where roads leave the region) | derived | Origin–destination pairs for circuity |

Everything else (demand, pollution, rainfall, drainage, energy, mood) comes from scenario
assumptions.

## 2. The spatial model (`spatial.ts`)

The region is divided into 25 m cells. For each cell:

- **activity** = 0.2 + min(3, floor area ÷ cell area) + 0.5 × road share + 0.3 × min(3, POIs);
- **impervious share** = min(1, building share + road share).

**Location factor.** An effect with a radius is multiplied by the mean activity of the cells
it reaches, divided by the region's mean activity, clamped to **0.5–1.5**. The same pocket
park is therefore worth more beside a busy market than in a quiet corner. Items in sandbox
extension zones (outside the mapped grid) get 0.5. Linear items (lanes, trees, drains) reach
every cell within the radius of any point along their road.

**Simulated flood hotspots.** Each scenario has N hotspots (`assumptions.floodHotspots`).
They are the cells with the highest mean impervious share within 75 m, at least 300 m apart
and 100 m inside the edge, each with a 150 m radius. They show where mapped surfaces are most
sealed. **They are not surveyed flood locations.**

## 3. How effects combine

Each catalog item, upgrade and workshop component has effects
`{ factor, amount, per?, radiusM? }` (see [catalog.md](catalog.md)). For each item:

1. **Quantity.** `per: 'metre'` and `per: 'squareMetre'` amounts scale by the item's
   quantity (road length or roof area). Retrofits with a construction cost cap scale only up
   to the quantity the cap pays for.
2. **Upgrades** multiply the item's effects and add their own.
3. **Diminishing returns.** Items share a *stacking key* (catalog id; for blueprints, their
   base). The n-th item with the same key (n = 0, 1, 2, …) has its positive effects multiplied
   by `stackingDecay^n` (0.7–1 depending on the item, where 1 means no decay; 0.85 for blueprints).
4. **Unpaid maintenance.** Positive effects are multiplied by
   `1 − min(0.5, 0.15 × maintenanceDeficit)`, where `maintenanceDeficit` counts turns in a
   row with unpaid maintenance.
5. **Location.** Non-flood effects with a radius are multiplied by the location factor.
6. **Costs and side-effects apply in full.** Energy demand, material ratings and any negative
   amount (for example a widened road's lost permeable surface) are never reduced by
   stacking, location or upkeep.
7. **Flood effects go to hotspots.** A flood measure serves every hotspot whose centre is
   within its radius + 75 m, split evenly between them. A measure that serves no hotspot adds
   only 25% of its amount, spread over all hotspots by area. Measures without a radius (rare)
   are spread in full.

`SimulationResult.items` reports each item's stacking factor, location factor and overall
effectiveness, with a plain-language note.

## 4. Mobility

Peak car trips `T = T0 × demand modifiers` (T0 = `peakVehicleTrips`).

- **Mode shift.** transitEff = (existing + new transit capacity) × (1 + 0.35 × saturate(bus-lane
  m, 1200)). The transit share is 0.30 × saturate(capacity, 0.5 × T0); the shift is the gain over
  the baseline share × T. Cycling shift = T × 0.10 × saturate(cycle-lane m, 2000). Walking shift
  = T × 0.05 × saturate(walkability, 30). Mixed-use trip reduction is added directly. The total
  shift is capped at 45% of T.
- **Road capacity.** capacityFactor = lane-km ÷ mapped main-road lane-km (never below 0.5).
  Added capacity **induces** extra trips: × (1 + 0.5 × (capacityFactor − 1)).
- **Congestion.** v/c = base v/c × (car trips ÷ T0) ÷ capacityFactor. Travel-time index
  (TTI) = 1 + 0.15 × (v/c)^4 (the BPR function). The congestion score is 100 at TTI 1 and 0 at
  TTI 2.6.
- **Transit score** = 100 × saturate(transitEff, 0.25 × T0).
- **Network directness.** The mean circuity (network distance ÷ straight distance, capped at
  4) over origin–destination pairs on the **real drive graph**: the region's gateways and the
  end nodes of every proposed link, for pairs at least 100 m apart. Built proposed links are
  added as graph edges, so their value comes from real shortest paths. The score is 100 at
  circuity 1 and 0 at circuity 3.
- **Mobility** = 0.5 × congestion + 0.3 × transit + 0.2 × network.

## 5. Air quality (a simulated index, not an AQI)

- Traffic pollution = `trafficPollution` × (car trips ÷ T0) × (TTI ÷ TTI0)^0.3 × (1 − electric),
  where electric = 0.3 × saturate(electric transit capacity, 1500).
- Green mitigation = 8 × saturate(mapped green share, 0.12) + 14 × saturate(new green m² ÷
  region area, 0.025). New green counts as negative if it is removed.
- **Air quality** = clamp(100 − background pollution − traffic pollution + green mitigation),
  where background = `backgroundPollution` + event deltas.

Fewer car trips, less congestion, electric transit and greenery all help. Widened roads help
congestion briefly but add induced trips.

## 6. Flood resilience (hypothetical design storm)

Storm depth S = `designStormMm` × storm modifiers. For each hotspot (area A, impervious area I
reduced by permeable surfaces that serve it):

- runoff = S/1000 × (0.9 × I + 0.3 × (A − I)) m³;
- capacity = `existingDrainageMm`/1000 × A + storage and drainage that serve it (m³);
- protection p = 1 − ∏(1 − barrier amount) over barriers that serve it (each amount capped at 0.95);
- flooded = max(0, runoff − capacity) × (1 − p); **exposure** = flooded ÷ runoff.

**Flood resilience** = 100 × (1 − total flooded ÷ total runoff) over all hotspots. Measures
near the worst hotspot help most; impervious additions (road widening) make it worse.

## 7. Sustainability

- Renewable share = renewable MWh ÷ energy demand MWh (both scenario baselines plus effects).
  Points: 0.35 × min(1, share ÷ 0.5).
- Green cover share = (mapped + new green m²) ÷ region area. Points: 0.30 × min(1, share ÷ 0.25).
- Permeability: 0.20 × (1 − impervious share), using mapped surfaces minus new permeable area.
- Materials: 0.15 × the average material rating of the baseline (weight 4, value
  `baseMaterialSustainability`) and each workshop creation (its material components' rating,
  0.2 when none, capped at 1).
- **Sustainability** = 100 × the sum.

## 8. Accessibility

**Accessibility** = baseline + (100 − baseline) × Σ weight × saturate(points, k):

| Factor | Weight | k |
|---|---|---|
| Accessible transit (ramps, level boarding, accessible stations) | 0.35 | 5 |
| Accessible crossings | 0.25 | 8 |
| Walkability | 0.20 | 30 |
| Amenities | 0.20 | 10 |

## 9. Residents' satisfaction

**Satisfaction** = average of the other five metrics + `satisfactionOffset`
+ 10 × saturate(amenities, 10) + event effects − min(25, 8 × unpaid-maintenance turns)
− min(6, 0.75 × items built this turn). The last term is short-lived disruption from
construction.

## 10. Economy and turns

- **Income per turn** = scenario income (sandbox: 500 PC) × difficulty income multiplier ×
  (0.85 + 0.30 × satisfaction ÷ 100). A happier city collects more.
- **Maintenance per turn** = Σ item maintenance × difficulty maintenance multiplier
  (beginner 0.75, standard 1, expert 1.25). Effective quantity counts for retrofits. Upgrades
  add their own maintenance.
- When the balance cannot cover maintenance, the engine pays what it can. The rest is
  recorded as `unpaidMaintenance`, and `maintenanceDeficit` counts consecutive unpaid turns
  (which reduces effects and satisfaction as above). No debt is created and the balance never
  goes negative.
- **Events.** Each scenario event is rolled once per turn from its `fromTurn` on, with
  probability × difficulty event multiplier (beginner 0.5, standard 1, expert 1.3), using the
  seeded RNG. An event can charge a cost (capped at the balance) and apply a temporary
  modifier (pollution delta, demand or storm multiplier, satisfaction delta) for
  `durationTurns`.
- Fees: demolition 10% after the build turn; relocation 15% after the build turn;
  same-turn removal is refunded in full.

## 11. Determinism and performance

The simulation is a pure function of the region, the sites, the catalog and the game state.
The same inputs always give the same outputs; tests check this. Region-only results (cell
model, hotspots, gateway pairs, circuity per set of built links) are cached per region. One
full simulation takes about 10–20 ms on a desktop CPU for the bundled regions. Each
`GameState` is simulated at most once.

## 12. Limitations

- No traffic assignment: congestion is a single regional v/c ratio; network directness uses
  shortest paths without congestion.
- No hydrology: hotspots are not catchments, and there is no terrain or flow routing.
- No dispersion model: air quality is a regional index with local green weighting.
- Energy and materials are coarse indicators.
- The coefficients were tuned so that each scenario can be completed in several turns with
  sensible choices (see [scenarios.md](scenarios.md)). They should not be used for real
  planning decisions.
