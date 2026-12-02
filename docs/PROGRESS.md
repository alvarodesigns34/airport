# Diario de progreso

## Estado actual
- **Cambio de dirección artística (2026-12-02, pedido por el dueño):** estilo videojuego estilizado (Art Bible v2) en lugar de realista.
- Jugable de punta a punta: simulación, torre/rampa, construcción, economía, eventos, rival, 5 escenarios, campaña y modo libre.
- Capa "juego": personajes (Marga, Tito, Nadia) con diálogos que reaccionan, estrellas por rotación, rachas con bonus, logros con ventajas, confeti y carteles, monedas que vuelan, informe diario con estrellas, menú con elenco y tarjetas ilustradas.
- Bloqueo externo: activar GitHub Pages (Settings → Pages → Source: GitHub Actions).

## Siguiente tarea concreta
- Crear el tag `v0.1.0` sobre `main` (este entorno rechaza subir tags). Después, más pulido visual.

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
- Fase 5 verificada en modo libre (`tests/phase5.test.ts`): dos pistas segregadas (llegadas por la principal, salidas por la paralela), 3+ puestos XL, contrato de aviones de dos pisos, 3 días simulados sin bloqueos (peor parada < 120 s).
- Presupuestos de render medidos con `npm run perf` (escenario bahía, cámaras noon/termnight, WebGL2/SwiftShader, commit 1e14bcb+):
  | Preset | Draw calls | Triángulos | Memoria ledger | Recursos nuevos en 20 frames |
  |---|---|---|---|---|
  | Ahorro | 59–60 (≤160) | 0,60 M (≤0,6 M) | 12,8 MB | 0 |
  | Equilibrado | 59–60 (≤260) | 0,86 M (≤1,2 M) | 13,8 MB | 0 |
  | Alto | 62–63 (≤340) | 0,92 M (≤2,0 M) | 16,0 MB | 0 |
  Antes del ajuste los tres presets superaban los triángulos (~2,0–2,1 M): 4 200 árboles de 222 triángulos proyectando sombra. Arreglo: copa low-poly (~130 triángulos), solo los árboles cercanos proyectan sombra y el bosque lejano se aclara en Ahorro (densidad 0,35).
- Simulación (`npm run bench`, partida de muestra bahía): paso medio 0,021 ms, p99 0,10 ms (presupuesto ≤1 ms aquí ⇒ ≤4 ms en A16 con factor ×4 asumido). Un pico aislado de 4,7 ms (GC/JIT), por debajo del paso de 100 ms.
- Auditoría QA independiente: hallazgos corregidos (guardado/carga con errores del worker, compras sin caja, ventajas solo en campaña, confirmación al sobrescribir partida, fugas GPU al reconstruir, Pencil real, SW que servía código nuevo sin confirmar).
- Equilibrio con soaks largos (bot estratégico, `npm run soak`), tras corregir: capacidad de pista medida, regreso de aerolíneas a los 10 días, compras que exigen caja, media de rodaje acotada, remolque en bloqueos de rampa, salvaguarda de 90/150 min en el punto de espera:
  | Escenario | Días | Fase final | Pax/día máx | Peor parada | Días sin vuelos |
  |---|---|---|---|---|---|
  | Bahía | 320 | 4 | 2 277 | 90 min | 0 |
  | Dunas | 120 | 4 | 3 929 | 120 min | 0 |
  | Fiordo | 120 | 4 | 4 137 | 90 min | 0 |
  | Isla | 160 | 3 | 1 447 | 110 min | 0 |
  | Valle | 120 | 3 | 1 565 | 110 min | 0 |
  El bot no es un jugador óptimo: no demuestra que la meta de fase 5 de Bahía (7 000 pax/día) sea alcanzable por él; la fase 5 sí está verificada en modo libre (`tests/phase5.test.ts`).
- Hito: fusionado a `main` (f3bb064). El workflow de despliegue compila bien, pero falla en `configure-pages` porque Pages no está activado («Create Pages site failed: Resource not accessible by integration»). El tag `v0.1.0` no se pudo subir: el proxy de este entorno corta el push de tags y prohíbe crearlos por la API.
- Reverificado tras los cambios de simulación: `npm run check` 15/15, e2e 10/10 (Chromium + WebKit), `npm run pwa` todo OK, `npm run perf` dentro de presupuesto (mismas cifras).
- Pages activado por el dueño: despliegue #4 en verde; la URL pública carga el menú sin errores y con SW. Arreglado el solape del subtítulo del botón «Sandbox» en inglés (verificado con captura).
