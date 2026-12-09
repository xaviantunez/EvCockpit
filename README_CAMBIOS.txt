EV COCKPIT — V24 · BUSCADOR GRATUITO DE PUNTOS DE RECARGA

CAMBIOS
- Se elimina la dependencia de TomTom y su clave API.
- Búsqueda gratuita de puntos de recarga mediante OpenStreetMap y servidores públicos de Overpass, sin registro, clave ni suscripción.
- Se mantienen los tres modos: buscar siempre, buscar bajo el umbral SOC configurado o no mostrar.
- Filtrado direccional: muestra estaciones situadas por delante, dentro de un cono de ±65° respecto al rumbo GPS, hasta 20 km.
- Presenta nombre, operador, conectores, potencia, capacidad y dirección cuando esos datos están disponibles en OSM.
- El botón «Mapa» abre la ubicación en Google Maps; no inicia una ruta ni modifica la navegación del cockpit.
- Consultas limitadas: refresco mínimo de 90 segundos y solo se repite antes si el vehículo se desplaza al menos 750 m o cambia el rumbo 35°. Se utiliza un servidor Overpass alternativo si el principal no responde.
- Atribución visible: OpenStreetMap contributors · ODbL.

LIMITACIONES IMPORTANTES
- OSM/Overpass informa de la ubicación y características registradas de los cargadores, pero no ofrece ocupación de conectores en tiempo real. V24 NO puede determinar si están libres, ocupados o averiados al llegar. Por eso el indicador se denomina «Punto de recarga por delante» y muestra «ocupación no publicada».
- La distancia se calcula en línea recta, no por la ruta real de carretera. El filtro direccional usa el rumbo GPS y puede incluir estaciones en carreteras paralelas.
- En modo «batería baja», el SOC debe estar disponible como porcentaje numérico validado en el panel OBD. Las escalas del DID F22F del Deepal siguen pendientes de validar; no se interpretan bytes RAW como porcentaje. En Tesla el SOC sigue pendiente de validar por CAN.
- Los servidores públicos Overpass son recursos compartidos; las consultas se limitan para evitar uso excesivo. Si no responden, se informa del error y se reintenta más adelante.

VERSIÓN
- V24. Service Worker cache: ev-cockpit-pwa-v23.

V24: panel del buscador de cargadores recolocado justo debajo del velocímetro y compactado para ocupar menos espacio.

V24:
- El botón Configuración abre una pantalla de funciones extra.
- El reset de contadores y el interruptor de alertas de voz están dentro de esa pantalla; la preferencia de voz queda guardada.
- La búsqueda de cargadores deja de ejecutarse automáticamente: se inicia manualmente desde Configuración y localiza el punto OSM más cercano en un radio de 20 km, sin filtrar por sentido de marcha.
- El resultado ofrece enlaces de navegación a Google Maps y Waze.
- Se elimina el panel automático de cargador debajo del velocímetro.
- OSM/Overpass no informa de ocupación en tiempo real; la distancia es en línea recta.
