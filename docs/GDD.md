# HOLDLINE — Documento de Diseño de Juego (GDD)

## 1. Fantasía y promesa
Eres el director de un aeropuerto. Empiezas en un aeródromo con una pista corta, una caseta y dos avionetas al día, controlando tú mismo cada aterrizaje. Decenas de horas después diriges un hub internacional de dos pistas paralelas, con una plantilla de controladores y jefes de rampa a los que das **políticas**, no órdenes. El juego cambia de forma a medida que creces: primero eres controlador, luego gestor, luego estratega.

Sesión objetivo: 10–20 minutos (un "día" de juego dura 24 min a x1). Cada día cierra con un **parte diario** (ingresos, puntualidad, incidentes, objetivo cumplido) y abre un gancho (contrato nuevo, evento previsto, desbloqueo a punto).

## 2. Bucle principal
```
Tráfico llega (horario de aerolíneas + demanda) ─► Tú (o tu plantilla) das autorizaciones
   ▲                                                    │
   │                                                    ▼
Reputación/demanda ◄─ Pasajeros satisfechos ◄─ Escala en rampa (puerta, combustible, embarque)
   ▲                                                    │
   └── Inviertes (construir, contratar, contratos) ◄── Dinero (tasas + comercio)
```
- **Micro (segundos)**: autorizar aterrizaje, asignar puesto, autorizar despegue, evitar conflictos de pista.
- **Meso (minutos)**: construir puestos, calles de rodaje, módulos de terminal; aceptar o rechazar contratos; ajustar tasas.
- **Macro (horas)**: elegir especialización, cambiar de fase, competir con el aeropuerto rival, encadenar escenarios de campaña.

## 3. Tiempo
- x1: 1 s real = 1 min de juego. Velocidades: pausa, x1, x3, x10 (siempre visibles, abajo a la derecha).
- El tiempo físico (rodaje, aproximación) está comprimido de forma coherente para que se lea bien a x1.
- La simulación es determinista con semilla (tick fijo de 100 ms de juego; a x10 se ejecutan más ticks por frame).

## 4. Controles de tráfico (modo torre / modo rampa)
### Modo torre (llegadas y salidas)
- A la izquierda, **tira de progreso de vuelos** (fichas al estilo strips de ATC): llegadas arriba, salidas abajo, con cuenta atrás, tipo de aeronave y aerolínea.
- **Autorizar aterrizaje**: arrastrar la ficha (o el avión en el mundo) sobre la pista. También: tocar avión → botón grande "Autorizar aterrizaje".
- Si una llegada alcanza el **punto de decisión** sin autorización, o la pista está ocupada en el umbral, hace **motor y al aire** (go-around): pierde tiempo, consume combustible de la aerolínea (penalización de relación) y vuelve a la cola.
- **Ordenar espera**: deslizar una ficha arriba/abajo en la cola cambia la secuencia.
- **Toque largo** sobre un avión en final → menú radial: motor y al aire, prioridad, desvío a otro aeropuerto (cuesta reputación pero evita colapso).
- **Autorizar despegue**: aviones listos esperan en el punto de espera (la "holdline"); arrastrar la ficha a la pista o tocar "Despegue".
- Separación: dos operaciones en la misma pista requieren que la anterior haya liberado. Si se autoriza con pista ocupada, la torre lo marca en rojo antes de soltar (validación visual).

### Modo rampa (tierra)
- Tras aterrizar, el avión pide puesto: arrastrar el avión (o su ficha) a un **puesto de estacionamiento** compatible (tamaño). Puestos incompatibles se ven en rojo durante el arrastre.
- El rodaje se calcula con A* sobre el grafo de calles de rodaje con **reserva de segmentos** (no hay choques ni bloqueos mutuos; si no hay ruta libre, espera y se muestra el motivo).
- **Escala (turnaround)**: desembarque → limpieza/catering → combustible (requiere cisterna) → embarque. Cada fase visible como anillo de progreso sobre el avión. Vehículos de tierra con IA propia acuden.
- **Pushback** (fase 2+ con tractores): el avión sale marcha atrás.

