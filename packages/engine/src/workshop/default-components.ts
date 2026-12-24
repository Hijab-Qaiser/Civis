/**
 * Default Infrastructure Workshop bases and components (editable gameplay assumptions,
 * planning credits). Example: a bus-station base + solar panels + access ramp + rainwater
 * collection + extra seating.
 */
import type { PlacementRules } from '../catalog/types.ts';
import type { RoadClass } from '../types/region.ts';
import type { WorkshopBaseDefinition, WorkshopComponentDefinition } from './types.ts';

const MAIN: RoadClass[] = ['trunk', 'primary', 'secondary', 'tertiary'];
const STREETS: RoadClass[] = [...MAIN, 'unclassified', 'residential', 'living_street', 'service'];

const sitePlacement = (width: number, depth: number, roadClasses: RoadClass[], within: number | null, zoneKinds = ['general', 'large']): PlacementRules => ({
  mode: 'site',
  footprint: { width, depth },
  rotatable: true,
  zoneKinds,
  roadClasses,
  roadAccessWithinM: within,
  building: null,
  facilityCategories: [],
  allowedOnGreen: false,
});

export const DEFAULT_WORKSHOP_BASES: readonly WorkshopBaseDefinition[] = [
  {
    id: 'base-bus-station',
    name: 'Bus station base',
    description: 'Platform, canopy frame and passenger area for a bus station.',
    category: 'transportation',
    assetId: 'asset.workshop.base.bus-station',
    placement: sitePlacement(28, 12, MAIN, 30),
    footprint: { width: 28, depth: 12 },
    cost: 700,
    maintenance: 10,
    capacity: { value: 450, unit: 'passengers/hour' },
    effects: [
      { factor: 'transitCapacity', amount: 450, radiusM: 450 },
      { factor: 'energyDemandMWh', amount: 4 },
    ],
    requiredCategories: ['material', 'roofing'],
    allowedCategories: ['material', 'roofing', 'energy', 'water', 'accessibility', 'capacity', 'amenity'],
    singleChoiceCategories: ['material', 'roofing'],
    baseSustainability: 30,
    baseAccessibility: 30,
  },
  {
    id: 'base-community-hub',
    name: 'Community hub base',
    description: 'Hall and service rooms for a neighbourhood facility.',
    category: 'public-facilities',
    assetId: 'asset.workshop.base.community-hub',
    placement: sitePlacement(26, 20, STREETS, 40),
    footprint: { width: 26, depth: 20 },
    cost: 900,
    maintenance: 10,
    capacity: { value: 250, unit: 'visitors/day' },
    effects: [
      { factor: 'amenity', amount: 3, radiusM: 650 },
      { factor: 'energyDemandMWh', amount: 4 },
    ],
    requiredCategories: ['material', 'roofing'],
    allowedCategories: ['material', 'roofing', 'energy', 'water', 'accessibility', 'capacity', 'amenity'],
    singleChoiceCategories: ['material', 'roofing'],
    baseSustainability: 30,
    baseAccessibility: 35,
  },
  {
    id: 'base-park-pavilion',
    name: 'Park pavilion base',
    description: 'Open landscaped plot with a light pavilion.',
    category: 'environment',
    assetId: 'asset.workshop.base.park-pavilion',
    placement: sitePlacement(30, 30, [], null),
    footprint: { width: 30, depth: 30 },
    cost: 420,
    maintenance: 5,
    capacity: { value: 150, unit: 'visitors/day' },
    effects: [
      { factor: 'greenAreaM2', amount: 700, radiusM: 250 },
      { factor: 'perviousAreaM2', amount: 600, radiusM: 80 },
      { factor: 'amenity', amount: 0.9, radiusM: 400 },
    ],
    requiredCategories: ['material'],
    allowedCategories: ['material', 'roofing', 'energy', 'water', 'accessibility', 'amenity'],
    singleChoiceCategories: ['material', 'roofing'],
    baseSustainability: 55,
    baseAccessibility: 30,
  },
  {
    id: 'base-water-station',
    name: 'Stormwater station base',
    description: 'Compact pumping and storage facility for local drainage.',
    category: 'water-management',
    assetId: 'asset.workshop.base.water-station',
    placement: sitePlacement(20, 16, STREETS, 40),
    footprint: { width: 20, depth: 16 },
    cost: 800,
    maintenance: 9,
    capacity: { value: 900, unit: 'm³ storage' },
    effects: [
      { factor: 'stormStorageM3', amount: 900, radiusM: 300 },
      { factor: 'energyDemandMWh', amount: 3 },
    ],
    requiredCategories: ['material'],
    allowedCategories: ['material', 'roofing', 'energy', 'water', 'accessibility', 'capacity'],
    singleChoiceCategories: ['material', 'roofing'],
    baseSustainability: 25,
    baseAccessibility: 20,
  },
];

