# Presupuesto de rendimiento (hipótesis a validar)

Dispositivo: iPad A16 11" (GPU 4 núcleos, 6 GB RAM, 2360×1640, 60 Hz). Sin dispositivo físico disponible: todos los valores se miden de forma **relativa** (contadores del renderer y contabilidad propia) en Chromium/SwiftShader con el "limitador A16" (resolución interna + calidades del preset). Las cifras absolutas de fps del contenedor no son evidencia.

## Por preset
| Métrica | Ahorro (30 fps) | Equilibrado (60 fps) | Alto (60 fps) |
|---|---|---|---|
| Escala de resolución interna (sobre DPR 2) | 0,50–0,70 | 0,60–0,85 | 0,70–1,00 |
| Draw calls por frame (incl. sombras y post) | ≤ 160 | ≤ 260 | ≤ 340 |
| Triángulos en pantalla (pasada principal) | ≤ 0,6 M | ≤ 1,2 M | ≤ 2,0 M |
| Mapa de sombras | 1024² | 2048² | 3072² |
| AO | no | no | GTAO media resolución |
| Bloom | media res, 3 niveles | media res, 5 niveles | 5 niveles |
| AA | FXAA | FXAA | SMAA |
| Agentes pasajeros visibles | 120 | 300 | 600 |
| Memoria GPU estimada (ledger) | ≤ 250 MB | ≤ 400 MB | ≤ 600 MB |

## Globales
- Carga inicial hasta partida jugable: < 15 s con caché fría en wifi razonable. Primer contenido descargado < 30 MB (objetivo real: < 3 MB, todo procedural).
- Simulación en worker: ≤ 4 ms por paso de 100 ms de juego en fase 5 (medido en Node con ralentización ×4 asumida para A16 frente a escritorio).
- Sin asignación de buffers/texturas por frame en estado estable (verificado con el ledger: crecimiento 0 tras calentamiento).
- Soak: tiempo de frame medio de los últimos 60 s no debe superar en > 15 % al del primer minuto tras 30 min.
- Memoria JS total estimada < 350 MB (sin `performance.memory` en Safari: suma de arrays tipados del ledger + estimación de objetos de sim).

## Mediciones
Se anotan en `docs/PROGRESS.md` con fecha, commit, escena y preset.
