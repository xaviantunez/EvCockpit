EV Cockpit - Publicación en GitHub Pages

Copia TODOS los archivos de este paquete directamente a la carpeta que GitHub Pages publica (normalmente la raíz del repositorio), manteniendo sus nombres y sin crear una carpeta adicional.

En GitHub: Settings > Pages > Deploy from a branch. Selecciona la rama y la carpeta que contiene index.html.

La PWA utiliza rutas relativas y está preparada para publicarse en una URL de proyecto como https://usuario.github.io/EvCockpit/.

Tras publicar, abre la URL HTTPS. En Android usa Chrome > menú > Instalar aplicación/Añadir a pantalla de inicio. En iPhone usa Safari > Compartir > Añadir a pantalla de inicio.

Para forzar la actualización de la versión instalada, cierra la PWA por completo y vuelve a abrirla. Si no se actualiza, borra los datos del sitio xaviantunez.github.io y vuelve a abrir la URL.


ACTUALIZACIONES POSTERIORES (v8 o superior)
Una vez instalada EV Cockpit, NO hay que volver a instalarla para cada cambio.
1. Sustituye los archivos del repositorio por los de la nueva versión y espera a que GitHub Pages publique.
2. Abre EV Cockpit o vuelve a ella desde segundo plano.
3. Si detecta una versión nueva, aparecerá «Nueva versión disponible».
4. Pulsa «Actualizar». La aplicación se recargará con la nueva versión conservando el icono y los datos locales.
La primera vez que se publique esta v8 sí tendrás que sustituir los archivos en GitHub como siempre, pero no desinstalar ni reinstalar la PWA.

NOTA OBD BLE (v9)
- Android: usar Chrome para que la página pueda solicitar acceso BLE.
- iPhone: para OBD, abrir la URL HTTPS directamente en Bluefy. La PWA abierta desde Safari o su icono de inicio no dispone de Web Bluetooth.
- El permiso BLE se solicita al pulsar «Conectar OBD»; no se debe intentar conectar el adaptador desde Ajustes de iOS.


VERSIÓN v10 — OBD BLE
- El footer debe mostrar V10 en naranja cuando los archivos nuevos estén cargados.
- Android: Chrome. iPhone: abrir la URL de GitHub Pages dentro de Bluefy y autorizar BLE al pulsar «Conectar OBD».
- El botón OBD permite conectar y desconectar manualmente el Vgate iCar Pro 2S. Al desconectar, el sondeo se detiene.
- Para la primera prueba, copiar el registro OBD y compartirlo para verificar las escalas de F22F/F228/F229.
