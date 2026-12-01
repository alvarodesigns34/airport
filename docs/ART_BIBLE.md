# Art Bible — HOLDLINE

## Dirección
**Realismo de videojuego con acabado cinematográfico**, leído desde una cámara elevada (40–65° de inclinación, 150–2.000 m de distancia). Referencias de tono: fotografía aérea de aeropuertos regionales europeos al amanecer, luz rasante, asfalto con historia. La belleza nunca tapa la información: lo jugable (aviones, pistas, puestos, colas) tiene siempre más contraste y saturación que el decorado.

## Jerarquía de lectura
1. Aeronaves y su estado (anillos de progreso, luces).
2. Superficies operativas: pista (hormigón claro, marcas blancas), rodaje (asfalto oscuro, línea central amarilla), puestos (marcas amarillas y números).
3. Edificios (volúmenes limpios, cristal, acentos de color de la terminal).
4. Entorno (hierba, campos, relieve, agua): baja saturación, variación sutil.

## Paleta del mundo
| Elemento | Color base (lineal aprox.) | Notas |
|---|---|---|
| Hierba aeródromo | #5E7045 → #7C8656 | variación por ruido a 2 escalas, zonas secas ocres |
| Asfalto rodaje | #2B2D2F | parches más oscuros, grietas finas |
| Hormigón pista/plataforma | #8E8C86 | losas con juntas, marcas de goma en TDZ (#1C1C1C al 60%) |
| Marcas pista | #ECECE6 | |
| Marcas rodaje | #E3B21C | línea central, holdlines dobles |
| Terminal | hormigón #B9B4AA, cristal tintado azul-gris, acento cobre #B06A3B | |
| Agua | #1D4A5A profundo → #3B8C8C somero | |

## Iluminación por hora (referencias)
- **Amanecer (06:30)**: sol 4–8°, cálido #FFB27A, cielo rosado-azul, niebla baja ligera, sombras largas azuladas.
- **Mediodía (13:00)**: sol 60°, blanco neutro #FFF6E8, cielo azul profundo, sombras cortas nítidas, contraste alto.
- **Atardecer (19:30)**: sol 3–6°, naranja #FF8A4C, horizonte saturado, contraluz en fuselajes.
- **Noche con lluvia (23:00)**: luna fría tenue, cielo casi negro, suelo mojado con reflejos especulares de balizas y focos, bloom en luces, niebla de lluvia.
- Exposición y gradación: tone mapping AgX, LUT procedural por hora (temperatura, saturación, lift/gamma/gain) interpolada.

## Luces aeronáuticas (canon)
- Borde de pista: blanco. Umbral: verde. Fin de pista: rojo. Eje de rodaje: verde; borde de rodaje: azul. Aproximación: blanco con destellos secuenciales. PAPI: 4 luces rojo/blanco.
- Aeronaves: navegación roja (izquierda) y verde (derecha), blanca en cola; anticolisión roja (beacon) rotativa; estroboscópicas blancas en puntas de ala (doble destello); luces de aterrizaje blancas intensas en aproximación.

## Libreas (ficticias)
| Aerolínea | Fuselaje | Cola | Acento |
|---|---|---|---|
| Ventolera | blanco | azul petróleo #0F5466 con rosa de los vientos | línea gris |
| Cirrus Low | blanco | amarillo #F2C230 | morro amarillo |
| Atlántica Real | blanco | rojo granate #8E1B2C | panza gris |
| Solstice Air | gris perla | dorado #B89140 | franja dorada |
| Pacífico Norte | blanco | verde pino #1E5A43 | |
| Boreal Cargo | gris claro | naranja #E36A1E | |
| Tramontana Express | blanco | azul cobalto #2547A8 | franja doble |

## UI
- **Lenguaje**: software profesional de aviación (EFB, strips de ATC) con acabado de juego de lujo. Paneles sólidos (sin glassmorphism), filete de 1 px, esquinas de 10 px, sombra corta.
- **Tipografía**: pila del sistema (`-apple-system` → SF Pro en iPad, sin descarga). Cifras tabulares para todo número. Tamaños: 13 (etiqueta), 15 (cuerpo), 17 (título de panel), 28 (cifra destacada). Mayúsculas con tracking +6% para códigos de vuelo.
- **Color UI**: fondo panel #11171C (96%), superficie #18212A, filete #2A3642, texto #E8EEF2 / secundario #93A4B3, **ámbar** #FFB020 (acción principal/atención), **verde** #3DDC97 (válido/ok), **rojo** #FF5A4F (conflicto/peligro), **cian ATC** #5CC8E6 (información de tráfico). Modo daltónico: verde→azul #4AA3FF, rojo→naranja #FF8A1F + patrones/iconos.
- **Movimiento**: solo `transform` y `opacity`; curvas `cubic-bezier(.2,.8,.2,1)` 180–260 ms; números que cambian hacen "tick" con desplazamiento vertical; reducir movimiento desactiva desplazamientos.
- **Prohibido**: degradados morados, glassmorphism por defecto, tarjetas clónicas, emojis como iconos. Iconos SVG propios de trazo 1.75 px.
