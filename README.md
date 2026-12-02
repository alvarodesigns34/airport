# HOLDLINE

**Tycoon de aeropuertos para iPad, jugable como web app (PWA).** Empiezas con un aeródromo de una pista y dos puestos en un valle y, partida a partida, lo conviertes en un hub internacional con dos pistas segregadas, terminales enormes y aviones de dos pisos. Táctil primero, en horizontal, funciona sin conexión.

> Jugar: **https://alvarodesigns34.github.io/airport/** · Instalación en iPad paso a paso: [docs/IPAD_INSTALL.md](docs/IPAD_INSTALL.md)

![Partida en curso](docs/img/game.png)

| Menú principal | Elegir escenario |
|---|---|
| ![Menú](docs/img/menu.png) | ![Escenarios](docs/img/scenarios.png) |

| Atardecer | Noche con lluvia |
|---|---|
| ![Atardecer](docs/img/dusk.png) | ![Noche](docs/img/night.png) |

## Qué es el juego
- **Construye**: pistas, calles de rodaje, puestos de estacionamiento (S a XL), terminales, torre, hangares, aparcamientos, combustible. Todo táctil: arrastrar para trazar, deshacer, demoler con reembolso.
- **Opera**: aviones reales en vuelo y en tierra (aproximación, aterrizaje, rodaje con reservas de nodos, *pushback*, despegue). Controlas a mano o delegas en la IA de torre y plataforma por políticas.
- **Gestiona**: contratos con aerolíneas (inventadas), tasas, préstamos, personal, satisfacción, reputación, ruido, clima y eventos con decisiones.
- **Engancha**: estrellas por cada rotación, rachas con bonus, 16 logros con recompensas, informe diario con estrellas, personajes que te aconsejan y celebraciones.
- **5 fases** (Aeródromo → Regional → Nacional → Internacional → Hub), **5 especializaciones** (hub de conexiones, carga, low-cost, premium, verde), **5 escenarios** (Valle, Isla, Dunas, Fiordo, Bahía) con aeropuerto rival, **campaña** y **modo libre**.
- Español e inglés completos. Sin marcas reales.

## Controles
| Acción | Táctil (iPad) | Teclado / trackpad | Mando |
|---|---|---|---|
| Mover la cámara | Arrastrar con un dedo | WASD o flechas | Stick izquierdo |
| Zoom | Pellizcar | Rueda / pellizco del trackpad, `+` `-` | Gatillos |
| Girar e inclinar | Girar dos dedos / arrastrar dos dedos en vertical | Q/E girar, R/F inclinar | Stick derecho |
| Seleccionar vuelo o edificio | Tocar | Clic | LB/RB para recorrer vuelos |
| Orden principal (aterrizar, rodar, despegar) | Botón de la ficha o arrastrar la ficha a pista/puesto | Clic en el botón | A (vuelo más urgente) |
| Construir | Botón Construir, elegir pieza, arrastrar para trazar | B abre construir, ⌘/Ctrl+Z deshacer, ⌘/Ctrl+Y rehacer | — |
| Velocidad | Pausa, x1, x3, x10 | Espacio pausa, 1/2/3 | Start pausa |
| Cancelar / cerrar | Tocar fuera | Esc | B |
| Diagnóstico | Tocar con 4 dedos o `?debug` | F3 o Mayús+D | — |

Con Apple Pencil las calles de rodaje se trazan con ángulos de 15° (con el dedo, de 45°).

## Técnica
TypeScript estricto + Vite · Three.js r187 `WebGPURenderer` (WebGPU o WebGL2) con materiales *toon* y contorno · simulación determinista en Web Worker (tick fijo, RNG sembrado) · UI Preact · audio procedural Web Audio · guardado en IndexedDB versionado con migraciones, exportar/importar · Service Worker con precaché versionada y actualización solo tras confirmar. Todo el arte es procedural: no se descarga ningún modelo ni textura.

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run check` | Typecheck + lint + detector de placeholders + tests unitarios |
| `npm run build` | Build de producción en `dist/` con Service Worker |
| `npm run e2e` | Playwright: humo, táctil, guardado, flujo de juego (requiere build + `npm run preview`) |
| `npm run pwa` | Prueba extremo a extremo de PWA: sin conexión y actualización con confirmación |
| `npm run perf` | Draw calls, triángulos y memoria por preset frente al presupuesto |
| `npm run bench` | Coste por paso de la simulación |
| `npm run soak` | Partidas largas aceleradas con un bot en los 5 escenarios |
| `npm run shots` | Capturas de las cámaras de referencia |

Despliegue: push a `main` → GitHub Actions → GitHub Pages en `/airport/`.

## Estado de verificación (honesto)
Verificado ejecutándolo en este repositorio (Linux, Chromium con render por software y WebKit de Playwright):
- Tests unitarios y de simulación, incluida la fase 5 con dos pistas; soaks de 60 días en los 5 escenarios.
- E2E en perfil iPad (Chromium y WebKit), guardado tras cierre abrupto, PWA sin conexión y actualización con confirmación.
- Presupuestos de render y de simulación medidos (ver `docs/PROGRESS.md`).

**Sin verificar en un iPad físico**: fps reales en A16, comportamiento táctil real, instalación desde Safari, backend WebGPU en Safari y audio en iPadOS. La lista completa está en [docs/PROGRESS.md](docs/PROGRESS.md) («Sin verificar en dispositivo»).

## Documentación
[GDD](docs/GDD.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Biblia de arte](docs/ART_BIBLE.md) · [Presupuesto de rendimiento](docs/PERF_BUDGET.md) · [Decisiones](docs/DECISIONS.md) · [Definición de hecho](docs/DOD.md) · [Progreso](docs/PROGRESS.md) · [Créditos](CREDITS.md)
