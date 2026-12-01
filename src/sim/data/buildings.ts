export type BuildingKind =
  | 'terminal' | 'fuel_depot' | 'hangar' | 'tower' | 'fire_station' | 'car_park' | 'hotel'
  | 'cargo_terminal' | 'rail_station' | 'solar_farm' | 'deicing_pad' | 'generator' | 'bird_radar' | 'ground_depot';

export interface BuildingDef {
  kind: BuildingKind;
  w: number; d: number; h: number; // huella (m) y altura
  cost: number;
  upkeep: number;   // €/día
  phase: number;
  unique?: boolean;
  spec?: 'hub' | 'cargo' | 'lowcost' | 'premium' | 'green';
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  terminal:       { kind: 'terminal', w: 70, d: 34, h: 11, cost: 180000, upkeep: 900, phase: 1 },
  fuel_depot:     { kind: 'fuel_depot', w: 30, d: 20, h: 7, cost: 60000, upkeep: 150, phase: 1, unique: true },
  hangar:         { kind: 'hangar', w: 40, d: 32, h: 14, cost: 90000, upkeep: 200, phase: 1 },
  tower:          { kind: 'tower', w: 12, d: 12, h: 32, cost: 140000, upkeep: 300, phase: 1, unique: true },
  fire_station:   { kind: 'fire_station', w: 30, d: 22, h: 9, cost: 110000, upkeep: 350, phase: 1, unique: true },
  ground_depot:   { kind: 'ground_depot', w: 34, d: 20, h: 6, cost: 70000, upkeep: 180, phase: 2, unique: true },
  car_park:       { kind: 'car_park', w: 60, d: 40, h: 1, cost: 50000, upkeep: 60, phase: 1 },
  hotel:          { kind: 'hotel', w: 36, d: 24, h: 30, cost: 650000, upkeep: 900, phase: 3 },
  cargo_terminal: { kind: 'cargo_terminal', w: 90, d: 50, h: 14, cost: 1200000, upkeep: 2200, phase: 4 },
  rail_station:   { kind: 'rail_station', w: 80, d: 26, h: 12, cost: 4500000, upkeep: 4000, phase: 5, unique: true },
  solar_farm:     { kind: 'solar_farm', w: 80, d: 60, h: 2, cost: 900000, upkeep: 100, phase: 3, spec: 'green' },
  deicing_pad:    { kind: 'deicing_pad', w: 50, d: 50, h: 1, cost: 260000, upkeep: 300, phase: 2 },
  generator:      { kind: 'generator', w: 16, d: 12, h: 6, cost: 80000, upkeep: 120, phase: 2, unique: true },
  bird_radar:     { kind: 'bird_radar', w: 8, d: 8, h: 12, cost: 150000, upkeep: 150, phase: 2, unique: true },
};

export type TerminalModule = 'checkin' | 'security' | 'seats' | 'cafe' | 'shop' | 'wc' | 'baggage' | 'customs' | 'dutyfree' | 'lounge' | 'gate';
export interface ModuleDef { id: TerminalModule; cost: number; upkeep: number; phase: number; capacity: number; max: number }
/** capacity: pax/min por unidad (desks, security, customs, baggage), plazas (seats, lounge), o factor (comercio). */
export const MODULES: Record<TerminalModule, ModuleDef> = {
  checkin:  { id: 'checkin', cost: 12000, upkeep: 60, phase: 1, capacity: 1.2, max: 40 },
  security: { id: 'security', cost: 45000, upkeep: 220, phase: 2, capacity: 2.2, max: 24 },
  seats:    { id: 'seats', cost: 4000, upkeep: 8, phase: 1, capacity: 20, max: 200 },
  cafe:     { id: 'cafe', cost: 25000, upkeep: 80, phase: 1, capacity: 1, max: 20 },
  shop:     { id: 'shop', cost: 40000, upkeep: 90, phase: 2, capacity: 1, max: 30 },
  wc:       { id: 'wc', cost: 15000, upkeep: 50, phase: 1, capacity: 1, max: 30 },
  baggage:  { id: 'baggage', cost: 90000, upkeep: 300, phase: 2, capacity: 6, max: 12 },
  customs:  { id: 'customs', cost: 60000, upkeep: 250, phase: 4, capacity: 2, max: 30 },
  dutyfree: { id: 'dutyfree', cost: 150000, upkeep: 200, phase: 4, capacity: 1, max: 12 },
  lounge:   { id: 'lounge', cost: 120000, upkeep: 250, phase: 3, capacity: 40, max: 8 },
  gate:     { id: 'gate', cost: 20000, upkeep: 40, phase: 1, capacity: 1, max: 60 },
};

export interface InfraDef { id: InfraId; cost: number; phase: number; upkeep: number }
export type InfraId = 'runway_lights' | 'apron_lights' | 'ils_cat1' | 'ils_cat3' | 'runway_ext_1' | 'runway_ext_2' | 'runway_ext_3' | 'runway_reinforce' | 'second_runway' | 'jet_bridges' | 'noise_barrier' | 'saf_supply' | 'ev_fleet';
export const INFRA: Record<InfraId, InfraDef> = {
  runway_lights:   { id: 'runway_lights', cost: 220000, phase: 2, upkeep: 250 },
  apron_lights:    { id: 'apron_lights', cost: 60000, phase: 1, upkeep: 60 },
  ils_cat1:        { id: 'ils_cat1', cost: 380000, phase: 2, upkeep: 300 },
  ils_cat3:        { id: 'ils_cat3', cost: 1400000, phase: 4, upkeep: 900 },
  runway_ext_1:    { id: 'runway_ext_1', cost: 600000, phase: 2, upkeep: 300 },
  runway_ext_2:    { id: 'runway_ext_2', cost: 1500000, phase: 3, upkeep: 500 },
  runway_ext_3:    { id: 'runway_ext_3', cost: 3200000, phase: 4, upkeep: 800 },
  runway_reinforce:{ id: 'runway_reinforce', cost: 2500000, phase: 4, upkeep: 600 },
  second_runway:   { id: 'second_runway', cost: 9000000, phase: 5, upkeep: 2500 },
  jet_bridges:     { id: 'jet_bridges', cost: 900000, phase: 3, upkeep: 400 },
  noise_barrier:   { id: 'noise_barrier', cost: 400000, phase: 3, upkeep: 50 },
  saf_supply:      { id: 'saf_supply', cost: 1200000, phase: 3, upkeep: 800 },
  ev_fleet:        { id: 'ev_fleet', cost: 700000, phase: 3, upkeep: 100 },
};

export const STAND_COST: Record<1 | 2 | 3 | 4, number> = { 1: 18000, 2: 45000, 3: 120000, 4: 300000 };
export const TAXIWAY_COST_PER_M = 220;
export const DEMOLISH_REFUND = 0.4;
