/**
 * The three bundled scenarios. Regions and road topology are real (OpenStreetMap); every
 * baseline below — traffic demand, pollution, rainfall, drainage, energy, mood — is a
 * hypothetical gameplay assumption chosen for balance, not a measurement of the real area.
 */
import type { ScenarioDefinition } from './types.ts';

const DATASET = 'lahore-osm-20261221-v2';

const COMMON_NOTES = [
  'All baseline values are hypothetical gameplay assumptions, not measurements of this area.',
  'Simulated flood hotspots are placed where mapped buildings and roads are densest; they are not surveyed flood locations.',
  'Intervention zones and proposed links are fictional overlays on the real map.',
];

export const CLEAN_AIR: ScenarioDefinition = {
  id: 'clean-air',
  name: 'Clean Air',
  tagline: 'Clear the air around Liberty without stalling the city.',
  description:
    'A hypothetical smog challenge around Liberty Market, Gulberg. Cut traffic pollution and grow green cover while keeping people moving and staying within budget.',
  regionId: 'gulberg-liberty',
  datasetVersion: DATASET,
  focusMetrics: ['airQuality', 'mobility', 'sustainability'],
  assumptions: {
    peakVehicleTrips: 5200,
    baseVolumeCapacityRatio: 1.15,
    existingTransitCapacity: 600,
    backgroundPollution: 40,
    trafficPollution: 28,
    designStormMm: 50,
    existingDrainageMm: 24,
    floodHotspots: 3,
    baseAccessibility: 40,
    energyDemandMWh: 900,
    renewableMWh: 20,
    baseMaterialSustainability: 0.3,
    satisfactionOffset: -2,
  },
  assumptionNotes: [...COMMON_NOTES, 'Smog episodes are fictional events; the air-quality metric is a simulated index, not an AQI.'],
  startingBudget: { beginner: 4500, standard: 4500, expert: 5500 },
  incomePerTurn: 900,
  maxTurns: { beginner: 14, standard: 12, expert: 10 },
  availableItems: 'all',
  workshopEnabled: true,
  objectives: [
    {
      id: 'clean-air',
      title: 'Clear the air',
      description: 'Raise the simulated air-quality index.',
      required: true,
      condition: { type: 'metric-at-least', metric: 'airQuality', target: { beginner: 46, standard: 50, expert: 50 } },
    },
    {
      id: 'keep-moving',
      title: 'Keep Gulberg moving',
      description: 'Do not let mobility fall while you clean the air.',
      required: true,
      condition: { type: 'metric-at-least', metric: 'mobility', target: { beginner: 56, standard: 60, expert: 62 } },
    },
    {
      id: 'renewables',
      title: 'Power it cleanly',
      description: 'Build renewable energy infrastructure.',
      required: true,
      condition: { type: 'build-count', categories: ['renewable-energy'], count: { beginner: 1, standard: 1, expert: 2 } },
    },
    {
      id: 'budget',
      title: 'Stay within the plan',
      description: 'Keep total construction and upgrade spending within the limit.',
      required: true,
      condition: { type: 'max-expenditure', limit: { beginner: 18000, standard: 15000, expert: 12500 } },
    },
    {
      id: 'green-city',
      title: 'Bonus: greener Gulberg',
      description: 'Reach a high sustainability rating.',
      required: false,
      condition: { type: 'metric-at-least', metric: 'sustainability', target: { beginner: 40, standard: 45, expert: 50 } },
    },
  ],
  events: [
    { id: 'smog-episode', label: 'Smog episode', description: 'A hypothetical winter smog episode raises background pollution.', probability: 0.25, fromTurn: 2, durationTurns: 1, cost: 0, backgroundPollutionDelta: 6, demandMultiplier: 1, stormMultiplier: 1, satisfactionDelta: -3 },
    { id: 'shopping-festival', label: 'Shopping festival', description: 'Extra shoppers drive to Liberty Market for a festival (fictional).', probability: 0.15, fromTurn: 3, durationTurns: 1, cost: 0, backgroundPollutionDelta: 0, demandMultiplier: 1.08, stormMultiplier: 1, satisfactionDelta: 1 },
  ],
  challenges: ['Traffic is the main local pollution source.', 'Few mapped open spaces: most new green must go on roofs, streets or fictional zones.'],
  scoreWeights: { airQuality: 0.45, mobility: 0.25, sustainability: 0.2, satisfaction: 0.1 },
};

