EV COCKPIT V11 — PUBLICACIÓN EN GITHUB PAGES

Extrae todos los archivos de este ZIP y copia su contenido en la carpeta que publica GitHub Pages (normalmente la raíz del repositorio). Acepta sustituir los archivos existentes. Mantén juntos index.html, app.js, road-data.js, obd.js, sw.js, manifest.json e iconos.

Tras el commit, espera a que el despliegue de Pages termine. Abre la PWA y utiliza el aviso “Nueva versión disponible” → “Actualizar”. La versión V11 aparecerá en el footer.

Si el despliegue no finaliza, no repitas la subida completa: comprueba primero Actions y el estado del commit.


EV COCKPIT V12 - AJUSTE DEL PANEL OBD
- Panel OBD reducido: elimina las líneas RAW de la vista normal y compacta los cuatro indicadores y el control BLE.
- Panel de test oculto: cinco pulsaciones sobre el número de versión del pie de página lo muestran/ocultan.
- El panel de test presenta dispositivo, estado BLE, UUID de servicio y canales RX/TX, bytes RAW de F22F/F228/F229, registro y consulta manual de PIDs.
- El panel de test no se abre automáticamente y no altera el funcionamiento del GPS, mapas, señales ni alertas.
- Versión V12; caché del Service Worker actualizada a ev-cockpit-pwa-v12.
