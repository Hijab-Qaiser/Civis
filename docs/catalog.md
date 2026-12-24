# Infrastructure catalog and Infrastructure Workshop

All costs, effects and rules are **gameplay values** in fictional planning credits (PC). They
are chosen for clear trade-offs, not taken from real prices or engineering data. The data
lives in plain TypeScript objects, so it can be edited without touching engine logic:

- catalog: `packages/engine/src/catalog/default-catalog.ts` (types in `catalog/types.ts`);
- workshop bases and components: `packages/engine/src/workshop/default-components.ts`;
- how effects become metrics: [simulation-rules.md](simulation-rules.md).

## 1. Definition fields

| Field | Meaning |
|---|---|
| `id`, `name`, `description`, `category`, `assetId` | Identity; `assetId` tells the frontend which 3D model to use |
| `placement` | Where it can go (see below) |
| `cost` | `{ construction, maintenance, unit: 'each' \| 'perMetre' \| 'perSquareMetre', maxConstruction }` |
| `capacity` | `{ value, unit }` for display |
| `effects` | `{ factor, amount, per?, radiusM? }[]`; `per: 'metre'` or `'squareMetre'` scales by road length or roof area |
| `stackingDecay` | Multiplier per additional item of the same type (1 = no diminishing returns) |
| `maxPerGame` | Optional limit per game |
| `upgrades` | `{ id, name, description, cost, maintenanceDelta, effectMultiplier, extraEffects }[]`; costs are per metre for per-metre items, otherwise flat |
| `requirements`, `tradeoffs` | Player-facing text |

Placement modes:

| Mode | Rules |
|---|---|
| `site` | Footprint must lie wholly inside a fictional intervention zone (or a sandbox extension zone) of an allowed kind, clear of mapped buildings, roads, railways, water, restricted land use and other items. Some items need an eligible road within `roadAccessWithinM` (waived in extension zones). |
| `roadside` | Snapped beside the nearest eligible at-grade road (within half its width + 6 m) and auto-aligned to it |
| `road-retrofit` | A mapped road of an eligible class; not a bridge or tunnel. Cost and effects scale with its length |
| `building-retrofit` | A mapped building with a roof area in range (and type, if listed). Some share an `exclusiveGroup` (one roof use per building) |
| `facility-retrofit` | A mapped point of interest of an eligible category (for example a bus stop) |
| `proposed-road` | One of the region's fictional proposed links |

The same retrofit cannot be applied twice to one feature (`ALREADY_APPLIED`). Capped
retrofits (`maxConstruction`) cost no more than the cap, and their effects and maintenance
cover only the area the cap pays for.

## 2. Default catalog (25 items)

Effects use the factor names from `FactorId`; `r` is the radius in metres.

