EV COCKPIT — V28 · MITECO + DGT DATEX2 directo + OSM + OSM

CAMBIOS
- El buscador manual consulta en paralelo el CSV público MITECO/RIPREE y el recurso DATEX2v3 publicado por el Punto de Acceso Nacional de la DGT.
- La integración DGT descarga directamente el fichero DATEX2 público electrolineras.xml del Punto de Acceso Nacional, evitando la consulta intermedia de metadatos CKAN.
- Se consolidan registros de MITECO y DGT situados a 75 m o menos para reducir duplicados; se completan campos vacíos con los datos de la otra fuente.
- El CSV MITECO se decodifica correctamente en UTF-16LE (con detección de BOM) y admite UTF-8/UTF-16BE como alternativa.
- El analizador DATEX2 se adapta a la jerarquía EnergyInfrastructureTablePublication: emplazamiento, coordenadas y atributos asociados.
- Si ambos catálogos fallan o no hay resultados por delante dentro del radio, se consultan las cuatro instancias públicas de Overpass en secuencia.
- Se mantiene el filtro de rumbo GPS ±65° y radio de 20 km, orden por distancia en línea recta y accesos Google Maps/Waze.
- Se añade acceso al mapa oficial REVE desde el resultado para verificar disponibilidad y precios cuando estén publicados. La pantalla incluye enlaces para solicitar la clave de API y consultar su documentación.
- Se diferencia expresamente catálogo estático de estado dinámico: ni MITECO ni el conjunto DATEX2 estático de la DGT confirman que un cargador esté libre.

REVE: LIMITACIÓN IMPORTANTE
- Mapa REVE dispone de una API externa oficial, documentada en https://www.mapareve.es/docs/api/external/v1 y solicita clave en https://www.mapareve.es/api-contacto.
- La API requiere cabecera x-api-key y está limitada a 5 peticiones por hora. La clave y las condiciones de uso deben ser autorizadas por REVE. La API no se invoca desde V28: se evita gastar cuota o simular una comprobación sin credenciales.
- Esta V28 NO llama a la API de REVE ni muestra estados libres/ocupados simulados: no se dispone de una clave autorizada para probarla y el límite de llamadas hace inadecuado probar endpoints a ciegas. El botón «Mapa REVE» abre el servicio oficial para verificar el punto.
- La API externa está sujeta a sus condiciones; la documentación pública indica un uso no comercial y atribución a Red Eléctrica de España.

LIMITACIONES / PRUEBA
- No se ha podido probar la descarga desde Bluefy/Chrome en un dispositivo real. MITECO y NAP DGT pueden bloquear CORS desde GitHub Pages; si fallan, la app informa del error en consola y continúa con las fuentes disponibles/Overpass.
- La estructura DATEX2 puede evolucionar; si el parser no reconoce coordenadas, la fuente DGT se considera fallida y no impide usar MITECO/OSM.
- Si fallan todos los servicios, el mensaje final muestra también los errores detectados en los catálogos oficiales y los errores HTTP/timeout de Overpass; no se atribuye automáticamente todo a un HTTP 502.
- La frecuencia del conjunto DGT está publicada como 24 horas. El catálogo MITECO se actualiza con frecuencia irregular.
- Los catálogos oficiales se mantienen en memoria durante 24 horas en la sesión para no volver a descargar los ficheros en cada búsqueda.
- La distancia es en línea recta; el rumbo GPS puede incluir puntos en carreteras paralelas.

FUENTES
- MITECO CSV: https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/Export
- Datos.gob.es MITECO: https://datos.gob.es/es/catalogo/e05068001-puntos-de-recarga-de-vehiculos-electricos
- DGT NAP dataset: https://nap.dgt.es/es/dataset/puntos-de-recarga-electrica-para-vehiculos
- DGT DATEX2 resource: https://nap.dgt.es/en/dataset/puntos-de-recarga-electrica-para-vehiculos/resource/55b71ea0-632f-4d25-986d-6ecad50a4b8f
- REVE map: https://www.mapareve.es/
- REVE API docs: https://www.mapareve.es/docs/api/external/v1
- REVE API key request: https://www.mapareve.es/api-contacto
- OpenStreetMap: https://www.openstreetmap.org/copyright

VERSIÓN
- V28: corrección de codificación CSV MITECO, descarga directa DGT DATEX2, parser de jerarquía EnergyInfrastructure y diagnóstico de fallos por fuente.
- V27. Service Worker cache: ev-cockpit-pwa-v27.

