EV COCKPIT V33 — REGISTRO OBD EN GOOGLE SHEETS

INCLUIDO
- Captura solo cuando el enlace BLE está conectado y llegan respuestas válidas a uno o más DIDs (F22F/F228/F229; F231 como SOC alternativo).
- La frecuencia de registro es configurable: 1, 5, 10, 30 o 60 s (por defecto 5 s). Las consultas OBD internas siguen funcionando a su ritmo; se selecciona una muestra para registrar según el intervalo.
- Cada conexión BLE inicia un identificador de trayecto nuevo. Al desconectar se detiene la captura. No se crean datos GPS sustitutivos.
- Si no hay Internet, las muestras se conservan localmente con su timestamp de lectura y se intenta enviar al recuperar conexión.
- El receptor Apps Script añade filas, no cambia encabezados y deduplica event_id. Si no reconoce ningún encabezado, no escribe.
- Se guardan tanto los datos RAW como los valores convertidos: SOC, tensión, corriente, potencia y consumo instantáneo/medio. El Apps Script reconoce también los nuevos encabezados numéricos.

CONFIGURAR GOOGLE APPS SCRIPT
1. Abre https://script.google.com/ y crea un proyecto nuevo.
2. Copia el contenido de Google_Apps_Script_V33.gs en Code.gs.
3. En CONFIG, sustituye SECRET por una clave aleatoria larga (no reutilices contraseñas). SHEET_ID y SHEET_NAME ya apuntan al documento y pestaña facilitados.
4. Ejecuta testConfiguration y autoriza el acceso. Comprueba en el registro de ejecución los encabezados reconocidos.
5. Implementar > Nueva implementación > Aplicación web. Ejecutar como: tú. Quién tiene acceso: cualquiera. La clave SECRET limita las escrituras. Copia la URL terminada en /exec.
6. En EV Cockpit > Configuración > Registro OBD en Google Sheets, pega URL y la misma clave, activa el registro y guarda.

IMPORTANTE SOBRE LA HOJA PREPARADA
El script no crea otra pestaña ni añade columnas. Reconoce encabezados habituales (fecha/hora, ID viaje, vehículo, adaptador, F22F/F228/F229, DIDs, JSON e ID de evento). Si los encabezados de tu pestaña registro son distintos, el test mostrará qué campos ha reconocido; habrá que ajustar los alias antes de la primera prueba real. Mantén una copia de seguridad de la hoja.

LIMITACIÓN TÉCNICA DE LA PRUEBA
El navegador envía a Apps Script en modo no-CORS para evitar el preflight. El navegador no puede leer la respuesta de confirmación, por lo que la cola local considera enviado un lote cuando fetch completa el envío. El receptor deduplica por event_id si se reintenta, pero esta modalidad no permite mostrar confirmación transaccional desde la PWA. La prueba inicial debe verificar que aparecen filas en la pestaña.

INSTALACIÓN
Publica juntos index.html, app.js, obd.js, sheets-logger.js, charger.js, road-data.js, sw.js, manifest.json e iconos en GitHub Pages. Service Worker actualizado a v29.
