import type { AircraftFamily } from './aircraft';

export interface AirlineDef {
  id: string;
  name: string;
  code: string;            // código de 3 letras inventado (no se usan designadores IATA de 2 letras reales)
  kind: 'regional' | 'lowcost' | 'flag' | 'premium' | 'cargo' | 'ga';
  livery: { body: string; tail: string; accent: string; belly: string };
  fleet: AircraftFamily[];
  priceSensitivity: number; // 0..1: cuánto le importan las tasas
  punctuality: number;      // 0..1: cuánto le importan los retrasos
  service: number;          // 0..1: cuánto le importa la calidad del servicio al pax
  patience: number;         // días de margen antes de irse
  phase: number;            // fase mínima del aeropuerto para aparecer
  paxSpend: number;         // multiplicador de gasto comercial de sus pasajeros
}

export const AIRLINES: AirlineDef[] = [
  { id: 'aeroclub', name: 'Aeroclub del Valle', code: 'AVL', kind: 'ga', livery: { body: '#FFFFFF', tail: '#FF5B5B', accent: '#2F9BFF', belly: '#FFFFFF' }, fleet: ['piston'], priceSensitivity: 0.8, punctuality: 0.2, service: 0.2, patience: 6, phase: 1, paxSpend: 0.6 },
  { id: 'ventolera', name: 'Ventolera', code: 'VTL', kind: 'regional', livery: { body: '#FFFFFF', tail: '#17A2B8', accent: '#7CE0F0', belly: '#E8F7FA' }, fleet: ['turboprop', 'regionaljet'], priceSensitivity: 0.5, punctuality: 0.6, service: 0.5, patience: 4, phase: 1, paxSpend: 1.0 },
  { id: 'tramontana', name: 'Tramontana Express', code: 'TMX', kind: 'regional', livery: { body: '#FFFFFF', tail: '#3A5BFF', accent: '#3A5BFF', belly: '#E6EBFF' }, fleet: ['turboprop', 'regionaljet', 'narrowbody'], priceSensitivity: 0.55, punctuality: 0.7, service: 0.45, patience: 4, phase: 1, paxSpend: 1.0 },
  { id: 'cirrus', name: 'Cúmulo Low', code: 'CMU', kind: 'lowcost', livery: { body: '#FFFFFF', tail: '#FFC83D', accent: '#FF8A1F', belly: '#FFFFFF' }, fleet: ['regionaljet', 'narrowbody'], priceSensitivity: 0.95, punctuality: 0.75, service: 0.2, patience: 3, phase: 2, paxSpend: 0.7 },
  { id: 'solstice', name: 'Solstice Air', code: 'SLX', kind: 'premium', livery: { body: '#F2EEE6', tail: '#C08A2E', accent: '#C08A2E', belly: '#E4DCCD' }, fleet: ['bizjet', 'narrowbody', 'widebody'], priceSensitivity: 0.15, punctuality: 0.8, service: 0.95, patience: 3, phase: 2, paxSpend: 1.9 },
  { id: 'atlantica', name: 'Atlántica Real', code: 'ARQ', kind: 'flag', livery: { body: '#FFFFFF', tail: '#D62D4A', accent: '#D62D4A', belly: '#D9DEE6' }, fleet: ['narrowbody', 'widebody', 'superjumbo'], priceSensitivity: 0.4, punctuality: 0.65, service: 0.7, patience: 5, phase: 3, paxSpend: 1.3 },
  { id: 'pacifico', name: 'Pacífico Norte', code: 'PNQ', kind: 'flag', livery: { body: '#FFFFFF', tail: '#2EAA6B', accent: '#2EAA6B', belly: '#DDEFE4' }, fleet: ['narrowbody', 'widebody'], priceSensitivity: 0.45, punctuality: 0.6, service: 0.65, patience: 5, phase: 4, paxSpend: 1.25 },
  { id: 'boreal', name: 'Boreal Cargo', code: 'BRQ', kind: 'cargo', livery: { body: '#EDEFF2', tail: '#FF7A1F', accent: '#FF7A1F', belly: '#C9CED6' }, fleet: ['freighter'], priceSensitivity: 0.6, punctuality: 0.5, service: 0.1, patience: 5, phase: 4, paxSpend: 0 },
];
export const AIRLINE_BY_ID: Record<string, AirlineDef> = Object.fromEntries(AIRLINES.map((a) => [a.id, a]));