### Delegación
Todo lo anterior puede delegarse contratando personal:
| Rol | Desbloqueo | Qué hace | Políticas que defines |
|---|---|---|---|
| Controlador de torre | Fase 3 (prueba desde fase 2 con becario) | Autoriza aterrizajes y despegues | Margen de separación (seguro/eficiente), prioridad (puntualidad / combustible / ruido nocturno), uso de pistas |
| Controlador de tierra | Fase 3 | Asigna puestos y rutas | Preferencia de puesto (cercanía / aerolínea / tamaño exacto), reserva para aerolíneas clave |
| Jefe de rampa | Fase 2 | Despacha vehículos y prioriza escalas | Prioridad de escala (puntualidad / coste), tamaño de flota activa |
| Director comercial | Fase 3 | Negocia contratos y tasas automáticamente | Agresividad de tasas, aerolíneas objetivo |
La **habilidad** (1–5) determina el ritmo de decisión y la tasa de errores (retrasos, go-arounds evitables, puestos mal asignados). Más habilidad = más salario. El jugador puede retomar el control manual en cualquier momento (toque en la ficha).

## 5. Progresión por fases
Cada fase introduce mecánicas NUEVAS, no solo números mayores. El paso de fase exige objetivos y se celebra con una secuencia cinemática corta.

| Fase | Aeronaves | Mecánicas nuevas | Requisito para avanzar |
|---|---|---|---|
| 1 Aeródromo | Avioneta (4), turbohélice regional (48–70) | Control manual completo, puestos en plataforma, terminal mínima (facturación, sala, cafetería, aseos), depósito de combustible y cisterna, hangar | 120 pax/día, reputación ≥ 45, un contrato cumplido 3 días |
| 2 Regional | Reactor regional (76–100), jet privado | Aerolínea low-cost, control de seguridad (colas), equipajes, ILS (baja visibilidad), balizamiento y operaciones nocturnas, ampliación de pista, jefe de rampa | 600 pax/día, reputación ≥ 55, ILS + balizamiento |
| 3 Nacional | Narrowbody (150–220) | Pasarelas (fingers), varias terminales, controladores IA contratables, sindicatos (moral, huelgas), quejas por ruido (curvas de ruido sobre el pueblo) | 2.000 pax/día, reputación ≥ 65, especialización elegida |
| 4 Internacional | Widebody (300–400), carguero | Aduanas/inmigración, duty free, terminal de carga, pistas reforzadas (PCN), slots | 5.000 pax/día, reputación ≥ 72 (segunda pista disponible desde esta fase) |
| 5 Hub | Dos pisos (500+) | Pasajeros en conexión (ventanas de conexión), alianzas, conexión ferroviaria, megaterminal | Fin de campaña del escenario: objetivo propio de cada mapa |

## 6. Especializaciones (fase 3+, en tensión)
Se elige una primaria (y en fase 5 una secundaria con penalización). Cada una aporta multiplicadores, edificios exclusivos y **cierra puertas**:
| Especialización | Gana | Pierde / tensión |
|---|---|---|
| Hub de conexiones | Pax en conexión +, alianzas, bonus por conexiones a tiempo | Low-cost se van (tasas altas), sensibilidad extrema a retrasos |
| Megahub de carga | Cargueros nocturnos muy rentables, terminal de carga XL | Ruido nocturno → quejas; pasajeros premium bajan |
| Base low-cost | Volumen enorme, aerolínea base fiel | Ingresos por pax bajos, comercio de lujo cae, premium imposible |
| Aeropuerto premium | Comercio y tasas altas, jets privados, lounges | Demanda total menor, exigencia de satisfacción alta |
| Aeropuerto verde | SAF, solar, vehículos eléctricos: costes energéticos bajos, subvenciones, reputación | Inversión inicial alta, cargueros antiguos penalizados, capacidad nocturna limitada |

## 7. Economía
- **Aeronáuticos**: tasa de aterrizaje (por tonelada), tasa por pasajero, estacionamiento por hora, slots (fase 4+), combustible (margen).
- **No aeronáuticos**: comercio, restauración, parking, alquiler de coches, publicidad, hotel. Dependen del tiempo de espera "libre" del pasajero en zona aire (tras seguridad) y de su satisfacción.
- **Costes**: personal (por rol y habilidad), mantenimiento (por edificio, crece con edad), energía (noche, clima frío), préstamos (interés).
- **Préstamos**: tres tamaños con tipos distintos; la reputación baja encarece.
- **Aerolíneas con personalidad** (ficticias): cada una tiene sensibilidad a precio, puntualidad y servicio; negocian contratos (n vuelos/día, tasas pactadas, puesto preferente), penalizan retrasos y amenazan con irse si su satisfacción cae (aviso con 3 días de margen).
- **Aeropuerto rival** (IA): compite por la demanda regional. Ajusta tasas, invierte y roba aerolíneas descontentas. Su estado se ve en el panel de mercado.