export const FLOODPROOF: ScenarioDefinition = {
  id: 'floodproof',
  name: 'Floodproof',
  tagline: 'Keep Lakshmi Chowk dry through a hypothetical monsoon.',
  description:
    'A hypothetical heavy-rainfall challenge around Lakshmi Chowk. Storm runoff overwhelms the drains at simulated hotspots; add drainage, storage and permeable surfaces while keeping residents on side.',
  regionId: 'lakshmi-chowk',
  datasetVersion: DATASET,
  focusMetrics: ['floodResilience', 'satisfaction', 'sustainability'],
  assumptions: {
    peakVehicleTrips: 4200,
    baseVolumeCapacityRatio: 1.1,
    existingTransitCapacity: 1400,
    backgroundPollution: 32,
    trafficPollution: 18,
    designStormMm: 90,
    existingDrainageMm: 18,
    floodHotspots: 4,
    baseAccessibility: 35,
    energyDemandMWh: 500,
    renewableMWh: 10,
    baseMaterialSustainability: 0.3,
    satisfactionOffset: -4,
  },
  assumptionNotes: [...COMMON_NOTES, 'No waterways or water bodies are mapped in this extract; all flooding is simulated from rainfall on mapped surfaces.'],
  startingBudget: { beginner: 3000, standard: 3000, expert: 4000 },
  incomePerTurn: 650,
  maxTurns: { beginner: 14, standard: 12, expert: 10 },
  availableItems: 'all',
  workshopEnabled: true,
  objectives: [
    {
      id: 'flood-resilience',
      title: 'Handle the storm',
      description: 'Raise flood resilience against the hypothetical design storm.',
      required: true,
      condition: { type: 'metric-at-least', metric: 'floodResilience', target: { beginner: 60, standard: 65, expert: 70 } },
    },
    {
      id: 'protect-hotspots',
      title: 'Protect every hotspot',
      description: 'No simulated hotspot may flood above the exposure limit.',
      required: true,
      condition: { type: 'hotspot-exposure-at-most', limit: { beginner: 0.45, standard: 0.35, expert: 0.3 } },
    },
    {
      id: 'residents',
      title: 'Keep residents on side',
      description: 'Maintain public satisfaction.',
      required: true,
      condition: { type: 'metric-at-least', metric: 'satisfaction', target: { beginner: 46, standard: 48, expert: 50 } },
    },
    {
      id: 'water-works',
      title: 'Build water infrastructure',
      description: 'Build water-management infrastructure.',
      required: true,
      condition: { type: 'build-count', categories: ['water-management'], count: { beginner: 2, standard: 3, expert: 4 } },
    },
    {
      id: 'green-drainage',
      title: 'Bonus: green drainage',
      description: 'Build parks or green roofs that also hold water.',
      required: false,
      condition: { type: 'build-count', definitionIds: ['pocket-park', 'urban-park', 'green-roof'], count: { beginner: 1, standard: 2, expert: 2 } },
    },
  ],
  events: [
    { id: 'monsoon-downpour', label: 'Monsoon downpour', description: 'A hypothetical downpour 25% heavier than the design storm.', probability: 0.3, fromTurn: 2, durationTurns: 1, cost: 0, backgroundPollutionDelta: 0, demandMultiplier: 1, stormMultiplier: 1.25, satisfactionDelta: -2 },
    { id: 'drain-blockage', label: 'Blocked drains', description: 'Litter blocks drains; clearing them costs money (fictional).', probability: 0.2, fromTurn: 2, durationTurns: 1, cost: 150, backgroundPollutionDelta: 0, demandMultiplier: 1, stormMultiplier: 1, satisfactionDelta: -1 },
  ],
  challenges: ['Dense historic streets leave little open land: only a few fictional zones are available.', 'Drainage and storage only help the hotspots they reach.'],
  scoreWeights: { floodResilience: 0.5, satisfaction: 0.25, sustainability: 0.25 },
};

