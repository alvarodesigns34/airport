import type { TerrainKind } from '../terrain';

export interface Climate {
  /** Temperatura media (ºC) en enero y julio. */
  tempJan: number; tempJul: number;
  /** Dirección dominante de la que sopla el viento (rad, 0 = desde +Z), intensidad media (kt) y variabilidad. */
  windFrom: number; windKt: number; windVar: number;
  fog: number; rain: number; snow: number; storm: number; sand: number; // probabilidades relativas por día (0..1)
  latitude: number; // grados, afecta a la duración del día
}

export interface ScenarioDef {
  id: ScenarioId;
  terrain: TerrainKind;
  startMoney: number;
  landCost: number;        // multiplicador de coste de construcción
  bounds: { x0: number; x1: number; z0: number; z1: number };
  climate: Climate;
  demand: number;          // demanda base relativa
  season: number[];        // 12 multiplicadores mensuales
  noiseSensitivity: number;
  town: { x: number; z: number; name: string };
  rival: { name: string; strength: number };
  startMonth: number;      // 0..11
  goal: { phase: number; paxPerDay: number; reputation: number };
  perk: string;            // ventaja jugable que otorga en campaña
}

export type ScenarioId = 'valle' | 'isla' | 'dunas' | 'fiordo' | 'bahia';

export const SCENARIOS: Record<ScenarioId, ScenarioDef> = {
  valle: {
    id: 'valle', terrain: 'valley', startMoney: 160000, landCost: 1, bounds: { x0: -2100, x1: 2100, z0: -600, z1: 850 },
    climate: { tempJan: 1, tempJul: 23, windFrom: 1.25, windKt: 12, windVar: 0.55, fog: 0.18, rain: 0.28, snow: 0.35, storm: 0.08, sand: 0, latitude: 42.5 },
    demand: 1, season: [0.85, 0.85, 0.9, 1, 1.05, 1.1, 1.2, 1.2, 1.05, 0.95, 0.85, 1.0], noiseSensitivity: 0.6,
    town: { x: -1500, z: 900, name: 'Pradoalto' }, rival: { name: 'Aeropuerto de Puerto Llano', strength: 0.8 }, startMonth: 3,
    goal: { phase: 3, paxPerDay: 2500, reputation: 65 }, perk: 'crosswind_veterans',
  },
  isla: {
    id: 'isla', terrain: 'island', startMoney: 200000, landCost: 1.6, bounds: { x0: -2000, x1: 1700, z0: -450, z1: 800 },
    climate: { tempJan: 17, tempJul: 29, windFrom: 1.6, windKt: 14, windVar: 0.3, fog: 0.04, rain: 0.15, snow: 0, storm: 0.12, sand: 0, latitude: 28 },
    demand: 1.1, season: [0.45, 0.5, 0.7, 0.9, 1.2, 1.7, 2.4, 2.6, 1.6, 0.9, 0.55, 0.6], noiseSensitivity: 0.5,
    town: { x: 1200, z: 1100, name: 'Playa Coral' }, rival: { name: 'Aeródromo de Isla Mayor', strength: 0.7 }, startMonth: 4,
    goal: { phase: 4, paxPerDay: 8000, reputation: 70 }, perk: 'seasonal_staffing',
  },
  dunas: {
    id: 'dunas', terrain: 'desert', startMoney: 220000, landCost: 0.7, bounds: { x0: -2300, x1: 2300, z0: -1100, z1: 1300 },
    climate: { tempJan: 18, tempJul: 43, windFrom: 0.4, windKt: 10, windVar: 0.4, fog: 0.02, rain: 0.03, snow: 0, storm: 0.04, sand: 0.18, latitude: 25 },
    demand: 1.3, season: [1.3, 1.25, 1.15, 1, 0.85, 0.7, 0.6, 0.6, 0.8, 1, 1.2, 1.35], noiseSensitivity: 0.2,
    town: { x: 2600, z: 1600, name: 'Oasis de Sal' }, rival: { name: 'Hub de Qasr Nuevo', strength: 1.1 }, startMonth: 10,
    goal: { phase: 4, paxPerDay: 10000, reputation: 72 }, perk: 'heat_ops',
  },
  fiordo: {
    id: 'fiordo', terrain: 'fjord', startMoney: 200000, landCost: 1.2, bounds: { x0: -2100, x1: 2100, z0: -800, z1: 900 },
    climate: { tempJan: -9, tempJul: 15, windFrom: 4.4, windKt: 15, windVar: 0.5, fog: 0.22, rain: 0.3, snow: 0.6, storm: 0.1, sand: 0, latitude: 64 },
    demand: 0.9, season: [1.0, 1.05, 1.0, 0.9, 0.9, 1.15, 1.35, 1.3, 0.95, 0.85, 0.9, 1.25], noiseSensitivity: 0.7,
    town: { x: -1700, z: -700, name: 'Norvik' }, rival: { name: 'Aeropuerto de Sørhavn', strength: 0.9 }, startMonth: 9,
    goal: { phase: 4, paxPerDay: 7000, reputation: 72 }, perk: 'deicing_crew',
  },
  bahia: {
    id: 'bahia', terrain: 'bay', startMoney: 300000, landCost: 2.4, bounds: { x0: -2200, x1: 2200, z0: -850, z1: 800 },
    climate: { tempJan: 9, tempJul: 27, windFrom: 3.6, windKt: 11, windVar: 0.45, fog: 0.15, rain: 0.22, snow: 0.02, storm: 0.1, sand: 0, latitude: 39 },
    demand: 2.2, season: [0.9, 0.9, 1, 1.05, 1.1, 1.15, 1.2, 1.1, 1.1, 1.05, 0.95, 1.1], noiseSensitivity: 1.0,
    town: { x: 300, z: 1300, name: 'Metrópolis' }, rival: { name: 'Aeropuerto Internacional del Delta', strength: 1.3 }, startMonth: 2,
    goal: { phase: 5, paxPerDay: 15000, reputation: 78 }, perk: 'none',
  },
};
export const SCENARIO_ORDER: ScenarioId[] = ['valle', 'isla', 'dunas', 'fiordo', 'bahia'];
