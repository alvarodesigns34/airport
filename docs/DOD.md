# Definición de Terminado — checklist con evidencias

Regla: una casilla solo se marca tras verificarla ejecutándola, con la evidencia al lado.
Antes de declarar nada terminado: releer entero y contar casillas sin marcar.

- [ ] Las 5 fases, las 5 especializaciones, los 5 escenarios, la campaña y el sandbox están implementados y son jugables.
- [ ] Los modos torre y rampa y la delegación a IA funcionan sin bloqueos en partidas largas.
- [ ] Los eventos sistémicos y el aeropuerto rival están activos y equilibrados.
- [ ] Todas las puntuaciones de la rúbrica visual son 9 o más en las 4 cámaras, en todos los escenarios, medidas con el limitador A16 y validadas por un subagente de QA independiente.
- [ ] Los presupuestos de `PERF_BUDGET.md` se cumplen en las mediciones relativas y emuladas y están anotados en `PROGRESS.md`, junto con la lista de lo que queda sin verificar en un iPad físico.
- [ ] El calibrador automático, el escalador dinámico, el selector de motor, el modo diagnóstico, el captador de errores y el benchmark funcionan.
- [ ] El control táctil completo funciona con emulación táctil y con Playwright WebKit, y los extras (Pencil, teclado, trackpad, mando) están implementados.
- [ ] La PWA se instala, funciona offline, se actualiza con aviso y confirmación, guarda y carga de forma robusta (probado con cierre brusco), y muestra su versión y hash.
- [ ] El despliegue a GitHub Pages es automático en cada push a `main`, y la URL pública carga y es jugable.
- [ ] Tests en verde, sin errores ni warnings en consola, sin placeholders ni TODOs.
- [ ] Español e inglés completos, opciones gráficas, de audio y de controles completas.
- [ ] `docs/IPAD_INSTALL.md` explica paso a paso cómo abrir la URL, añadir a inicio, jugar siempre desde el icono, actualizar y reportar problemas con el informe de diagnóstico.
- [ ] El README es profesional, con capturas reales del juego, controles y estado honesto de verificación.