## 8. Pasajeros
- Agentes con flujo: acceso → facturación → (seguridad) → zona aire (comercio/restauración/aseos) → puerta → embarque. Flow fields sobre la rejilla de la terminal.
- Satisfacción por: colas, distancia caminada, asientos, aseos, comercio, retrasos, limpieza.
- En la vista 3D, la terminal se corta (cutaway) al acercar la cámara y se ven los pasajeros animados.

## 9. Eventos sistémicos (con causas legibles)
- **Meteorología simulada**: frentes que se ven venir en el pronóstico (3 días), niebla (requiere ILS / CAT III o desvíos), tormentas (cierres cortos, rayos), nieve (quitanieves + deshielo), viento con cambio de pista en uso (umbral activo cambia según componente de viento en cara).
- **Emergencias**: desvío médico (prioridad, ambulancia), impacto con aves (más probable con hierba alta y cerca de humedales → construir halcones/radares), fallo de motor (bomberos en posición).
- **Laborales**: huelga (anunciada cuando la moral < umbral y salarios bajos), inspección (si mantenimiento atrasado).
- **Mercado**: picos de demanda por eventos (festival, congreso), crisis de combustible, quiebra de aerolínea (si su salud financiera cae: aviso previo), apagón (sin generador → pista sin luces), estacionalidad por escenario.
- Cada evento muestra **por qué ocurre** ("Huelga: moral 28%, salario un 15% bajo media") y ofrece decisiones con coste.

## 10. Escenarios
| Escenario | Problema principal | Particularidades |
|---|---|---|
| Valle Alto (montaña) | Viento cruzado y relieve | Pista única orientada al valle, aproximación con ladera, viento racheado, nieve en invierno |
| Isla Coralina (turística) | Poco suelo, estacionalidad brutal | Agua por tres lados, ampliar = rellenar (caro), verano x3 demanda, huracanes |
| Dunas de Sal (desierto) | Calor reduce rendimiento | Temperatura alta → pista efectiva más corta y despegues nocturnos preferidos, tormentas de arena |
| Fiordo Norte (nórdico) | Nieve y noche larga | Días cortos en invierno, deshielo obligatorio, auroras, energía cara |
| Bahía Metrópolis (megaciudad costera) | Ruido y suelo carísimo | Toque de queda nocturno, quejas por ruido muy sensibles, demanda enorme, rival fuerte |

- **Campaña**: encadena los cinco (Valle Alto → Isla Coralina → Dunas de Sal → Fiordo Norte → Bahía Metrópolis); cada uno tiene objetivo final y otorga una **ventaja jugable** para el siguiente (p. ej. "Equipo de deshielo veterano").
- **Sandbox**: cualquier mapa, dinero configurable, fases desbloqueables, eventos opcionales.

## 11. Retención sin repetición
- Objetivos siempre visibles: **corto** (siguiente paso), **medio** (requisito de fase), **largo** (objetivo de escenario).
- Logros con recompensa jugable (descuentos de construcción, personal veterano, aerolínea fiel...).
- Decisiones morales/económicas en eventos (p. ej. desviar un vuelo médico a costa de un retraso de una aerolínea clave).
- Dificultad adaptativa: si encadenas días malos, la demanda sube más despacio; si dominas, el rival se vuelve más agresivo.
- Sin monetización, sin anuncios, sin compras.

## 12. Propiedad intelectual
Todo ficticio. Fabricantes: **Aerovance**, **Norrland Aero**, **Calder**, **Meridian Aircraft**. Aerolíneas: **Ventolera** (regional), **Cúmulo Low** (low-cost), **Atlántica Real** (bandera), **Pacífico Norte**, **Solstice Air** (premium), **Boreal Cargo**, **Tramontana Express**. Alianza: **Orbis**. Eventos: Festival Marea, Congreso Ibérico de Tecnología.

## 13. Interfaz
- Borde izquierdo: tira de vuelos. Borde derecho: barra vertical de herramientas (construir, personal, finanzas, aerolíneas, capas de datos). Esquina inferior derecha: velocidades del tiempo. Esquina superior: dinero, reputación, día/hora, clima. Centro libre.
- Capas de datos: congestión, flujo de pasajeros, satisfacción, ruido y rentabilidad por zona.
- Deshacer/rehacer siempre visibles en modo construcción.
