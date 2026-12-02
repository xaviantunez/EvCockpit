EV COCKPIT — V11 · SEÑALES EN SENTIDO DE MARCHA Y LÍMITES MÁS FIABLES

CAMBIOS
- La zona de próximas señales muestra como máximo las tres señales cartografiadas más cercanas que están en la vía seguida y en el sentido de circulación.
- Se eliminan de esa lista los eventos inferidos por cambios de límite y las glorietas deducidas de la geometría: solo se muestran elementos de señalización/control realmente etiquetados en OSM.
- Las señales deben estar asociadas a un nodo de la ruta y situadas en el extremo de avance del tramo; se descartan nodos cercanos proyectados sobre la calzada.
- En cruces con varios accesos se ocultan señales genéricas cuya aproximación no se puede atribuir con claridad al sentido del vehículo. Se prioriza no mostrar señales de calles laterales o del sentido contrario.
- El radar sigue mostrándose en su indicador independiente cuando OSM lo tiene cartografiado.
- El emparejamiento GPS-carretera usa un radio más estricto (10–25 m), un ángulo de rumbo más exigente y conserva el sentido previo únicamente si sigue siendo compatible con la misma vía.
- Para los límites se priorizan maxspeed y maxspeed:forward/backward, después los límites uniformes por carril, zonas de velocidad y códigos españoles inequívocos. Se ignoran valores condicionales o de carril mixto que no puedan resolverse con seguridad.
- El límite urbano de 30 km/h en residential solo se infiere cuando OSM aporta el número de carriles y permite confirmar como máximo uno por sentido. Si falta ese dato, se muestra “Límite no disponible” en lugar de asumir 30. living_street conserva 20 km/h.
- Se actualiza el footer a V11 y la caché del Service Worker a ev-cockpit-pwa-v11.

PUBLICACIÓN
1. Descomprime el ZIP.
2. Sube y sustituye los archivos en la raíz publicada de GitHub Pages (index.html, app.js, road-data.js, sw.js y el resto de recursos incluidos).
3. Espera a que GitHub Pages termine el despliegue.
4. Abre la PWA y pulsa “Actualizar” si aparece el aviso.

LIMITACIONES Y SEGURIDAD
- La fuente de cartografía sigue siendo OpenStreetMap mediante Overpass. La cobertura depende de que la señal esté correctamente mapeada; una señal ausente o mal etiquetada no puede recuperarse desde OSM.
- Esta compilación no consulta datos privados ni oficiales de DGT en tiempo real.
- Los límites y señales mostrados son apoyo orientativo. La señalización física y las normas vigentes siempre prevalecen.
- No se ha probado físicamente en el vehículo.


EV COCKPIT V12 - AJUSTE DEL PANEL OBD
- Panel OBD reducido: elimina las líneas RAW de la vista normal y compacta los cuatro indicadores y el control BLE.
- Panel de test oculto: cinco pulsaciones sobre el número de versión del pie de página lo muestran/ocultan.
- El panel de test presenta dispositivo, estado BLE, UUID de servicio y canales RX/TX, bytes RAW de F22F/F228/F229, registro y consulta manual de PIDs.
- El panel de test no se abre automáticamente y no altera el funcionamiento del GPS, mapas, señales ni alertas.
- Versión V12; caché del Service Worker actualizada a ev-cockpit-pwa-v12.
