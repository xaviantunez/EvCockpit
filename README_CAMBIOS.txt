EV COCKPIT — V13 · LÍMITES DE RESPALDO Y AMPLIACIÓN DE SEÑALES

CAMBIOS PRINCIPALES

1) LÍMITES DE VELOCIDAD
- Se mantiene la prioridad de los límites explícitos y válidos de OSM: maxspeed, maxspeed:forward/backward, límites uniformes por carril, zone:maxspeed y códigos R-301 inequívocos.
- Cuando OSM no proporciona un límite numérico utilizable, se aplica el respaldo solicitado por tipo de vía:
  motorway = 120 km/h
  trunk = 100 km/h
  primary = 90 km/h
  secondary = 90 km/h
  residential = 30 km/h
  living_street = 20 km/h
  cualquier otro tipo (else) = 50 km/h
- También se aplican los valores base a variantes *_link (por ejemplo motorway_link -> motorway).
- La interfaz diferencia el dato cartografiado (texto verde: “OSM confirmado”) del respaldo genérico (texto naranja: “Estimado”). El valor estimado no se presenta como una señal real.
- Los avisos de exceso siguen activándose cuando la velocidad supera en más de 5 km/h el límite mostrado. Los límites genéricos deben entenderse como orientación, no como sustituto de la señalización física.

2) SEÑALES Y ADVERTENCIAS
- Se amplía la consulta Overpass para recoger nodos con hazard, railway=level_crossing y crossing, además de los nodos de señalización ya consultados.
- Se amplía el reconocimiento de señales reglamentarias, incluidas R-305 (prohibido adelantar), R-306 (prohibido adelantar a camiones), R-307 (prohibido parar), R-308 (prohibido estacionar), y otras señales R de prohibición/dirección.
- Se amplía el catálogo de señales de peligro P (obras, curvas, estrechamientos, pavimento deslizante, hielo/nieve, desprendimientos, viento transversal, visibilidad reducida, paso a nivel, peatones, ciclistas, animales, etc.).
- Se incorporan avisos OSM etiquetados como peligro y pasos a nivel cuando están asociados a la vía seguida.
- La lista muestra exclusivamente las DOS próximas señales no radar, siguiendo la vía conectada y el sentido de circulación. Se mantiene la separación del radar.
- Se conservan los filtros para evitar señales de calles laterales, ramales y sentido contrario cuando OSM no permite asignar con fiabilidad la dirección.

3) CONSERVACIÓN DEL PROYECTO
- Se conserva el panel OBD BLE del Vgate iCar Pro 2S, incluidos controles de conexión/desconexión y panel de diagnóstico oculto.
- Se conservan GPS, nombre de vía, distancia/tiempo/media, avisos acústicos, pantalla activa y actualización automática de la PWA.
- Footer actualizado a V13 y caché del Service Worker a ev-cockpit-pwa-v13.

PUBLICACIÓN
1. Descarga y descomprime el ZIP.
2. Sube TODOS los archivos incluidos a la raíz del repositorio GitHub Pages, sustituyendo los anteriores.
3. Confirma el commit y espera a que GitHub Pages complete el despliegue.
4. Abre EV Cockpit. Si aparece “Nueva versión disponible”, pulsa “Actualizar”.
5. Comprueba que el footer indica V13.

IMPORTANTE
- La cobertura de señales depende de que estén correctamente registradas en OpenStreetMap. No todas las señales físicas están cartografiadas.
- Los valores genéricos son estimaciones de respaldo y pueden no coincidir con la limitación legal concreta de un tramo. Obedece siempre la señalización física y la normativa vigente.
- No se ha realizado una prueba física en el vehículo ni una validación de cobertura real en carretera.
