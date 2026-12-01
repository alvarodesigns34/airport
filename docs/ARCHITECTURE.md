# Arquitectura

## Vista general
```
┌──────────────────────────── Hilo principal ─────────────────────────────┐
│ boot (main.tsx) → splash → calibración → Engine + UI + Audio + Input     │
│                                                                          │
│  UI (Preact, DOM)  ◄── estado UI (4 Hz, objeto plano) ──┐                │
│  Input (pointer events, gestos) ── comandos ──┐         │                │
│  Render (Three WebGPURenderer, TSL) ◄─ snapshots (transferibles, 30 Hz) │
│  Audio (Web Audio, buses)  ◄── eventos de sim + posiciones               │
│  Plataforma: SW, IndexedDB, ciclo de vida, wake lock, diagnóstico        │
└────────────────────────────────────────┬─────────────────────────────────┘
                     postMessage (comandos) │ ▲ postMessage (snapshot, ui, events, save)
┌──────────────────────────── Web Worker ──▼─┴─────────────────────────────┐
│ Sim: World (ECS SoA) + sistemas con tick fijo de 100 ms de juego,        │
│ PRNG con semilla, determinista. Sin DOM. También corre en Node (tests).  │
└──────────────────────────────────────────────────────────────────────────┘
```

## Directorios
- `src/sim/` — simulación pura (sin DOM, sin Three). `world.ts` estado, `ecs.ts` almacenes SoA, `systems/*` sistemas, `data/*` contenido (aeronaves, aerolíneas, edificios, escenarios, fases), `ground/*` grafo, A* y reservas, `worker.ts` bucle del worker, `protocol.ts` mensajes.
- `src/render/` — `Engine.ts` (renderer, pipeline de post, escalado dinámico, contabilidad de memoria), `world/*` (terreno, cielo, pista, edificios, aeronaves, vehículos, gente, luces, clima), `procedural/*` (geometrías y texturas generadas), `materials/*` (TSL).
- `src/ui/` — componentes Preact (HUD, tira de vuelos, construcción, paneles, ajustes, diagnóstico).
- `src/input/` — reconocedor de gestos multitáctil, cámara orbital, teclado/trackpad/mando/Pencil.
- `src/audio/` — síntesis procedural (motores, radio, ambiente, clima, música adaptativa), buses.
- `src/platform/` — Service Worker (registro y actualización), guardado (IndexedDB versionado + migraciones), ciclo de vida, wake lock, captador de errores, ajustes persistentes.
- `src/i18n/` — diccionarios `es`/`en` con comprobación de claves en tests.
- `tools/` — scripts Node (capturas, soak, generación de iconos, plugin SW).
- `tests/` — Vitest (sim, economía, grafo, guardado) y `e2e/` (Playwright).

## Simulación
- **Tick fijo**: 100 ms de juego por tick. Velocidad xN ejecuta N ticks por cada 100 ms reales (acumulador; máximo de ticks por paso para no entrar en espiral).
- **ECS SoA**: entidades con id estable; componentes en arrays tipados (posición, rumbo, velocidad, estado de vuelo, etc.) para aeronaves, vehículos y agentes. Datos de baja frecuencia (contratos, aerolíneas, edificios) en objetos planos serializables.
- **Determinismo**: PRNG sfc32 con semilla guardada en la partida; todos los sistemas consumen del mismo RNG en orden fijo. Test: dos ejecuciones con la misma semilla y comandos producen el mismo hash de estado.
- **Tráfico en tierra**: grafo (nodos/aristas) de pistas, salidas, calles de rodaje y puestos. A* con coste por longitud + penalización por giros. **Reserva de ruta completa** hasta el destino (puesto o punto de espera); se libera por detrás al pasar. Solo se espera en nodos "de espera" (puestos, puntos de espera, salidas de pista), nunca en mitad de una calle → sin bloqueos mutuos. Detector de bloqueos en tests largos.
- **Pasajeros**: cola agregada por instalación (números exactos para economía) + agentes visuales representativos (hasta N por preset) que siguen flow fields sobre la rejilla de la terminal.

## Protocolo worker ⇄ principal
- `snapshot` (≤30 Hz): `Float32Array` transferido con stride fijo por entidad (aeronaves, vehículos, agentes). El principal lo devuelve con `recycle` → **doble buffer** sin asignaciones por frame. Interpolación entre los dos últimos snapshots con `alpha`.
- `ui` (4 Hz): objeto plano con dinero, hora, clima, vuelos, objetivos, avisos.
- `events`: eventos puntuales (aterrizaje, go-around, construcción) para audio, partículas y números flotantes.
- `save`: el worker serializa el mundo cuando se le pide (autoguardado, visibilitychange, pagehide).
- Comandos: `{ t: 'clearLanding', id }`, `{ t: 'build', ... }`, etc. La construcción es reversible (pila de deshacer/rehacer en el worker).

## Render
- `WebGPURenderer` (backend WebGPU o WebGL2 forzado) + `RenderPipeline` TSL: escena → (GTAO opcional) → bloom → tonemapping AgX/ACES → gradación → FXAA/SMAA. Salida a resolución interna escalada.
- **Instancing masivo**: cada familia de aeronave = varias `InstancedMesh` (cuerpo, motores/hélices, tren, luces). Matrices compuestas en CPU desde el snapshot interpolado. Draw calls ≈ familias × partes, independientes del número de aviones.
- **Recursos**: creados una vez y reutilizados; ninguna textura/buffer se crea por frame. Contabilidad propia (`MemoryLedger`) de bytes de texturas, geometrías e instancias.
- **Pérdida de dispositivo/contexto**: se captura, se guarda la partida, se recrea el Engine sin recargar la simulación (el worker sigue vivo).

## Plataforma
- SW propio generado en build (`tools/vite-sw-plugin.ts`): precaché con lista de archivos hasheados y `VERSION`; `index.html` network-first; resto cache-first. Al detectar SW en espera → aviso "Nueva versión disponible" → solo al confirmar se envía `SKIP_WAITING` y se recarga.
- Guardado: IndexedDB `holdline` → store `saves` (slot, versión de formato, fecha, datos comprimidos con `CompressionStream` cuando existe). Migraciones encadenadas `vN → vN+1`. Exportar/importar como archivo `.holdline`.
- Ciclo de vida: `visibilitychange`/`pagehide` → pausa + autoguardado; `pageshow` → reanuda. Wake Lock mientras se juega.