| Id | Name | Category | Placement | Cost (PC) | Upkeep/turn | Effects | Decay | Upgrades |
|---|---|---|---|---|---|---|---|---|
| `road-link` | New road link | transportation | proposed link | 2.4/m | 0.02/m | roadLaneKm 0.002/m; perviousAreaM2 −9/m r60; greenAreaM2 −2/m r150 | 0.9 | — |
| `road-upgrade` | Road widening | transportation | road retrofit (trunk, primary, secondary, tertiary) | 1.6/m | 0.015/m | roadLaneKm 0.001/m; perviousAreaM2 −3.25/m r60 | 0.85 | — |
| `bus-station` | Bus station | transportation | site (general), main road ≤ 30 m | 950 | 14 | transitCapacity 600 r450; energyDemandMWh 6 | 0.85 | extra-platform, step-free |
| `bus-stop-shelter` | Bus stop shelter | transportation | roadside | 140 | 2 | transitCapacity 150 r350 | 0.85 | accessible-boarding |
| `electric-bus-depot` | Electric bus depot | transportation | site (general), road ≤ 40 m; max 3 | 2600 | 30 | transitCapacity 500 r600; electricTransitCapacity 900; energyDemandMWh 45 | 0.75 | depot-solar |
| `bicycle-lane` | Protected cycle lane | transportation | road retrofit (most classes) | 0.55/m | 0.005/m | cycleLaneM 1/m | 1 | shade-trees |
| `bus-lane` | Bus priority lane | transportation | road retrofit (main roads) | 0.35/m | 0.004/m | busLaneM 1/m; roadLaneKm −0.0004/m | 1 | — |
| `pedestrian-crossing` | Pedestrian crossing | transportation | roadside | 85 | 1 | walkability 3 r250 | 0.85 | — |
| `pocket-park` | Pocket park | environment | site (general) | 320 | 4 | greenAreaM2 625 r250; perviousAreaM2 500 r80; amenity 1 r400 | 0.9 | rain-garden |
| `urban-park` | Urban park | environment | site (large) | 1400 | 15 | greenAreaM2 3000 r400; perviousAreaM2 2600 r120; amenity 3 r600 | 0.85 | wetland-edge |
| `street-trees` | Street trees | environment | road retrofit (most classes) | 0.3/m | 0.003/m | greenAreaM2 4/m r150; perviousAreaM2 1/m r60 | 1 | — |
| `green-roof` | Green roof | environment | roof retrofit (≥ 100 m²) | 0.18/m² (max 900) | 0.002/m² | greenAreaM2 0.5/m² r200; stormStorageM3 0.03/m² r50 | 1 | — |
| `rooftop-solar` | Rooftop solar | renewable-energy | roof retrofit (≥ 80 m²) | 0.22/m² (max 1100) | 0.002/m² | renewableMWh 0.012/m² | 1 | battery |
| `solar-canopy` | Solar canopy | renewable-energy | site (general) | 900 | 6 | renewableMWh 14; amenity 0.5 r300 | 0.9 | ev-charging |
| `drainage-upgrade` | Drainage upgrade | water-management | road retrofit (most classes) | 1.1/m | 0.02/m | drainageM3 1.2/m r70 | 1 | smart-sensors |
| `permeable-pavement` | Permeable pavement | water-management | road retrofit (most classes) | 0.7/m | 0.006/m | perviousAreaM2 4/m r60 | 1 | — |
| `retention-pond` | Retention pond | water-management | site (large or general) | 1400 | 10 | stormStorageM3 1500 r350; greenAreaM2 600 r200 | 0.85 | deepen |
| `rainwater-harvesting` | Rainwater harvesting | water-management | roof retrofit (≥ 60 m²) | 0.07/m² (max 300) | 0.001/m² | stormStorageM3 0.04/m² r40 | 1 | — |
| `flood-barrier` | Flood barrier | water-management | site (general or large) | 520 | 6 | floodProtection 0.5 r120 | 0.7 | — |
| `accessible-crossing` | Accessible crossing | accessibility | roadside | 130 | 1.5 | accessibleCrossing 2 r250; walkability 2 r250 | 0.85 | — |
| `access-ramp` | Access ramp | accessibility | roof retrofit (≥ 150 m²) | 70 | 0.5 | amenity 0.4 r300; accessibleCrossing 0.5 r150 | 0.9 | — |
| `accessible-station-upgrade` | Accessible stop upgrade | accessibility | facility retrofit (bus stop, transit stop, transit station, bus station) | 240 | 2 | accessibleTransit 2 r400; transitCapacity 80 r400 | 0.9 | — |
| `community-centre` | Community centre | public-facilities | site (general), road ≤ 40 m | 1250 | 14 | amenity 4 r700; energyDemandMWh 5 | 0.8 | cooling-centre |
| `public-amenity-kiosk` | Public amenity kiosk | public-facilities | site (general) | 180 | 3 | amenity 1 r300 | 0.85 | — |
| `mixed-use-block` | Mixed-use block | public-facilities | site (large or general), road ≤ 30 m | 2100 | 12 | tripReduction 260; amenity 2 r400; energyDemandMWh 25; perviousAreaM2 −900 r80 | 0.8 | green-facade |

**Built-in trade-offs.** New links and widened roads add paved surface (more runoff) and
induce traffic. Bus lanes take a little general capacity. Depots, stations and mixed-use
blocks consume energy. Mixed-use blocks seal ground. The simulation applies these negative
effects in full, wherever the item is.

