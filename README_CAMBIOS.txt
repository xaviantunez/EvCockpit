EV COCKPIT — V14 · GEOCODIFICACIÓN INVERSA DE CALLES

CAMBIO PRINCIPAL

- Se añade geocodificación inversa con Nominatim/OpenStreetMap para obtener el nombre de la calle a partir de las coordenadas GPS, también cuando el vehículo está detenido.
- La consulta está limitada a una petición como máximo cada 15 segundos y solo se repite cuando la posición cambia al menos 35 metros.
- Se descartan respuestas tardías si la posición GPS ya se ha desplazado más de 80 metros.
- El nombre del segmento OSM asociado tiene prioridad cuando el matching es fiable. Si no existe un segmento asociado, se muestra el nombre obtenido por geocodificación inversa.
- El origen del nombre se puede consultar manteniendo/pulsando sobre el nombre de la vía (texto informativo del elemento).

SEGURIDAD DE LOS DATOS DE CIRCULACIÓN

- La geocodificación inversa solo aporta el nombre de la calle y una dirección descriptiva.
- NO confirma qué segmento se está siguiendo ni el sentido de circulación.
- Los límites de velocidad, señales próximas, radares y alertas continúan dependiendo del matching y seguimiento OSM existentes. No se generan límites ni señales a partir del nombre devuelto por el geocoder.
- No se ha añadido navegación por destinos ni lectura de rutas programadas.

PRIVACIDAD Y CONECTIVIDAD

- Para resolver el nombre de la calle se envían las coordenadas GPS al servicio público Nominatim de OpenStreetMap.
- La función requiere conexión a Internet. Si el servicio no responde, se conserva el último nombre válido hasta que se obtenga uno nuevo; no afecta al GPS, OBD, límites ni señales.
- Se usa el servicio público de Nominatim con consultas espaciadas. Para despliegues de gran volumen o uso intensivo se debe contratar/instalar un servicio de geocodificación propio.

CONSERVACIÓN

- Se conserva el panel OBD BLE, el seguimiento OSM, las señales, límites, avisos acústicos, pantalla activa y actualización automática.
- Footer actualizado a V14. Caché del Service Worker: ev-cockpit-pwa-v14.

PUBLICACIÓN

1. Descomprime el ZIP y sube todos los archivos a la raíz del repositorio GitHub Pages, sustituyendo los anteriores.
2. Haz commit y espera a que GitHub Pages complete el despliegue.
3. Abre EV Cockpit y pulsa “Actualizar” si aparece el aviso de nueva versión.
4. Comprueba que el footer muestra V14.

NOTA

No se ha realizado una prueba física en el vehículo ni se puede garantizar la cobertura exacta del geocoder en todas las ubicaciones. El nombre devuelto puede ser el de una vía cercana si el punto GPS cae en un aparcamiento, recinto privado o zona sin numeración/calle cartografiada.
