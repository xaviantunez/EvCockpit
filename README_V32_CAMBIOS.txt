EV COCKPIT V32 — DIAGNÓSTICO OBD Y RECONEXIÓN BLE

Cambios sobre V31:
- Botón «Limpiar diagnóstico»: borra el registro visible y los resultados RAW/resumen de la prueba. No desconecta el adaptador ni borra datos de Google Sheets.
- Cada pulsación de «Ejecutar diagnóstico» inicia un registro nuevo y limpia primero el anterior. «Copiar diagnóstico» se conserva para guardar el registro antes de comenzar otra prueba.
- El registro contabiliza respuestas UDS positivas, negativas (7F) y consultas sin respuesta/timeout; el resumen evita interpretar SEARCHING/STOPPED como datos recibidos.
- Chrome Android: intenta recuperar el dispositivo BLE previamente autorizado mediante getDevices() y reconectar sin abrir el selector. Si el navegador no ofrece el dispositivo, conserva la selección manual.
- Se mantiene el nombre BLE anunciado por el dispositivo, separado de la plataforma del teléfono.
- Versión y caché del Service Worker actualizadas a V32.

Prueba recomendada:
1. Actualiza la PWA y abre EV Cockpit en Chrome Android.
2. Comprueba si recupera automáticamente el Vgate; si no, pulsa OBD y selecciónalo una vez.
3. Con el vehículo inmovilizado, en P y READY, abre Ajustes > Diagnóstico OBD.
4. Pulsa «Ejecutar diagnóstico» una sola vez.
5. Pulsa «Copiar diagnóstico» y comparte el registro completo.
6. Antes de otra prueba, puedes copiar el registro anterior o pulsar «Limpiar diagnóstico».

Limitaciones:
- La reconexión automática depende de que Chrome conserve el permiso BLE y exponga el dispositivo en getDevices(); Web Bluetooth no garantiza reconexión tras revocación del permiso, reinicio del Bluetooth o cierre del sistema.
- No se han cambiado la cabecera CAN 7A1 ni los DID F22F/F228/F229. No se envían tramas arbitrarias ni comandos de escritura.
- No se ha realizado una prueba física con el vehículo; requiere validación en el coche.
