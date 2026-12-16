EV COCKPIT V34 — CONFIGURACIÓN DE SEÑALES Y ORIENTACIÓN

CAMBIOS
- La cantidad de señales próximas en el sentido de marcha es configurable: 0, 1 o 2.
- Valor predeterminado: 2 señales.
- Con 0 señales se ocultan tanto el encabezado como el espacio del panel; la detección de vía y el resto de avisos siguen funcionando.
- La preferencia se guarda en localStorage y se aplica inmediatamente.
- Orientación predeterminada: apaisado (landscape).
- Opción Libre para permitir la orientación elegida por el dispositivo.
- Se utiliza Screen Orientation API cuando el navegador la soporta. Algunos navegadores, especialmente iOS/Safari, no permiten bloquear la orientación desde una página; en ese caso se informa al usuario y debe girar manualmente el dispositivo.
- El manifiesto mantiene orientation:any para no impedir que la opción Libre pueda funcionar; el bloqueo apaisado se solicita desde la aplicación.
- Caché del Service Worker: ev-cockpit-pwa-v34.

PRUEBAS
1. Abrir configuración y cambiar señales a 0: desaparece el título y el área de señales.
2. Cambiar a 1: se muestra como máximo una señal próxima.
3. Cambiar a 2: se muestran como máximo dos señales (valor por defecto en instalaciones nuevas).
4. Recargar: se mantienen las preferencias elegidas.
5. Orientación Apaisado: se intenta bloquear en horizontal; en navegadores que no soportan la API se muestra la limitación.
6. Orientación Libre: se llama a unlock() si está disponible.

La preferencia solo afecta a las señales próximas mostradas en el panel. El radar de velocidad conserva su panel independiente.
