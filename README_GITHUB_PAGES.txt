EV Cockpit PWA — publicación en GitHub Pages

Sube el contenido de este ZIP a la raíz del repositorio EvCockpit y confirma los cambios. GitHub Pages publicará la nueva versión.

V28 incorpora búsqueda manual direccional de puntos de recarga consultando MITECO (CSV) y DGT (DATEX2), consolida ubicaciones próximas y usa cuatro instancias públicas de Overpass como respaldo. REVE se abre para comprobar disponibilidad dinámica; la API directa requiere una clave autorizada.

Aviso: los datos OSM son de ubicación y características, no de ocupación en tiempo real. La app no puede asegurar que un cargador esté libre.

La aplicación mantiene el cockpit sin navegación programada, los datos de carretera, detección iOS/Web Bluetooth y panel OBD BLE.

V24: panel del buscador de cargadores recolocado justo debajo del velocímetro y compactado para ocupar menos espacio.

V24: sustituye los archivos de la raíz del repositorio por el contenido de este ZIP. La búsqueda de cargadores se realiza manualmente desde Configuración y el resultado permite abrir Google Maps o Waze. No hay estado de ocupación en tiempo real.

V28: fuentes MITECO + DGT DATEX2 y respaldo Overpass; enlace a mapa REVE para comprobar estados dinámicos.
