# HOLDLINE — Airport Tycoon para iPad (PWA)

## Misión (10 líneas)
1. Videojuego de gestión de aeropuertos (tycoon) jugable en iPad A16 11" como PWA instalada desde GitHub Pages.
2. Empiezas con un aeródromo regional diminuto y lo conviertes en un hub internacional en decenas de horas.
3. Prioridad 1: que sea un VIDEOJUEGO (bucle adictivo, decisiones con peso, feedback constante, táctil excelente).
4. Prioridad 2: visual realista y espectacular a 60 fps en A16 con escalado dinámico.
5. Prioridad 3: sistemas profundos sin repetición (5 fases, 5 especializaciones, 5 escenarios, campaña, sandbox).
6. La escala cambia el juego: control manual → delegación a IA por políticas.
7. Solo horizontal, táctil primero; extras Pencil/teclado/trackpad/mando.
8. Español e inglés completos. Cero marcas reales.
9. Offline, guardado robusto (IndexedDB versionado), actualizaciones con confirmación.
10. Honestidad: nada se marca hecho sin verificarlo ejecutándolo.

## Stack (decidido, no reabrir)
TypeScript strict + Vite · Three.js r187 `WebGPURenderer` + TSL (backend WebGPU o WebGL2) · Simulación ECS en Web Worker con tick fijo determinista (mensajes + transferibles, sin SharedArrayBuffer) · UI Preact + CSS · Web Audio procedural · Vitest + Playwright (Chromium; WebKit si está disponible).

## Reglas de trabajo (no negociables)
- Autonomía total: decidir, anotar en `docs/DECISIONS.md` y seguir.
- Nunca debilitar/desactivar tests; nunca marcar hecho sin verificar; sin placeholders/TODOs en lo entregado.
- Lo no verificable sin iPad físico va en "Sin verificar en dispositivo" de `docs/PROGRESS.md`.
- Commit + push tras cada tarea (Conventional Commits). Rama de trabajo: `claude/airport-tycoon-pwa-bad5vd` (hace de `dev`). Hitos estables → merge a `main` + tag `v0.x.0` (despliega Pages).
- Scripts multiplataforma (Node), nada de bash obligatorio en npm scripts.
- Comunicación con el dueño: SIEMPRE en español.

## Al empezar cualquier contexto nuevo
1. Leer `docs/PROGRESS.md` (diario + siguiente tarea) y `docs/DOD.md` (checklist).
2. Revisar `docs/DECISIONS.md` antes de reabrir cualquier decisión.

## Comandos
- `npm run dev` — servidor de desarrollo.
- `npm run check` — typecheck + lint + tests unitarios.
- `npm run build` — build de producción en `dist/` (genera SW con precaché versionado).
- `npm run e2e` — Playwright (humo, táctil, PWA). Requiere `npm run build` previo.
- `npm run shots` — capturas de las 4 cámaras de referencia en `shots/` (viewport 1180x820 DPR2).
- `npm run soak` — partida simulada larga acelerada (balance, bloqueos, memoria).
- Despliegue: push a `main` → GitHub Actions (`.github/workflows/deploy.yml`) → Pages en `/airport/`.
