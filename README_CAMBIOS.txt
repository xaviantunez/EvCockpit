EV COCKPIT — V20 · DETECCIÓN DE COMPATIBILIDAD WEB BLUETOOTH EN IOS

CAMBIO PRINCIPAL

- Se añade geocodificación inversa con Nominatim/OpenStreetMap para obtener el nombre de la calle a partir de las coordenadas GPS, también cuando el vehículo está detenido.
- La consulta está limitada a una petición como máximo cada 15 segundos y solo se repite cuando la posición cambia al menos 35 metros.
- Se descartan respuestas tardías si la posición GPS ya se ha desplazado más de 80 metros.
- El nombre del segmento OSM asociado tiene prioridad cuando el matching es fiable. Si no existe un segmento asociado, se muestra el nombre obtenido por geocodificación inversa.
- El origen del nombre se puede consultar manteniendo/pulsando sobre el nombre de la vía (texto informativo del elemento).

SEGURIDAD DE LOS DATOS DE CIRCULACIÓN

- La geocodificación inversa solo aporta el nombre de la calle y una dirección descriptiva.
- NO confirma qué segmento se está siguiendo ni el sentido de circulación.
- Los límites de velocidad, señales próximas y radares continúan dependiendo del matching y seguimiento OSM existentes. No se generan límites ni señales a partir del nombre devuelto por el geocoder. Las alertas de exceso solo se activan con límites explícitos confirmados por OSM.
- No se ha añadido navegación por destinos ni lectura de rutas programadas.

PRIVACIDAD Y CONECTIVIDAD

- Para resolver el nombre de la calle se envían las coordenadas GPS al servicio público Nominatim de OpenStreetMap.
- La función requiere conexión a Internet. Si el servicio no responde, se conserva el último nombre válido hasta que se obtenga uno nuevo; no afecta al GPS, OBD, límites ni señales.
- Se usa el servicio público de Nominatim con consultas espaciadas. Para despliegues de gran volumen o uso intensivo se debe contratar/instalar un servicio de geocodificación propio.

CONSERVACIÓN

- Se conserva el panel OBD BLE, el seguimiento OSM, las señales, límites, avisos de radar, pantalla activa y actualización automática.
- Si no se consigue asociar con fiabilidad un segmento OSM, se muestra 30 km/h como referencia de respaldo, aunque el geocoder no confirme que el punto esté dentro de una población. Se etiqueta claramente como “Respaldo · vía no identificada”.
- Los límites genéricos derivados del tipo de vía y el respaldo de 30 km/h son estimaciones: NO generan alertas visuales ni sonoras de exceso de velocidad. Las alertas de exceso solo funcionan con un límite numérico explícito de OSM aplicable al sentido asociado.
- Los datos principales de batería OBD (SOC, consumo instantáneo y consumo medio) aparecen en una sola fila de tres columnas. Se elimina la celda de velocidad GPS de esa banda para dejar únicamente los datos de batería.
- Se solicita modo de pantalla completa/inmersiva en Android y el manifiesto declara display fullscreen. El sistema Android puede seguir mostrando la barra de navegación según versión, fabricante y tipo de navegación; una PWA no tiene permiso garantizado para forzar el modo inmersivo permanente.
- Footer actualizado a V17. Caché del Service Worker: ev-cockpit-pwa-v17.

PUBLICACIÓN

1. Descomprime el ZIP y sube todos los archivos a la raíz del repositorio GitHub Pages, sustituyendo los anteriores.
2. Haz commit y espera a que GitHub Pages complete el despliegue.
3. Abre EV Cockpit y pulsa “Actualizar” si aparece el aviso de nueva versión.
4. Comprueba que el footer muestra V17.

NOTA

No se ha realizado una prueba física en el vehículo ni se puede garantizar la cobertura exacta del geocoder en todas las ubicaciones. El nombre devuelto puede ser el de una vía cercana si el punto GPS cae en un aparcamiento, recinto privado o zona sin numeración/calle cartografiada.


CAMBIO V17:
- En orientación apaisada, los tres indicadores OBD y el control de conexión/desconexión aparecen en una sola banda horizontal.
- El estado de conexión queda debajo del botón dentro de su columna.
- En orientación vertical se conserva la distribución anterior para mantener legibilidad.


V19 — PERFILES OBD BLE
- Selector de vehículo persistente: Deepal S05 Pro, Tesla Model 3 2026 Standard Range y Long Range.
- Registro de perfiles de adaptador separado de los perfiles de vehículo. V19 incluye Vgate iCar Pro 2S BLE; se podrán añadir UUIDs y comandos de inicialización para otro adaptador sin reescribir los perfiles de coche.
- Identificación del adaptador mediante ATI, ATDP y ATDPN.
- Deepal conserva las consultas Mode 22 F22F/F228/F229; los bytes siguen etiquetados como RAW porque sus escalas no están validadas.
- Tesla no ejecuta consultas Deepal ni PIDs inventados. Por ahora realiza diagnóstico ELM/protocolo y deja CAN como pendiente de validación física del Vgate y del acceso CAN del Model 3 Highland.
- No se envían comandos de escritura, borrado DTC ni actuadores.
- La compatibilidad del Vgate iCar Pro 2S con la recepción CAN necesaria para Tesla NO está confirmada; el selector y el diagnóstico preparan la arquitectura, no certifican esa compatibilidad.

V19: control OBD unificado con estado de conexión en el propio botón; al pulsarlo desconectado permite seleccionar vehículo y conecta el perfil elegido. Eliminado el pie OpenStreetMap para liberar altura; versión discreta superpuesta sin ocupar espacio de maquetación.


V20 — DETECCIÓN DE NAVEGADOR EN IOS
- Detecta iPhone/iPad (incluido iPadOS que se identifica como Mac con pantalla táctil) y reconoce Bluefy, WebBLE, Chrome, Firefox, Edge, Opera, DuckDuckGo, Yandex y Safari mediante el identificador del navegador.
- Comprueba la disponibilidad real de navigator.bluetooth.requestDevice, no solo el nombre del navegador.
- Si el dispositivo es iOS y el navegador no expone Web Bluetooth, oculta toda la banda OBD2 (datos, botón, selector y diagnóstico) y muestra un aviso con el navegador detectado.
- Si Web Bluetooth está disponible, mantiene el panel OBD2. En otros sistemas conserva el comportamiento anterior.
- La detección no garantiza que el adaptador Vgate conecte: solo confirma que el navegador expone la API necesaria.
