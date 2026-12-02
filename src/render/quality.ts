export type PresetId = 'saver' | 'balanced' | 'high';

export interface Quality {
  id: PresetId;
  fpsCap: number;            // 30 o 60
  scaleMin: number; scaleMax: number; // escala de resolución interna (sobre DPR)
  shadowSize: number;
  shadows: boolean;
  bloom: boolean; bloomScale: number;
  ao: boolean;
  aa: 'fxaa' | 'smaa' | 'none';
  agents: number;            // pasajeros visibles
  terrainRes: number;        // celdas por lado del parche central
  clouds: boolean;
  maxDpr: number;
  /** Densidad del bosque lejano (0..1). */
  scenery: number;
}

export const PRESETS: Record<PresetId, Quality> = {
  saver:    { id: 'saver', fpsCap: 30, scaleMin: 0.5, scaleMax: 0.7, shadowSize: 1024, shadows: true, bloom: true, bloomScale: 0.5, ao: false, aa: 'fxaa', agents: 120, terrainRes: 160, clouds: false, maxDpr: 2, scenery: 0.35 },
  balanced: { id: 'balanced', fpsCap: 60, scaleMin: 0.6, scaleMax: 0.85, shadowSize: 2048, shadows: true, bloom: true, bloomScale: 0.5, ao: false, aa: 'fxaa', agents: 300, terrainRes: 220, clouds: true, maxDpr: 2, scenery: 1 },
  high:     { id: 'high', fpsCap: 60, scaleMin: 0.7, scaleMax: 1.0, shadowSize: 3072, shadows: true, bloom: true, bloomScale: 0.5, ao: true, aa: 'smaa', agents: 600, terrainRes: 280, clouds: true, maxDpr: 2, scenery: 1 },
};
