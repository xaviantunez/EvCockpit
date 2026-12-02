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

INTEGRACIÓN BLE OBD2 — v9 (Vgate iCar Pro 2S)
- Añadido módulo obd.js con conexión Web Bluetooth desde la pantalla principal.
- Perfiles GATT contemplados: Vgate 18F0/2AF0/2AF1 y perfiles BLE serie comunes FFF0, FFE0, Vgate E7810A71 y Nordic UART.
- Inicialización ELM327 en modo de solo lectura y consultas Mode 22 al encabezado 7A1: F22F (SOC), F228 (tensión) y F229 (corriente); sin filtro de respuesta para tolerar diferencias de dirección ECU.
- La pantalla principal incluye estado de conexión, velocidad GPS y los tres campos de telemetría solicitados.
- Se añade registro técnico visible y botón para copiarlo, útil para validar la conexión y las respuestas reales del coche.
- El Service Worker pasa a v9 e incluye obd.js en la precarga; la actualización conserva el almacenamiento local.

IMPORTANTE SOBRE LA PRIMERA PRUEBA:
- El perfil GATT 18F0/2AF0/2AF1 está documentado por usuarios del Vgate iCar Pro 2S, pero debe confirmarse en el adaptador concreto.
- Los PIDs F22F, F228 y F229 se han reportado como válidos para el Deepal S05. Todavía no se han confirmado aquí las escalas/unidades ni la polaridad de corriente.
- Por seguridad, esta versión muestra los bytes recibidos en hexadecimal y NO los convierte arbitrariamente en porcentaje, voltios, amperios o kWh/100 km. Por eso SOC y consumos indican «Pendiente de escala» hasta validar una captura real.
- No se envían órdenes de codificación, borrado de averías, reset de ECU ni control de actuadores. Solo inicialización ELM y lecturas Mode 22.
- No se ha probado físicamente en el vehículo ni en un iPhone/Android. Es una primera compilación para realizar esa prueba.

USO:
- Android: abrir la PWA en Chrome con Bluetooth activado.
- iPhone: abrir la URL HTTPS dentro de Bluefy y conectar desde el botón OBD. Safari/Chrome iOS estándar no exponen Web Bluetooth.
- No emparejar el adaptador desde Ajustes Bluetooth del iPhone; seleccionarlo en el selector que aparece al pulsar «Conectar OBD».
- Con el coche despierto y el adaptador conectado al puerto OBD, pulsar «Conectar OBD» y seleccionar el Vgate (puede aparecer como IOS-Vlink u otro nombre).
- Tras la prueba, abrir «Datos técnicos recibidos» y pulsar «Copiar registro». Compartir ese texto para completar las fórmulas y activar las lecturas en unidades reales.


MEJORAS v10 — VERSIÓN Y CONTROL DE CONEXIÓN BLE
- La versión compilada se muestra en el footer como V10, en naranja (#FF6600), con la clase .app-version.
- Service Worker actualizado a ev-cockpit-pwa-v10 para que el navegador detecte y descargue los nuevos archivos sin reinstalar la PWA.
- El botón OBD cambia entre «Conectar OBD» y «Desconectar OBD». Durante el establecimiento de la conexión muestra «Conectando…» y evita iniciar conexiones duplicadas.
- Si falla el descubrimiento BLE o la inicialización, se cierra también la conexión GATT para no dejar el adaptador ocupado.
- Al desconectar manualmente o perder el enlace, se detiene el sondeo periódico y se limpian los valores en pantalla para evitar mostrar telemetría antigua como si fuera actual.
- Se identifican por separado los datos raw de SOC (F22F), tensión (F228) y corriente (F229). El registro indica cuántos de los tres PID han respondido.
- Se mantiene la lectura en modo seguro. No se asignan escalas ni unidades a los bytes recibidos hasta validar una captura real del Deepal S05. Por tanto, SOC y consumos pueden seguir mostrando «Pendiente de escala» en esta primera prueba.

PRIMERA PRUEBA v10
1. Publica el contenido del ZIP en la raíz de GitHub Pages, sustituyendo los archivos anteriores.
2. Android: abre la PWA con Chrome. iPhone: abre la URL HTTPS dentro de Bluefy para disponer de Web Bluetooth.
3. Con el vehículo despierto y el Vgate iCar Pro 2S conectado al puerto OBD, pulsa «Conectar OBD» y selecciona el adaptador en el selector BLE.
4. Comprueba que el estado pasa a conectado y que aparecen respuestas raw en SOC, F228 y F229.
5. Pulsa «Copiar registro» y comparte el texto resultante. Con esos bytes podremos validar las fórmulas de conversión para el SOC, la tensión y la corriente, y después habilitar los consumos instantáneo y medio.
6. Pulsa «Desconectar OBD» para parar la conexión y el sondeo. El GPS, el mapa y las señales continúan funcionando.

LIMITACIÓN DE PLATAFORMA
- Web Bluetooth depende del navegador y de que la página esté servida por HTTPS. En iPhone debe usarse Bluefy; Safari y Chrome para iOS no proporcionan la API Web Bluetooth estándar. La conexión BLE puede interrumpirse si iOS suspende el navegador en segundo plano.
- Esta compilación no ha sido probada físicamente con el adaptador ni con el vehículo. La primera prueba sirve para recoger las respuestas reales y completar la decodificación.
