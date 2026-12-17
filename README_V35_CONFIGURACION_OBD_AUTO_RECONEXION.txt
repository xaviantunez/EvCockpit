EV COCKPIT V35 — CONFIGURACIÓN OBD Y TELEMETRÍA MÁS LEGIBLE

Incluye V34: cantidad de señales próximas 0/1/2 y orientación apaisada predeterminada con opción libre.

CAMBIOS OBD
- La selección del vehículo y la autorización del adaptador se hacen desde Configuración > Conexión OBD.
- El usuario selecciona el vehículo y pulsa «Autorizar y conectar Vgate». La llamada a requestDevice ocurre directamente desde ese gesto, como exige Web Bluetooth.
- El identificador del dispositivo autorizado se conserva en localStorage.
- En aperturas posteriores se consulta navigator.bluetooth.getDevices() y se intenta reconectar al dispositivo previamente autorizado sin abrir el selector.
- Si el navegador no implementa getDevices(), revoca el permiso o no encuentra el dispositivo, la app informa en Configuración y permite volver a autorizarlo.
- El botón compacto del cockpit desconecta si está conectado; si no, abre directamente el apartado de configuración.
- El selector de vehículo deja de iniciar una conexión automáticamente: el usuario confirma con el botón de autorización.
- No se puede prometer reconexión silenciosa en todos los navegadores iOS/Bluefy; depende de la implementación Web Bluetooth y del permiso persistente del navegador.

LECTURA
- Aumentado el tamaño de las cifras de SOC y consumos.
- En apaisado, el botón OBD comparte fila con SOC, consumo instantáneo y medio.
- En vertical, el botón pasa a una fila inferior para conservar legibilidad.

VALIDACIÓN
- Revisar la primera autorización en el navegador real.
- Cerrar y volver a abrir la PWA con el Vgate encendido para confirmar getDevices() y GATT reconnect.
- Comprobar el flujo en Bluefy iOS y Chrome Android por separado.
- Verificar que la escala de los datos OBD no cambia; solo cambia su presentación.
