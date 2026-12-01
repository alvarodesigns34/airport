# Diario de progreso

## Estado actual
- Fase 0 completa salvo activación de Pages (bloqueo externo: el dueño debe elegir "GitHub Actions" en Settings → Pages; ver IPAD_INSTALL.md §0).
- Fase 1 (vertical slice) jugable de punta a punta: simulación determinista en worker, render 3D, UI táctil completa, audio, guardado.
- Pendiente para cerrar Fase 1 con calidad final: densidad visual (vehículos, gente, vegetación cercana), clima visible (lluvia/nieve), noche, pulido de terminal; tests de PWA offline/actualización.

## Siguiente tarea concreta
- Revisar resultado de la suite e2e Chromium+WebKit; luego vehículos de tierra visibles, pasajeros instanciados, partículas de lluvia/nieve y capturas de las 4 cámaras.

## Sin verificar en dispositivo (iPad físico)
- Todo lo relativo a rendimiento real en A16, Safari iPadOS 26, instalación en pantalla de inicio, Wake Lock y audio en iOS.

## Diario
### 2026-12-01
- Auditoría: repo con solo README de 9 bytes; se crea desde cero.
- Entorno: sin GPU (SwiftShader). WebGPU disponible solo con flags + localhost. Ver DECISIONS.
- Docs fundacionales: CLAUDE.md, GDD, ARCHITECTURE, ART_BIBLE, PERF_BUDGET, DOD, DECISIONS.
- Infra: Vite 8 + TS 6 strict + ESLint (prohíbe TODO/FIXME) + Vitest; SW propio generado en build; manifest + iconos generados con Chromium; workflows CI y Deploy.
  - Verificado: `npm run typecheck`, `npm run lint`, `npm test` (4/4), `npm run build` → `dist/sw.js` con precaché de 6 archivos.
- Simulación: grafo de tierra con puntos de espera, A*, reservas de ruta completa, máquina de estados de vuelo, economía, contratos, meteorología, eventos, objetivos, construcción con deshacer, agentes con flow fields, migraciones. Tests con jugador automático (determinismo, día completo, guardar/cargar).
  - Hallazgo con el jugador automático: bloqueo mutuo con una sola salida de pista → regla de "puesto libre" (DECISIONS).
  - Hallazgo: escala 1 s = 1 min daba ~1 movimiento/hora → escala 30 s/s (DECISIONS).
- Render: motor WebGPU/WebGL2 con bloom, gradación, FXAA/SMAA y escala dinámica; cielo, entorno PBR, terreno por escenario, marcas de pista en canvas, rodajes, plataforma, edificios, aviones procedurales instanciados con librea, tren, rotores y luces.
- UI: HUD, tira de vuelos con arrastrar a pista/puesto, construcción, paneles, menús, ajustes, diagnóstico (4 dedos / ?debug), informe diario, eventos.
- e2e (Chromium iPad): arranque sin errores, flujo completo aterrizaje→puesto→rodaje→despegue con la UI, gestos (pellizco/giro/inclinación), construcción con vista previa y deshacer, guardado tras ocultar + cierre brusco + continuar.
