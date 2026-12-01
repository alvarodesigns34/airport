/** Familias de aeronaves (todas ficticias). Unidades: metros, toneladas, m/s de juego. */
export type AircraftFamily = 'piston' | 'turboprop' | 'bizjet' | 'regionaljet' | 'narrowbody' | 'widebody' | 'freighter' | 'superjumbo';
export type StandSize = 1 | 2 | 3 | 4; // 1=S (GA), 2=M (turbohélice/regional), 3=L (narrowbody), 4=XL (widebody/dos pisos)

export interface AircraftType {
  id: AircraftFamily;
  name: string;        // modelo ficticio
  maker: string;       // fabricante ficticio
  seats: number;
  mtow: number;        // toneladas
  length: number;
  span: number;
  standSize: StandSize;
  minRunway: number;   // m de pista necesarios a ISA
  approachSpeed: number; // m/s visuales (segundos reales a x1)
  taxiSpeed: number;
  turnaround: number;  // minutos de juego base
  fuelNeed: number;    // 0..1 relativo (tiempo de repostaje)
  engines: number;
  engineKind: 'prop' | 'turboprop' | 'jet';
  noise: number;       // 1..10
  phase: number;       // fase en la que se desbloquea
  cargo: boolean;
}

export const AIRCRAFT: Record<AircraftFamily, AircraftType> = {
  piston:     { id: 'piston', name: 'Calder C-4 Skylark', maker: 'Calder', seats: 4, mtow: 1.2, length: 8.3, span: 11, standSize: 1, minRunway: 450, approachSpeed: 39, taxiSpeed: 9, turnaround: 25, fuelNeed: 0.2, engines: 1, engineKind: 'prop', noise: 2, phase: 1, cargo: false },
  turboprop:  { id: 'turboprop', name: 'Norrland NT-60', maker: 'Norrland Aero', seats: 64, mtow: 22, length: 27, span: 27, standSize: 2, minRunway: 1050, approachSpeed: 55, taxiSpeed: 12, turnaround: 35, fuelNeed: 0.5, engines: 2, engineKind: 'turboprop', noise: 4, phase: 1, cargo: false },
  bizjet:     { id: 'bizjet', name: 'Meridian M7 Aria', maker: 'Meridian Aircraft', seats: 9, mtow: 16, length: 20, span: 19, standSize: 1, minRunway: 1100, approachSpeed: 67, taxiSpeed: 14, turnaround: 30, fuelNeed: 0.4, engines: 2, engineKind: 'jet', noise: 4, phase: 2, cargo: false },
  regionaljet:{ id: 'regionaljet', name: 'Aerovance AR-90', maker: 'Aerovance', seats: 92, mtow: 40, length: 32, span: 28, standSize: 2, minRunway: 1500, approachSpeed: 69, taxiSpeed: 14, turnaround: 35, fuelNeed: 0.6, engines: 2, engineKind: 'jet', noise: 6, phase: 2, cargo: false },
  narrowbody: { id: 'narrowbody', name: 'Aerovance AV-320', maker: 'Aerovance', seats: 186, mtow: 78, length: 38, span: 35, standSize: 3, minRunway: 2000, approachSpeed: 74, taxiSpeed: 15, turnaround: 40, fuelNeed: 0.8, engines: 2, engineKind: 'jet', noise: 7, phase: 3, cargo: false },
  widebody:   { id: 'widebody', name: 'Meridian M-350', maker: 'Meridian Aircraft', seats: 340, mtow: 280, length: 66, span: 64, standSize: 4, minRunway: 2800, approachSpeed: 78, taxiSpeed: 15, turnaround: 70, fuelNeed: 1, engines: 2, engineKind: 'jet', noise: 8, phase: 4, cargo: false },
  freighter:  { id: 'freighter', name: 'Meridian M-350F', maker: 'Meridian Aircraft', seats: 0, mtow: 290, length: 66, span: 64, standSize: 4, minRunway: 2900, approachSpeed: 78, taxiSpeed: 15, turnaround: 90, fuelNeed: 1, engines: 2, engineKind: 'jet', noise: 9, phase: 4, cargo: true },
  superjumbo: { id: 'superjumbo', name: 'Aerovance AV-800 Duplex', maker: 'Aerovance', seats: 520, mtow: 570, length: 73, span: 79, standSize: 4, minRunway: 3000, approachSpeed: 80, taxiSpeed: 15, turnaround: 90, fuelNeed: 1, engines: 4, engineKind: 'jet', noise: 9, phase: 5, cargo: false },
};

export const FAMILY_LIST = Object.keys(AIRCRAFT) as AircraftFamily[];
export const FAMILY_INDEX: Record<AircraftFamily, number> = Object.fromEntries(FAMILY_LIST.map((f, i) => [f, i])) as Record<AircraftFamily, number>;
