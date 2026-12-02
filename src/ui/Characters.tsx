/**
 * Personajes del juego: retratos vectoriales propios (Art Bible v2).
 * Marga (jefa de torre, guía), Tito (jefe de rampa), Nadia (directora comercial)
 * y caras generadas por semilla para la plantilla contratable.
 */
export type Mood = 'happy' | 'talk' | 'worried' | 'wow';
export interface Look { skin: string; hair: string; hairStyle: 0 | 1 | 2 | 3; shirt: string; accent: string; glasses: boolean; headset: boolean; vest: boolean }

export const MARGA: Look = { skin: '#F2C29B', hair: '#5B3426', hairStyle: 1, shirt: '#2F9BFF', accent: '#FF8A1F', glasses: false, headset: true, vest: false };
export const TITO: Look = { skin: '#C98E64', hair: '#1E1A1A', hairStyle: 0, shirt: '#FF8A1F', accent: '#FFE14D', glasses: false, headset: false, vest: true };
export const NADIA: Look = { skin: '#8D5A3F', hair: '#2A1C16', hairStyle: 2, shirt: '#7B5CFF', accent: '#FFC83D', glasses: true, headset: false, vest: false };

const SKINS = ['#F6D2B8', '#F2C29B', '#D9A07A', '#C98E64', '#A86F4A', '#8D5A3F', '#6B4430'];
const HAIRS = ['#1E1A1A', '#3B2A20', '#5B3426', '#8A5A2B', '#C9A15B', '#D9D9D9', '#B0412E'];
const SHIRTS = ['#2F9BFF', '#FF8A1F', '#3FD17A', '#7B5CFF', '#FF5B5B', '#17A2B8', '#FFC83D'];

/** Cara determinista a partir de una semilla (plantilla contratada). */
export function lookFromSeed(seed: number, role: string): Look {
  let s = seed * 2654435761 >>> 0;
  const r = (n: number) => { s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0; return s % n; };
  return { skin: SKINS[r(SKINS.length)]!, hair: HAIRS[r(HAIRS.length)]!, hairStyle: r(4) as Look['hairStyle'], shirt: SHIRTS[r(SHIRTS.length)]!, accent: '#FFFFFF', glasses: r(4) === 0, headset: role === 'tower' || role === 'ground', vest: role === 'ramp' };
}

export function Portrait({ look, mood = 'happy', size = 72, ring }: { look: Look; mood?: Mood; size?: number; ring?: string }) {
  const L = look;
  const mouth = mood === 'happy' ? 'M40 70 Q50 79 60 70' : mood === 'talk' ? 'M43 70 Q50 78 57 70 Q50 74 43 70Z' : mood === 'worried' ? 'M42 74 Q50 68 58 74' : 'M45 69 a5 6 0 1 0 10 0 a5 6 0 1 0 -10 0';
  const brows = mood === 'worried' ? ['M33 45 L43 48', 'M57 48 L67 45'] : mood === 'wow' ? ['M33 42 L43 41', 'M57 41 L67 42'] : ['M34 45 L43 44', 'M57 44 L66 45'];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" class="portrait" aria-hidden="true">
      <circle cx="50" cy="50" r="49" fill={ring ?? '#2E3A66'} />
      <clipPath id={`clip-${size}`}><circle cx="50" cy="50" r="46" /></clipPath>
      <g clip-path={`url(#clip-${size})`}>
        <rect width="100" height="100" fill="#3A4A86" />
        {/* Torso */}
        <path d="M14 100 Q16 78 50 76 Q84 78 86 100Z" fill={L.shirt} />
        {L.vest && <path d="M24 100 L30 82 L42 80 L42 100Z M76 100 L70 82 L58 80 L58 100Z" fill="#FFE14D" />}
        {L.vest && <path d="M27 90 L41 89 M59 89 L73 90" stroke="#C9CED6" stroke-width="3" />}
        <path d="M42 77 L50 86 L58 77" fill="none" stroke={L.accent} stroke-width="3" stroke-linecap="round" />
        {/* Cuello y cabeza */}
        <rect x="43" y="64" width="14" height="14" rx="5" fill={L.skin} />
        {L.hairStyle === 2 && <path d="M20 52 Q18 18 50 16 Q82 18 80 52 L80 78 Q66 70 66 58 L34 58 Q34 70 20 78Z" fill={L.hair} />}
        <ellipse cx="50" cy="50" rx="21" ry="24" fill={L.skin} />
        <circle cx="29" cy="52" r="5" fill={L.skin} /><circle cx="71" cy="52" r="5" fill={L.skin} />
        {/* Pelo */}
        {L.hairStyle === 0 && <path d="M29 44 Q28 22 50 22 Q72 22 71 44 Q66 32 50 33 Q34 32 29 44Z" fill={L.hair} />}
        {L.hairStyle === 1 && <path d="M28 50 Q24 20 50 20 Q78 20 72 50 Q70 34 56 30 Q44 38 30 38Z" fill={L.hair} />}
        {L.hairStyle === 1 && <circle cx="72" cy="30" r="8" fill={L.hair} />}
        {L.hairStyle === 2 && <path d="M29 42 Q32 24 50 24 Q68 24 71 42 Q60 30 50 34 Q40 30 29 42Z" fill={L.hair} />}
        {L.hairStyle === 3 && <path d="M30 40 Q32 26 50 26 Q68 26 70 40 Q50 30 30 40Z" fill={L.hair} />}
        {/* Ojos y cejas */}
        <ellipse cx="42" cy="53" rx="3.2" ry={mood === 'wow' ? 4.4 : 3.8} fill="#1C2340" /><ellipse cx="58" cy="53" rx="3.2" ry={mood === 'wow' ? 4.4 : 3.8} fill="#1C2340" />
        <circle cx="43.2" cy="51.6" r="1.1" fill="#fff" /><circle cx="59.2" cy="51.6" r="1.1" fill="#fff" />
        <path d={brows[0]} stroke={L.hair} stroke-width="2.6" stroke-linecap="round" /><path d={brows[1]} stroke={L.hair} stroke-width="2.6" stroke-linecap="round" />
        {L.glasses && <g fill="none" stroke="#1C2340" stroke-width="2"><circle cx="42" cy="53" r="7" /><circle cx="58" cy="53" r="7" /><path d="M49 53 L51 53" /></g>}
        <circle cx="36" cy="62" r="3.5" fill="#FF8A8A" opacity="0.45" /><circle cx="64" cy="62" r="3.5" fill="#FF8A8A" opacity="0.45" />
        <path d={mouth} fill={mood === 'talk' || mood === 'wow' ? '#7A2E2E' : 'none'} stroke="#7A2E2E" stroke-width="2.4" stroke-linecap="round" />
        {/* Auriculares de torre */}
        {L.headset && <g><path d="M27 50 Q26 18 50 18 Q74 18 73 50" fill="none" stroke="#1C2340" stroke-width="4" /><rect x="21" y="44" width="9" height="15" rx="4" fill={L.accent} /><rect x="70" y="44" width="9" height="15" rx="4" fill={L.accent} /><path d="M25 58 Q30 70 42 69" fill="none" stroke="#1C2340" stroke-width="2.5" /><circle cx="43" cy="69" r="2.5" fill="#1C2340" /></g>}
      </g>
    </svg>
  );
}

export const CHARACTERS = {
  marga: { look: MARGA, name: 'Marga', role: 'char.marga' },
  tito: { look: TITO, name: 'Tito', role: 'char.tito' },
  nadia: { look: NADIA, name: 'Nadia', role: 'char.nadia' },
} as const;
export type CharId = keyof typeof CHARACTERS;
