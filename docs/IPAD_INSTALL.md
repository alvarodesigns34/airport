# Instalar y jugar HOLDLINE en el iPad

URL del juego: **https://alvarodesigns34.github.io/airport/**

## 0. (Solo una vez, el dueño del repositorio) Activar GitHub Pages
El despliegue es automático, pero GitHub exige que el dueño active Pages una vez a mano (el token de los workflows no tiene permiso para crearlo):
1. En GitHub, abre el repositorio `alvarodesigns34/airport`.
2. **Settings** → **Pages** (menú izquierdo).
3. En **Build and deployment** → **Source**, elige **GitHub Actions**.
4. Ve a la pestaña **Actions**, abre el último "Deploy to GitHub Pages" y pulsa **Re-run all jobs** (o haz cualquier push a `main`).
5. A los 1–2 minutos la URL de arriba carga el juego.

## 1. Abrir el juego en Safari
1. Conecta el iPad a una wifi.
2. Abre **Safari** (tiene que ser Safari: en iPadOS solo Safari instala web apps de forma completa).
3. Escribe la URL **alvarodesigns34.github.io/airport** y espera a que aparezca la pantalla de HOLDLINE.

## 2. Añadir a la pantalla de inicio
1. Pulsa el botón **Compartir** (cuadrado con flecha hacia arriba, arriba a la derecha).
2. Desliza y pulsa **Añadir a pantalla de inicio**.
3. Comprueba que el nombre es **Holdline** y que **"Abrir como app web"** está activado (iPadOS 26).
4. Pulsa **Añadir**. Aparece el icono (avión sobre sol naranja con la línea de espera amarilla).

## 3. Jugar SIEMPRE desde el icono
- iPadOS guarda por separado los datos de Safari y los de la app instalada: **una partida empezada en Safari no aparece en el icono y viceversa**.
- Juega siempre desde el icono de inicio: pantalla completa, sin barras, y la partida se guarda allí.
- Gira el iPad en **horizontal**. En vertical verás un aviso para girarlo.
- La primera vez el juego hace una **calibración** corta (unos segundos) para elegir la calidad gráfica. Puedes cambiarla luego en **Ajustes → Gráficos**.
- Funciona **sin conexión** una vez abierto la primera vez con internet.

## 4. Actualizar a una versión nueva
- Cuando haya versión nueva, al abrir el juego (con internet) aparece el aviso **"Nueva versión disponible"**.
- Pulsa **Actualizar**: la partida se guarda y el juego se recarga con la versión nueva. Si prefieres seguir jugando, pulsa **Más tarde**; el aviso volverá.
- Para comprobar qué versión tienes: **Ajustes → Acerca de** muestra la versión y el código de build (por ejemplo `v0.2.0 · a1b2c3d`). Compáralo con el último commit de `main` en GitHub.
- Si algo va mal tras actualizar: cierra la app desde el selector de apps (desliza hacia arriba) y vuelve a abrirla.

## 5. Copias de seguridad de la partida
- **Ajustes → Partida → Exportar** guarda un archivo `.holdline` (puedes enviarlo a Archivos o iCloud Drive).
- **Importar** lo recupera (útil si borras la app o cambias de iPad).
- Borrar el icono de inicio **borra las partidas guardadas dentro de la app**: exporta antes.

## 6. Reportar un problema
1. Abre el **modo diagnóstico**: toca la pantalla con **cuatro dedos a la vez** (o abre la URL con `?debug`).
2. Verás fps, tiempo de frame, motor gráfico (WebGPU/WebGL2), memoria estimada, versión y errores capturados.
3. Pulsa **Copiar informe** y pégalo en un mensaje o en un issue de GitHub, junto con lo que estabas haciendo.
4. Para medir rendimiento: en el mismo panel pulsa **Benchmark (60 s)**, espera y haz una **captura de pantalla** de la tarjeta de resultados (botón superior + subir volumen).
5. Si el juego se vuelve lento tras mucho rato, el diagnóstico puede proponer **Reiniciar motor gráfico** o **Cambiar a WebGL2**: acepta, la partida se guarda antes.
