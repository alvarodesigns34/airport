# Art Bible — HOLDLINE (v2: estilizado)

> Cambio de dirección pedido por el dueño (2026-12-02): **nada de realismo**. HOLDLINE debe parecer un videojuego chulo, con interfaz de juego, personajes y menús vistosos, no una simulación.

## Dirección
**Diorama de juguete con acabado de juego premium**: colores vivos y limpios, formas redondeadas y algo exageradas, sombreado cartoon de 3 tonos con sombras suaves y cielo de gradiente. Referencia de sensación: maquetas de juguete iluminadas con luz cálida. Cada avión, vehículo y persona tiene que leerse y "caer bien" de un vistazo.

## Reglas
1. **Lectura antes que detalle.** Siluetas claras y colores por función: pista gris pizarra, rodajes gris cálido, líneas amarillo limón, hierba verde manzana.
2. **Proporciones de juguete.** Aviones con fuselaje más grueso y morro redondo, personas cabezonas, vehículos rechonchos.
3. **Sombreado cartoon.** Material toon de 3 bandas, sin reflejos físicos; brillo especular solo como toque en fuselajes.
4. **Cielo pintado.** Gradiente de dos o tres colores por hora (sin cielo atmosférico) y nubes como formas suaves.
5. **La noche es mágica, no oscura.** Azul profundo saturado, luces con halo generoso y charcos de luz de colores.

## Paleta del mundo
| Elemento | Color |
|---|---|
| Hierba | #7BC86C → #5DAA55 (variación suave) |
| Tierra y campos | #E8C872, #C9A15B, #9BD17A |
| Pista | #4A5160, marcas #FFFFFF |
| Rodajes y plataforma | #8C8F99 / #B8BCC6, líneas #FFD43B |
| Agua | #3EC1D3 → #1F8FB5 |
| Terminal | blanco roto #F4F1EA, cristal turquesa #6FD3E0, acento coral #FF7A59 |

## Cielo por hora
- **Amanecer:** de #FFB38A (horizonte) a #8EC5FF; sol melocotón.
- **Día:** de #CDEBFF a #4FA8FF; sol blanco cálido.
- **Atardecer:** de #FF8A5B a #6B5BD6, con magenta en medio.
- **Noche:** de #2B2F77 a #0E1240, con estrellas.

## Interfaz
- **Estilo:** botones grandes y redondeados (radio de 16 px), colores sólidos y saturados, sombra marcada hacia abajo ("botón de juego"), iconos gruesos.
- **Tipografía:** `ui-rounded` (SF Pro Rounded en iPad), con pesos 700 y 800 para cifras y títulos.
- **Colores:** primario naranja #FF8A1F, cielo #2F9BFF, éxito #3FD17A, aviso #FFC83D, peligro #FF5B5B, paneles azul noche #1C2340 con borde #2E3A66.
- **Personajes:** retratos vectoriales propios.
  - Jefa de torre: **Marga**, auriculares naranjas; es la guía del tutorial.
  - Jefe de rampa: **Tito**, chaleco reflectante.
  - Directora comercial: **Nadia**.
  - Plantilla contratable: caras generadas a partir de una semilla.
- **Recompensas:** estrellas, confeti, banner de subida de fase, monedas que vuelan al contador y números flotantes grandes.
- **Movimiento:** rebotes cortos con *spring*. "Reducir movimiento" los desactiva.
