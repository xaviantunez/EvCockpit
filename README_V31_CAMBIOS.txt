EV COCKPIT V31 — MEJORAS DE INTERFAZ Y DIAGNÓSTICO BLE

Cambios sobre V30:
- Indicador V31 visible en la barra superior, con contraste y tamaño legibles. Cinco pulsaciones (o Enter/Espacio con foco) abren el panel de diagnóstico OBD.
- Botón «↙ Ventana» que aparece cuando la página está realmente en Fullscreen API y permite salir mediante document.exitFullscreen(). Si el navegador/PWA no ofrece esa API o el sistema gestiona el modo inmersivo por su cuenta, no puede garantizarse una salida desde la página.
- El diagnóstico identifica el sistema operativo del teléfono por separado del adaptador. El registro incluye el nombre BLE anunciado por el dispositivo realmente seleccionado.
- No se fuerza Android-Vlink ni IOS-Vlink: el nombre de los ajustes Bluetooth del sistema puede diferir del nombre anunciado por BLE. En Android, el dispositivo visible como Android-Vlink podría ser una modalidad/perfil distinto del endpoint BLE; esta versión no presupone que ambos nombres sean intercambiables.
- Se conserva el selector BLE amplio del navegador para que el usuario elija el dispositivo anunciado realmente.
- Caché del service worker actualizada a V31.

IMPORTANTE SOBRE LA PRUEBA OBD:
- La conexión BLE y la identificación ELM no prueban por sí solas que haya comunicación con la ECU.
- Los DIDs F22F/F228/F229 y la cabecera 7A1 siguen pendientes de validar. No se convierten bytes RAW ni se inventan valores.
- Repetir la prueba con el vehículo en READY, estacionado en P y con el freno aplicado.
- Para liberar el adaptador, desconectar desde el botón OBD de EV Cockpit antes de abrir otra aplicación.

DESPLIEGUE:
1. Extraer todo el contenido del ZIP.
2. Sustituir los archivos de la raíz del repositorio GitHub Pages por los incluidos en este ZIP, manteniendo la estructura.
3. Confirmar que index.html, obd.js y sw.js quedan en la raíz publicada.
4. Abrir la PWA y aceptar la actualización si aparece el aviso. Si conserva recursos antiguos, cerrar la PWA y volver a abrirla tras actualizar.
5. En Android, seleccionar el dispositivo que el navegador muestre en su selector BLE. No vincular/desvincular perfiles a ciegas ni asumir que Android-Vlink clásico es el mismo endpoint BLE.