const component = (c: Partial<WorkshopComponentDefinition> & Pick<WorkshopComponentDefinition, 'id' | 'name' | 'description' | 'category' | 'cost'>): WorkshopComponentDefinition => ({
  assetId: `asset.workshop.${c.category}.${c.id}`,
  maintenance: 0,
  capacityAdd: 0,
  capacityMultiplier: 1,
  footprintDepthAdd: 0,
  sustainabilityPoints: 0,
  accessibilityPoints: 0,
  effects: [],
  requiresAny: [],
  incompatibleWith: [],
  allowedBases: null,
  maxCount: 1,
  ...c,
});

export const DEFAULT_WORKSHOP_COMPONENTS: readonly WorkshopComponentDefinition[] = [
  // Construction materials (choose one)
  component({ id: 'mat-concrete', name: 'Standard reinforced concrete', description: 'Conventional, durable and carbon-intensive.', category: 'material', cost: 0, sustainabilityPoints: 0 }),
  component({ id: 'mat-recycled', name: 'Recycled steel and concrete', description: 'Uses recycled aggregate and steel.', category: 'material', cost: 120, sustainabilityPoints: 15, effects: [{ factor: 'materialSustainability', amount: 0.6 }] }),
  component({ id: 'mat-low-carbon-brick', name: 'Low-carbon brick', description: 'Fly-ash bricks with lime mortar.', category: 'material', cost: 90, sustainabilityPoints: 12, effects: [{ factor: 'materialSustainability', amount: 0.5 }] }),
  component({ id: 'mat-timber', name: 'Engineered timber', description: 'Light, renewable structure; single storey only.', category: 'material', cost: 160, sustainabilityPoints: 22, effects: [{ factor: 'materialSustainability', amount: 0.85 }], incompatibleWith: ['cap-second-floor'] }),
  // Roofing (choose one)
  component({ id: 'roof-standard', name: 'Standard roof', description: 'Sheet roof.', category: 'roofing', cost: 0 }),
  component({ id: 'roof-cool', name: 'Cool reflective roof', description: 'Reflects sunlight to keep the building cooler.', category: 'roofing', cost: 40, sustainabilityPoints: 6, effects: [{ factor: 'energyDemandMWh', amount: -1 }] }),
  component({ id: 'roof-green', name: 'Green roof', description: 'Planted roof that holds rainwater.', category: 'roofing', cost: 110, maintenance: 1, sustainabilityPoints: 12, effects: [{ factor: 'greenAreaM2', amount: 200, radiusM: 200 }, { factor: 'stormStorageM3', amount: 15, radiusM: 60 }], incompatibleWith: ['energy-solar'] }),
  component({ id: 'roof-solar-ready', name: 'Solar-ready roof', description: 'Reinforced roof sized for panels.', category: 'roofing', cost: 30, sustainabilityPoints: 2 }),
  // Energy systems
  component({ id: 'energy-solar', name: 'Solar panels', description: 'Photovoltaic array on the roof.', category: 'energy', cost: 220, maintenance: 1, sustainabilityPoints: 15, effects: [{ factor: 'renewableMWh', amount: 6 }], requiresAny: ['roof-standard', 'roof-cool', 'roof-solar-ready'], incompatibleWith: ['roof-green'] }),
  component({ id: 'energy-battery', name: 'Battery storage', description: 'Stores solar output for evening use.', category: 'energy', cost: 160, maintenance: 1, sustainabilityPoints: 5, effects: [{ factor: 'renewableMWh', amount: 2 }], requiresAny: ['energy-solar'] }),
  component({ id: 'energy-led', name: 'LED lighting and controls', description: 'Efficient lighting with sensors.', category: 'energy', cost: 40, sustainabilityPoints: 4, effects: [{ factor: 'energyDemandMWh', amount: -1.5 }] }),
  component({ id: 'energy-ev-charging', name: 'EV charging bays', description: 'Chargers for electric buses or rickshaws.', category: 'energy', cost: 180, maintenance: 2, sustainabilityPoints: 4, effects: [{ factor: 'energyDemandMWh', amount: 6 }, { factor: 'electricTransitCapacity', amount: 150 }], allowedBases: ['base-bus-station', 'base-community-hub'] }),
  // Water management
  component({ id: 'water-rainwater', name: 'Rainwater collection', description: 'Gutters and a storage tank.', category: 'water', cost: 70, sustainabilityPoints: 6, effects: [{ factor: 'stormStorageM3', amount: 25, radiusM: 60 }], requiresAny: ['roof-standard', 'roof-cool', 'roof-solar-ready', 'roof-green'] }),
  component({ id: 'water-permeable-apron', name: 'Permeable paving apron', description: 'Porous paving around the building.', category: 'water', cost: 60, sustainabilityPoints: 4, effects: [{ factor: 'perviousAreaM2', amount: 250, radiusM: 60 }] }),
  component({ id: 'water-underground-tank', name: 'Underground storage tank', description: 'Large buried storm tank.', category: 'water', cost: 300, maintenance: 2, sustainabilityPoints: 3, effects: [{ factor: 'stormStorageM3', amount: 600, radiusM: 250 }], maxCount: 2 }),
  // Accessibility
  component({ id: 'access-ramp', name: 'Accessibility ramp', description: 'Step-free entrance and platform access.', category: 'accessibility', cost: 60, accessibilityPoints: 25, effects: [{ factor: 'accessibleTransit', amount: 1, radiusM: 400 }] }),
  component({ id: 'access-tactile', name: 'Tactile paving', description: 'Guidance paving for visually impaired people.', category: 'accessibility', cost: 30, accessibilityPoints: 12, effects: [{ factor: 'accessibleCrossing', amount: 0.5, radiusM: 200 }] }),
  component({ id: 'access-toilets', name: 'Accessible toilets', description: 'Wheelchair-accessible washrooms.', category: 'accessibility', cost: 90, maintenance: 1, accessibilityPoints: 15, effects: [{ factor: 'amenity', amount: 0.5, radiusM: 300 }] }),
  component({ id: 'access-info', name: 'Audio-visual information', description: 'Real-time audio and visual announcements.', category: 'accessibility', cost: 50, accessibilityPoints: 10, effects: [{ factor: 'accessibleTransit', amount: 0.5, radiusM: 400 }], allowedBases: ['base-bus-station', 'base-community-hub'] }),
  // Capacity
  component({ id: 'cap-seating', name: 'Increased seating capacity', description: 'More seating and waiting space.', category: 'capacity', cost: 80, capacityMultiplier: 1.2, maxCount: 2 }),
  component({ id: 'cap-extended-platform', name: 'Extended platform', description: 'Longer platform for more vehicles.', category: 'capacity', cost: 260, maintenance: 2, capacityMultiplier: 1.5, footprintDepthAdd: 6, allowedBases: ['base-bus-station'] }),
  component({ id: 'cap-second-floor', name: 'Second floor', description: 'Adds an upper storey.', category: 'capacity', cost: 420, maintenance: 3, capacityMultiplier: 1.7, effects: [{ factor: 'energyDemandMWh', amount: 2 }], allowedBases: ['base-community-hub', 'base-bus-station'] }),
  // Optional amenities
  component({ id: 'amenity-water-fountain', name: 'Drinking water fountain', description: 'Free filtered water.', category: 'amenity', cost: 25, accessibilityPoints: 3, effects: [{ factor: 'amenity', amount: 0.3, radiusM: 250 }] }),
  component({ id: 'amenity-bike-parking', name: 'Bike parking', description: 'Covered cycle racks.', category: 'amenity', cost: 35, sustainabilityPoints: 3, effects: [{ factor: 'cycleLaneM', amount: 150 }] }),
  component({ id: 'amenity-kiosk', name: 'Food and tea kiosk', description: 'Small vendor kiosk.', category: 'amenity', cost: 45, effects: [{ factor: 'amenity', amount: 0.5, radiusM: 300 }] }),
  component({ id: 'amenity-shade-trees', name: 'Shade trees', description: 'Trees around the facility.', category: 'amenity', cost: 40, maintenance: 0.5, sustainabilityPoints: 5, effects: [{ factor: 'greenAreaM2', amount: 150, radiusM: 150 }] }),
];
