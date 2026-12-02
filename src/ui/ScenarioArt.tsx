import type { ScenarioId } from '../sim/data/scenarios';

/** Ilustraciones vectoriales de cada escenario para las tarjetas del menú. */
export function ScenarioArt({ id }: { id: ScenarioId }) {
  const sky: Record<ScenarioId, [string, string]> = { valle: ['#8EC5FF', '#CDEBFF'], isla: ['#4FC3FF', '#C8F2FF'], dunas: ['#FFB36B', '#FFE3A8'], fiordo: ['#4A57B8', '#A9B8FF'], bahia: ['#FF8A7A', '#FFD3A8'] };
  const [a, b] = sky[id];
  return (
    <svg viewBox="0 0 160 90" class="scen-art" aria-hidden="true">
      <defs><linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={a} /><stop offset="1" stop-color={b} /></linearGradient></defs>
      <rect width="160" height="90" fill={`url(#g-${id})`} />
      {id === 'valle' && <><path d="M0 60 L35 22 L62 50 L95 14 L130 48 L160 30 L160 90 L0 90Z" fill="#6FAE7A" /><path d="M35 22 L44 32 L28 32Z M95 14 L105 26 L86 26Z" fill="#fff" /><rect y="62" width="160" height="28" fill="#8CC66A" /></>}
      {id === 'isla' && <><rect y="58" width="160" height="32" fill="#1F8FB5" /><ellipse cx="80" cy="62" rx="58" ry="12" fill="#F7E7B5" /><ellipse cx="80" cy="58" rx="46" ry="9" fill="#86D06E" /><path d="M110 58 q4 -18 0 -24 M110 34 q-12 2 -16 8 M110 34 q12 0 16 8" stroke="#2E7D32" stroke-width="3" fill="none" /></>}
      {id === 'dunas' && <><circle cx="122" cy="26" r="12" fill="#FFF3C4" /><path d="M0 64 Q30 48 60 62 T120 58 T160 60 L160 90 L0 90Z" fill="#EBC184" /><path d="M0 74 Q40 62 80 72 T160 70 L160 90 L0 90Z" fill="#F4D49C" /></>}
      {id === 'fiordo' && <><path d="M0 70 L20 20 L45 55 L70 12 L100 50 L125 18 L160 58 L160 90 L0 90Z" fill="#5A6890" /><path d="M20 20 L28 34 L12 34Z M70 12 L80 28 L60 28Z M125 18 L134 32 L116 32Z" fill="#fff" /><rect y="68" width="160" height="22" fill="#2B3F7A" /><circle cx="30" cy="14" r="1.2" fill="#fff" /><circle cx="140" cy="10" r="1.2" fill="#fff" /><path d="M0 12 Q60 2 160 16" stroke="#7CFFB2" stroke-width="3" fill="none" opacity=".7" /></>}
      {id === 'bahia' && <><rect y="62" width="160" height="28" fill="#2F7FC2" />{[10, 24, 34, 50, 62, 78, 92, 104, 118, 132, 146].map((x, i) => <rect key={i} x={x} y={62 - (18 + ((i * 37) % 30))} width="11" height={18 + ((i * 37) % 30)} fill={i % 2 ? '#5D5FA8' : '#4A4C93'} />)}</>}
      {/* Avión saliendo */}
      <g transform="translate(18 46) rotate(-14)"><path d="M0 4 L26 2 Q32 2 32 4 Q32 6 26 6 L0 6Z" fill="#fff" /><path d="M10 4 L4 -6 L9 -6 L16 4Z M10 5 L4 13 L9 13 L16 5Z" fill="#fff" /><path d="M0 4 L-3 -3 L3 -3 L4 4Z" fill="#FF8A1F" /></g>
    </svg>
  );
}