`getInfrastructureCatalog()` reports `eligibleTargets` per item for the current region. An
item with no eligible target (for example, no mapped facility of the right category) shows
`unavailableReason: 'No eligible location in this map extract.'`.

## 3. Adding or changing a catalog item

1. Add a definition to `DEFAULT_CATALOG` (or pass your own list as `EngineOptions.catalog`).
   Use an existing `FactorId`; new factors need a rule in `simulation/metrics.ts`.
2. Give it an `assetId` the frontend knows, a clear `requirements` line and at least one
   honest `tradeoffs` line.
3. Run `npx vitest run`. `scenarios.test.ts` replays every scenario, so it reveals balance
   shifts. If the item is meant for a scenario, add it to that scenario's scripted plan in
   `tests/integration/scenarios.test.ts`.

## 4. Infrastructure Workshop

Players design their own infrastructure from a **base** and **components**. Designing is free;
building charges the blueprint's construction cost.

### Bases

| Id | Name | Footprint | Cost / upkeep | Nominal capacity | Base effects | Required | Allowed categories |
|---|---|---|---|---|---|---|---|
| `base-bus-station` | Bus station base | 28 × 12 m | 700 / 10 | 450 passengers/hour | transitCapacity 450 r450; energy 4 | material, roofing | material, roofing, energy, water, accessibility, capacity, amenity |
| `base-community-hub` | Community hub base | 26 × 20 m | 900 / 10 | 250 visitors/day | amenity 3 r650; energy 4 | material, roofing | material, roofing, energy, water, accessibility, capacity, amenity |
| `base-park-pavilion` | Park pavilion base | 30 × 30 m | 420 / 5 | 150 visitors/day | greenAreaM2 700 r250; perviousAreaM2 600 r80; amenity 0.9 r400 | material | material, roofing, energy, water, accessibility, amenity |
| `base-water-station` | Stormwater station base | 20 × 16 m | 800 / 9 | 900 m³ storage | stormStorageM3 900 r300; energy 3 | material | material, roofing, energy, water, accessibility, capacity |

Bases are placed like `site` items (the bus station needs a main road within 30 m; the hub and
water station need a street within 40 m). Material and roofing are single-choice categories.

### Components

| Id | Name | Category | Cost / upkeep | Effects | Rules |
|---|---|---|---|---|---|
| `mat-concrete` | Standard reinforced concrete | material | 0 / 0 | — | — |
| `mat-recycled` | Recycled steel and concrete | material | 120 / 0 | materialSustainability 0.6 | — |
| `mat-low-carbon-brick` | Low-carbon brick | material | 90 / 0 | materialSustainability 0.5 | — |
| `mat-timber` | Engineered timber | material | 160 / 0 | materialSustainability 0.85 | not with second floor |
| `roof-standard` | Standard roof | roofing | 0 / 0 | — | — |
| `roof-cool` | Cool reflective roof | roofing | 40 / 0 | energyDemandMWh −1 | — |
| `roof-green` | Green roof | roofing | 110 / 1 | greenAreaM2 200 r200; stormStorageM3 15 r60 | not with solar panels |
| `roof-solar-ready` | Solar-ready roof | roofing | 30 / 0 | — | — |
| `energy-solar` | Solar panels | energy | 220 / 1 | renewableMWh 6 | needs a standard, cool or solar-ready roof |
| `energy-battery` | Battery storage | energy | 160 / 1 | renewableMWh 2 | needs solar panels |
| `energy-led` | LED lighting and controls | energy | 40 / 0 | energyDemandMWh −1.5 | — |
| `energy-ev-charging` | EV charging bays | energy | 180 / 2 | energyDemandMWh 6; electricTransitCapacity 150 | bus station or hub only |
| `water-rainwater` | Rainwater collection | water | 70 / 0 | stormStorageM3 25 r60 | needs a roof |
| `water-permeable-apron` | Permeable paving apron | water | 60 / 0 | perviousAreaM2 250 r60 | — |
| `water-underground-tank` | Underground storage tank | water | 300 / 2 | stormStorageM3 600 r250 | max 2 |
| `access-ramp` | Accessibility ramp | accessibility | 60 / 0 | accessibleTransit 1 r400 | — |
| `access-tactile` | Tactile paving | accessibility | 30 / 0 | accessibleCrossing 0.5 r200 | — |
| `access-toilets` | Accessible toilets | accessibility | 90 / 1 | amenity 0.5 r300 | — |
| `access-info` | Audio-visual information | accessibility | 50 / 0 | accessibleTransit 0.5 r400 | bus station or hub only |
| `cap-seating` | Increased seating capacity | capacity | 80 / 0 | capacity × 1.2 | max 2 |
| `cap-extended-platform` | Extended platform | capacity | 260 / 2 | capacity × 1.5; footprint +6 m deep | bus station only |
| `cap-second-floor` | Second floor | capacity | 420 / 3 | capacity × 1.7; energyDemandMWh 2 | hub or bus station only |
| `amenity-water-fountain` | Drinking water fountain | amenity | 25 / 0 | amenity 0.3 r250 | — |
| `amenity-bike-parking` | Bike parking | amenity | 35 / 0 | cycleLaneM 150 | — |
| `amenity-kiosk` | Food and tea kiosk | amenity | 45 / 0 | amenity 0.5 r300 | — |
| `amenity-shade-trees` | Shade trees | amenity | 40 / 0.5 | greenAreaM2 150 r150 | — |

