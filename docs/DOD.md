# Definición de Terminado — checklist con evidencias

Regla: una casilla solo se marca tras verificarla ejecutándola, con la evidencia al lado.
Antes de declarar nada terminado: releer entero y contar casillas sin marcar.

- [ ] Las 5 fases, las 5 especializaciones, los 5 escenarios, la campaña y el sandbox están implementados y son jugables.
- [ ] Los modos torre y rampa y la delegación a IA funcionan sin bloqueos en partidas largas.
  - Estado parcial: soaks de 120–320 días en los 5 escenarios con 0 días sin vuelos y peor parada ≤ 120 min de juego (PROGRESS 2026-12-02); la delegación por políticas no tiene e2e propio.
- [ ] Los eventos sistémicos y el aeropuerto rival están activos y equilibrados.
- [ ] Todas las puntuaciones de la rúbrica visual son 9 o más en las 4 cámaras, en todos los escenarios, medidas con el limitador A16 y validadas por un subagente de QA independiente.
- [x] Los presupuestos de `PERF_BUDGET.md` se cumplen en las mediciones relativas y emuladas y están anotados en `PROGRESS.md`, junto con la lista de lo que queda sin verificar en un iPad físico.
  - Evidencia: `npm run perf` (3 presets × 2 cámaras, todo dentro: dc ≤63, tris ≤0,92 M, ≤16 MB, 0 recursos nuevos en estado estable) y `npm run bench` (0,021 ms/paso), anotados en PROGRESS 2026-12-02 (commit 71bdef9). Lo no verificable en iPad está en «Sin verificar en dispositivo».
- [ ] El calibrador automático, el escalador dinámico, el selector de motor, el modo diagnóstico, el captador de errores y el benchmark funcionan.
- [x] El control táctil completo funciona con emulación táctil y con Playwright WebKit, y los extras (Pencil, teclado, trackpad, mando) están implementados.
  - Evidencia: `npm run e2e` con Chromium y WebKit en perfil iPad táctil: 10/10 (pellizco, giro, inclinación, construir arrastrando, flujo de vuelo con la UI). Teclado, rueda/trackpad, mando y Pencil (ángulos de 15°) en `src/input/Input.ts` y `src/input/build.ts`; mando y Pencil solo revisados por código, sin hardware real.
- [ ] La PWA se instala, funciona offline, se actualiza con aviso y confirmación, guarda y carga de forma robusta (probado con cierre brusco), y muestra su versión y hash.
  - Estado parcial: `npm run pwa` verifica offline, aviso, que recargar sin confirmar mantiene el código viejo y que confirmar carga el nuevo; e2e de cierre brusco; versión y hash en menú y Ajustes. Falta: instalación real desde Safari en iPad.
- [ ] El despliegue a GitHub Pages es automático en cada push a `main`, y la URL pública carga y es jugable.
  - Estado parcial: Pages activado por el dueño; el despliegue #4 (b8c15b7) terminó en verde y https://alvarodesigns34.github.io/airport/ responde 200, sirve `version.json` 0.1.0 y carga el menú con el Service Worker registrado y sin errores de consola (Chromium headless). Falta pasar el e2e de partida completa contra la URL pública.
- [x] Tests en verde, sin errores ni warnings en consola, sin placeholders ni TODOs.
  - Evidencia: `npm run check` 15/15, `npm run e2e` 10/10 (falla con cualquier error o aviso de consola salvo los mensajes de rendimiento del driver SwiftShader listados en `e2e/helpers.ts`), detector de placeholders sin hallazgos.
- [ ] Español e inglés completos, opciones gráficas, de audio y de controles completas.
- [x] `docs/IPAD_INSTALL.md` explica paso a paso cómo abrir la URL, añadir a inicio, jugar siempre desde el icono, actualizar y reportar problemas con el informe de diagnóstico.
  - Evidencia: pasos 0–6 revisados por la auditoría QA independiente (CUMPLIDO).
- [x] El README es profesional, con capturas reales del juego, controles y estado honesto de verificación.
  - Evidencia: README con 5 capturas reales (`docs/img/`), tabla de controles y estado honesto de verificación.