EV COCKPIT — V26 · CATÁLOGO OFICIAL MITECO + RESPALDO OSM

CAMBIOS
- El buscador manual consulta primero el CSV público de instalaciones de recarga del MITECO (RIPREE).
- Se intenta interpretar el CSV por nombres de columnas habituales para latitud/longitud y geometría; se normalizan acentos y separadores.
- Si el servidor oficial falla, bloquea CORS, devuelve un formato no reconocido o no se pueden extraer coordenadas, se activa automáticamente el respaldo OpenStreetMap/Overpass de V25 (cuatro instancias).
- La selección se filtra por rumbo GPS ±65 grados y un radio máximo de 20 km cuando existe rumbo válido; si no hay rumbo, se ordena por distancia.
- El resultado indica la fuente de procedencia y mantiene explícito que la disponibilidad no está confirmada.
- Se conserva el acceso a Google Maps y Waze, sin iniciar navegación programada dentro del cockpit.

LIMITACIONES / PRUEBA
- El catálogo MITECO es un inventario de ubicaciones y características; no equivale a disponibilidad en tiempo real.
- REVE publica información dinámica para puntos públicos de 43 kW o más, pero no se ha integrado una API de REVE: la información pública consultada describe su visor y su sistema de intercambio, no una API abierta de consulta para esta PWA.
- La DGT publica un conjunto DATEX2 de puntos de recarga con actualización indicada de 24 horas; se deja como posible segunda fase, porque requiere integrar y validar el XML DATEX2.
- La URL CSV del MITECO se consulta desde el navegador. Si su servidor no permite CORS, la PWA mostrará el intento fallido en consola y usará Overpass automáticamente.
- No se ha podido probar la descarga desde este entorno de desarrollo; hay que probarla en Bluefy/Chrome con conexión real.
- Los catálogos oficiales se mantienen en memoria durante 24 horas en la sesión para no volver a descargar los ficheros en cada búsqueda.
- La distancia es en línea recta; el rumbo GPS puede incluir puntos en carreteras paralelas.

FUENTES
- MITECO / RIPREE: https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/Export
- Catálogo datos.gob.es: https://datos.gob.es/es/catalogo/e05068001-puntos-de-recarga-de-vehiculos-electricos
- REVE: https://www.ree.es/es/transicion-ecologica/electrificacion/reve-puntos-de-recarga
- DGT NAP: https://nap.dgt.es/es/dataset/puntos-de-recarga-electrica-para-vehiculos
- OpenStreetMap: https://www.openstreetmap.org/copyright

VERSIÓN
- V28: corrección de codificación CSV MITECO, descarga directa DGT DATEX2, parser de jerarquía EnergyInfrastructure y diagnóstico de fallos por fuente.
- V26. Service Worker cache: ev-cockpit-pwa-v26.

EV COCKPIT — V25 · RESILIENCIA DE BÚSQUEDA OVERPASS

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
- V28: corrección de codificación CSV MITECO, descarga directa DGT DATEX2, parser de jerarquía EnergyInfrastructure y diagnóstico de fallos por fuente.
- V25. Service Worker cache: ev-cockpit-pwa-v25.

V24: panel del buscador de cargadores recolocado justo debajo del velocímetro y compactado para ocupar menos espacio.

V24:
- El botón Configuración abre una pantalla de funciones extra.
- El reset de contadores y el interruptor de alertas de voz están dentro de esa pantalla; la preferencia de voz queda guardada.
- La búsqueda de cargadores deja de ejecutarse automáticamente: se inicia manualmente desde Configuración y localiza el punto OSM más cercano en un radio de 20 km, sin filtrar por sentido de marcha.
- El resultado ofrece enlaces de navegación a Google Maps y Waze.
- Se elimina el panel automático de cargador debajo del velocímetro.
- OSM/Overpass no informa de ocupación en tiempo real; la distancia es en línea recta.


V25:
- Corrige fallos HTTP 502/saturación ampliando el failover a cuatro instancias públicas globales de Overpass: Private.coffee, z.overpass-api.de, lz4.overpass-api.de y maps.mail.ru.
- Cada instancia tiene un tiempo máximo de 16 segundos; un error HTTP, CORS, JSON inválido o timeout provoca el intento automático de la siguiente.
- Muestra el progreso de servidor (1/4…4/4) y un mensaje comprensible si todas las instancias fallan.
- Se mantiene búsqueda manual gratuita, sin clave API ni registro. Los servidores son comunitarios y no garantizan disponibilidad.
