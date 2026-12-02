import { DataTexture, NearestFilter, RedFormat, UnsignedByteType } from 'three';
import { MeshToonNodeMaterial } from 'three/webgpu';

let ramp: DataTexture | null = null;
/** Rampa de 3 bandas (sombra, medio, luz) del sombreado cartoon. */
function gradient(): DataTexture {
  if (ramp) return ramp;
  ramp = new DataTexture(new Uint8Array([110, 190, 255]), 3, 1, RedFormat, UnsignedByteType);
  ramp.minFilter = ramp.magFilter = NearestFilter; ramp.generateMipmaps = false; ramp.needsUpdate = true;
  return ramp;
}

/** Material cartoon estándar del juego (Art Bible v2). */
export function toonMat(): MeshToonNodeMaterial {
  const m = new MeshToonNodeMaterial();
  m.gradientMap = gradient();
  return m;
}