export const GRIDLOCK: ScenarioDefinition = {
  id: 'gridlock',
  name: 'Gridlock',
  tagline: 'Untangle the traffic around Kalma Chowk.',
  description:
    'A hypothetical congestion challenge on the real road network around Kalma Chowk. Shift trips to buses, bikes and walking, fix missing links and design your own transit station — without wrecking the air or the budget.',
  regionId: 'kalma-chowk',
  datasetVersion: DATASET,
  focusMetrics: ['mobility', 'airQuality', 'accessibility'],
  assumptions: {
    peakVehicleTrips: 7800,
    baseVolumeCapacityRatio: 1.55,
    existingTransitCapacity: 1800,
    backgroundPollution: 30,
    trafficPollution: 26,
    designStormMm: 55,
    existingDrainageMm: 26,
    floodHotspots: 3,
    baseAccessibility: 38,
    energyDemandMWh: 700,
    renewableMWh: 15,
    baseMaterialSustainability: 0.3,
    satisfactionOffset: -5,
  },
  assumptionNotes: [...COMMON_NOTES, 'Traffic demand and congestion are simulated on the mapped road topology; no traffic counts were used.'],
  startingBudget: { beginner: 2000, standard: 2000, expert: 2500 },
  incomePerTurn: 500,
  maxTurns: { beginner: 14, standard: 12, expert: 10 },
  availableItems: 'all',
  workshopEnabled: true,
  objectives: [
    {
      id: 'mobility',
      title: 'Ease the gridlock',
      description: 'Raise mobility on the mapped network.',
      required: true,
      condition: { type: 'metric-at-least', metric: 'mobility', target: { beginner: 60, standard: 65, expert: 68 } },
    },
    {
      id: 'air',
      title: 'Cleaner commutes',
      description: 'Reduce traffic pollution.',
      required: true,
      condition: { type: 'metric-at-least', metric: 'airQuality', target: { beginner: 47, standard: 49, expert: 51 } },
    },
    {
      id: 'custom-transit',
      title: 'Design your own transit',
      description: 'Build a transport facility designed in the Infrastructure Workshop.',
      required: true,
      condition: { type: 'workshop-built', categories: ['transportation'], count: { beginner: 1, standard: 1, expert: 1 } },
    },
    {
      id: 'budget',
      title: 'Sustainable budget',
      description: 'Keep total construction and upgrade spending within the limit.',
      required: true,
      condition: { type: 'max-expenditure', limit: { beginner: 12000, standard: 10000, expert: 8500 } },
    },
    {
      id: 'accessible',
      title: 'Bonus: accessible streets',
      description: 'Reach a high accessibility rating.',
      required: false,
      condition: { type: 'metric-at-least', metric: 'accessibility', target: { beginner: 48, standard: 52, expert: 55 } },
    },
  ],
  events: [
    { id: 'road-works', label: 'Utility road works', description: 'Hypothetical road works squeeze traffic for a month.', probability: 0.2, fromTurn: 2, durationTurns: 1, cost: 0, backgroundPollutionDelta: 1, demandMultiplier: 1.06, stormMultiplier: 1, satisfactionDelta: -2 },
    { id: 'match-day', label: 'Match day', description: 'A big fictional event brings extra traffic.', probability: 0.15, fromTurn: 3, durationTurns: 1, cost: 0, backgroundPollutionDelta: 0, demandMultiplier: 1.1, stormMultiplier: 1, satisfactionDelta: 1 },
  ],
  challenges: ['Kalma Chowk is grade-separated: flyovers and underpasses carry through-traffic, so new links can only join at-grade streets.', 'Extra road capacity induces extra traffic.'],
  scoreWeights: { mobility: 0.45, airQuality: 0.25, accessibility: 0.15, satisfaction: 0.15 },
};

export const DEFAULT_SCENARIOS: readonly ScenarioDefinition[] = [CLEAN_AIR, FLOODPROOF, GRIDLOCK];
