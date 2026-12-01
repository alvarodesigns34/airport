# Registro de decisiones

Formato: fecha · decisión · justificación.

## 2026-12-01
- **Nombre del juego: HOLDLINE** ("línea de espera", la marca pintada donde un avión debe detenerse antes de pista). Búsqueda web sin coincidencias con juegos existentes llamados así. Subtítulo: "Airport Tycoon".
- **Rama de trabajo**: el entorno exige desarrollar en `claude/airport-tycoon-pwa-bad5vd`; hace el papel de `dev`. Los hitos estables se fusionan a `main` (que despliega Pages) y se etiquetan `v0.x.0`, como pide el encargo.
- **Versiones**: Three 0.187.0, Vite 8.4, Preact 11.2, TypeScript 6.0.3 (no 7.x: typescript-eslint exige <6.1), Vitest 5.1, Playwright 1.63 (coincide con el Chromium preinstalado).
- **Entorno sin GPU**: el contenedor solo tiene SwiftShader (render por software). WebGL2 funciona; WebGPU funciona con `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader` en `localhost`. Consecuencia: las capturas son válidas para juicio visual (el resultado es correcto, solo lento) pero los fps NO son evidencia. El rendimiento se juzga con métricas relativas (draw calls, triángulos, píxeles, memoria contabilizada, ms CPU de simulación) y un "limitador A16" (resolución interna y calidades del preset). No hay forma de lanzar con GPU real aquí; documentado.
- **Service Worker propio** (no vite-plugin-pwa): un plugin de Vite genera `sw.js` al final del build con la lista de archivos con hash y la versión. Control total del flujo de actualización con confirmación, que es lo más delicado en iOS.
- **Escala temporal**: a x1, 1 segundo real = 1 minuto de juego (un día = 24 min reales). El movimiento físico de aeronaves está comprimido de forma coherente (velocidades visuales creíbles, no reales). Es el estándar del género y da sesiones de 10–20 min con ritmo.
- **Assets procedurales en código**: no hay servidor MCP de Blender. Aeronaves, vehículos, edificios, terreno y texturas se generan proceduralmente (geometría + materiales TSL + texturas generadas en runtime). Ventaja: descarga inicial mínima (< 2 MB), sin texturas KTX2 que transcodificar. KTX2 queda soportado en el pipeline para futuros assets descargados; hoy no hay ninguno.
- **Sombras**: una cascada direccional ajustada al frustum visible con snapping de texel (estable), en lugar de CSM de 3–4 cascadas: con cámara cenital-oblicua de tycoon la profundidad visible es acotada y una cascada bien ajustada cuesta 1/3. Resolución por preset.
- **Resolución dinámica**: se escala el pixel ratio interno (0.5–1.0 de DPR2) en escalones con histéresis cada ~1,5 s, y se reescala con FSR1/FXAA en la salida. Evita cambiar resolución por frame (crearía texturas → fugas en WebKit).