Components also add sustainability and accessibility rating points (see the data file).

### Statistics (`calculateBlueprintStats`)

- **Cost and maintenance:** base plus components × count, with a per-line `costBreakdown`.
- **Capacity:** nominal capacity × the product of capacity multipliers (+ any `capacityAdd`).
- **Effects:** base effects × (capacity ÷ nominal capacity); energy demand × the square root of
  that ratio. Component effects are added and merged by factor and radius.
- **Sustainability score (0–100):** base rating + component points + up to 20 points for the
  renewable share of the design's own energy use.
- **Accessibility score (0–100):** base rating + component points.
- **Performance score (0–100):** 35 × capacity ratio (up to ×2) ÷ 2 + 35 × sustainability ÷ 100
  + 30 × accessibility ÷ 100. A summary for the UI only; it does not feed the simulation.

### Validation

`validateBlueprint` returns `{ valid, savable, issues }`:

| Issue | Meaning | Savable? |
|---|---|---|
| `MISSING_REQUIRED_COMPONENT` | A required category or a component's prerequisite is missing | yes (an unfinished draft) |
| `UNKNOWN_BASE`, `UNKNOWN_COMPONENT` | Unknown id | no |
| `INCOMPATIBLE_COMPONENTS` | Two listed components exclude each other | no |
| `CATEGORY_NOT_ALLOWED` | The base does not accept that category, or the component is limited to other bases | no |
| `TOO_MANY` | More than one in a single-choice category, or above a component's maximum | no |
| `INVALID_COUNT` | Count is not a positive integer, or the draft is malformed | no |
| `INVALID_NAME` | Name empty or longer than 60 characters | no |

Duplicate component entries are merged (counts added) before checks. Only `valid` blueprints
can be built.

### Versions and snapshots

- `createBlueprint` gives an id `bp-N` and version 1; each `updateBlueprint` adds 1 to the version.
- Building a blueprint stores a frozen **snapshot** (id, version, name, base, components and
  stats) on the placed item. The simulation uses the snapshot, so editing or deleting the
  blueprint never changes infrastructure already built. Built creations keep working, and can
  still be moved, after their blueprint is deleted.
- In the simulation, creations stack by base (`blueprint-base:<baseId>`, decay 0.85), so
  copying the same design has diminishing returns, and their material rating feeds the
  materials part of sustainability.
- Limits: 50 blueprints per game, 24 component entries per blueprint.
- Scenario objectives can require workshop creations (`workshop-built`), and the city report
  lists custom designs.
