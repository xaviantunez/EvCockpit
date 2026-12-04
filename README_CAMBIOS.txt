EV COCKPIT — V21 · BUSCADOR DIRECCIONAL DE CARGADORES

NUEVO
- Pantalla de configuración accesible desde el botón ⚙ del cockpit.
- Tres modos: buscar siempre, buscar cuando el SOC sea inferior al umbral o no mostrar.
- Umbral configurable entre 10% y 60% (por defecto 20%).
- Consulta de puntos de recarga cercanos mediante TomTom Search API y de disponibilidad dinámica mediante Charging Availability API.
- Filtrado direccional: solo considera puntos situados por delante del vehículo y dentro de un cono de ±65° respecto al sentido GPS.
- Elige el punto libre más próximo por delante, muestra distancia, dirección, número de conectores libres y potencia máxima disponible cuando el proveedor la informa.
- Estados ocupados, desconocidos o fuera de servicio nunca se anuncian como libres.
- Botón «Ver» abre la ubicación del cargador en Google Maps; no inicia una ruta ni modifica el cockpit de navegación.
- Consultas limitadas: refresco mínimo de 60 segundos y solo se repite antes si el vehículo se desplaza al menos 500 m o cambia el rumbo 25°.
- Configuración y clave API se guardan en localStorage del navegador.

REQUISITOS / LIMITACIONES
- Se necesita una clave TomTom con acceso a la búsqueda de POI de recarga y al servicio de disponibilidad dinámica. La clave se introduce en Configuración.
- Al estar alojada en GitHub Pages, la clave se utiliza desde el navegador y puede ser inspeccionada por quien acceda al dispositivo. Restringirla al dominio de GitHub Pages en el panel TomTom y aplicar límites de uso.
- La disponibilidad procede del proveedor y puede retrasarse respecto al estado físico real del cargador. El sistema solo muestra libre cuando el proveedor devuelve al menos un punto disponible.
- En modo «batería baja», el SOC debe estar disponible como porcentaje numérico validado en el panel OBD. En V21, las escalas del DID F22F del Deepal siguen pendientes de validar; por tanto, el modo bajo batería espera un SOC válido y no interpreta bytes RAW como porcentaje. En Tesla el SOC sigue pendiente de validar por CAN.
- La dirección de marcha depende del rumbo GPS. Si no hay rumbo fiable, no se realiza búsqueda direccional.

VERSIÓN
- V21. Service Worker cache: ev-cockpit-pwa-v21.
