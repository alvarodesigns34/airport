# Diario de progreso

## Estado actual
- **Cambio de dirección artística (2026-12-02, pedido por el dueño):** estilo videojuego estilizado (Art Bible v2) en lugar de realista.
- Jugable de punta a punta: simulación, torre/rampa, construcción, economía, eventos, rival, 5 escenarios, campaña y modo libre.
- Capa "juego": personajes (Marga, Tito, Nadia) con diálogos que reaccionan, estrellas por rotación, rachas con bonus, logros con ventajas, confeti y carteles, monedas que vuelan, informe diario con estrellas, menú con elenco y tarjetas ilustradas.
- Bloqueo externo: activar GitHub Pages (Settings → Pages → Source: GitHub Actions).

## Siguiente tarea concreta
- Medición de presupuestos de rendimiento, test de fase 5 en modo libre, README con capturas, auditoría QA independiente y fusión a `main` con tag `v0.1.0`.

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

### 2026-12-02
- Pivot a estilo estilizado: materiales toon, cielo pintado, paleta viva, aviones de juguete con contorno, árboles redondos, pasajeros cabezones, atrezo.
- UI de juego: tema v2, personajes con retrato vectorial, asesora con burbujas, celebraciones, logros (16) con recompensas, estrellas/rachas por rotación.
- Verificado:
  - `npm test` 12/12; e2e Chromium+WebKit iPad 10/10 (tras arreglar: bocadillo que tapaba "Deshacer", subtítulos que se perdían al re-montar, barra de construcción inestable).
  - `node tools/pwa-test.ts`: SW controla la página; carga sin conexión; nueva build → aviso; sin confirmar sigue la versión anterior; tras confirmar corre la nueva. Todo OK.
  - Soak 60 días en los 5 escenarios sin bloqueos (peor espera ≤170 min de juego), progresión hasta fase 3–4.
