EV COCKPIT - MEJORA DE COBERTURA CARTOGRAFICA (v6)

Cambios incluidos:
- Se amplía el radio de consulta de carreteras de 1,8 km a 3 km.
- Se amplía la distancia de seguimiento de señales y eventos de 900 m a 1.400 m; las señales se buscan hasta 1.100 m.
- Se amplía la tolerancia de asociación GPS-carretera hasta 35 m, ponderada por la precisión GPS. La app sigue evitando asignar señales cuando el sentido es ambiguo.
- Se permite trabajar con fixes GPS de hasta 45 m de precisión (antes 30 m).
- Se reduce la frecuencia de consultas repetidas: solo se vuelve a descargar cartografía al alejarse 1 km del centro anterior.
- Se amplía el tiempo de consulta para dar margen a la ventana cartográfica mayor.
- Se reconoce el límite R-301 incluido en etiquetas traffic_sign de las vías cuando no hay maxspeed explícito.
- Se reconocen más clases de vías transitables y etiquetas de señales por carril.
- Se incrementa la versión de caché del Service Worker a v6.

Fuentes y limitaciones importantes:
- Esta versión sigue utilizando OpenStreetMap mediante Overpass como fuente cartográfica en tiempo real.
- Se ha localizado en el Punto de Acceso Nacional de la DGT el conjunto de límites R-301 de la Red de Carreteras del Estado (ROSATTE XML), con actualización semanal declarada: https://nap.dgt.es/es/dataset/limites_de_velocidad
- También aparece publicado el conjunto TNITS de señalización vertical de la Diputación de Valencia. Sin embargo, la ficha consultada no expone una URL de descarga utilizable (campo URL de acceso vacío) y el recurso no ofrece una vista ni enlace directo al XML desde la ficha pública consultada. Por eso NO se ha incorporado un parser no verificado ni se afirma que estos datos oficiales estén ya cargados.
- La descarga directa de los datos oficiales desde el navegador PWA requeriría confirmar el endpoint real y sus permisos CORS, o preparar un fichero estático procesado con actualización periódica.
- Los límites no presentes en los mapas seguirán pudiendo aparecer como no disponibles. No se inventan límites ni señales.

Publicación:
1. Descomprime el ZIP.
2. Sustituye los archivos en la raíz del repositorio EvCockpit.
3. Espera a que GitHub Pages termine de publicar.
4. Cierra completamente y vuelve a abrir la PWA. Si conserva datos antiguos, borra los datos del sitio y vuelve a instalar/añadir la PWA.

Seguridad:
Los datos de la PWA son orientativos y nunca sustituyen las señales físicas ni la normativa vigente. No utilices el límite mostrado como única referencia para conducir.


MEJORAS v7 — SEÑALES Y LÍMITE URBANO
- Rediseño de pictogramas: límite R-301 circular con aro rojo, STOP R-2 octogonal rojo, Ceda R-1 triangular invertida con borde rojo, y glorieta/sentido giratorio R-402 azul. Las señales preventivas P- se representan en triángulo blanco con borde rojo.
- Ampliado el catálogo de códigos españoles, incluyendo P-4 (intersección con circulación giratoria) y R-402.
- Se muestra una indicación de glorieta al detectar que el recorrido cartográfico entra en una vía etiquetada como junction=roundabout. Es una predicción basada en la geometría OSM, no una confirmación de que exista una señal física R-402.
- Límite genérico urbano: si no existe un límite explícito utilizable en OSM, se aplica 30 km/h en vías highway=residential de hasta dos carriles (o sin dato de carriles). En living_street se mantiene 20 km/h. Un límite explícito o condicional tiene prioridad.
- Esta inferencia de 30 km/h es deliberadamente conservadora: OSM no siempre identifica con precisión el inicio/fin de poblado ni la configuración de carriles. No se asigna automáticamente 30 a cualquier carretera que atraviese una población (por ejemplo, travesías clasificadas como primary/secondary). Si el mapa no describe la vía como residential, puede seguir apareciendo sin límite.
- Caché del Service Worker actualizada a v7.


MEJORA v8 — ACTUALIZACIONES SIN REINSTALAR
- El Service Worker pasa a v8 y precarga los archivos de la nueva versión evitando la caché HTTP antigua.
- Las versiones nuevas se detectan al abrir EV Cockpit y al volver a primer plano.
- Cuando hay una actualización, aparece «Nueva versión disponible» con el botón «Actualizar».
- Al pulsarlo, la nueva versión se activa, sustituye la caché anterior y la PWA se recarga automáticamente.
- La primera instalación se activa directamente, sin mostrar un aviso de actualización.
- No es necesario borrar datos del sitio ni eliminar/reinstalar el icono de la pantalla de inicio.
- Los datos de viaje y preferencias guardados en almacenamiento local no se borran al cambiar la caché del Service Worker.
- Si GitHub Pages tarda en publicar, la actualización aparecerá cuando el nuevo sw.js esté disponible y se vuelva a comprobar al abrir o recuperar el primer plano.
