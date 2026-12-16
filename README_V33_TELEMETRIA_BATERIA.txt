EV COCKPIT V33 — TELEMETRÍA REAL DE BATERÍA DEEPAL S05

CAMBIOS
- El perfil Deepal configura CAN ISO 15765-4 protocolo 6, CAN auto-format y cabecera BMS 7A1.
- SOC principal: DID 22F22F, byte A directo en porcentaje, según el perfil comunitario ABRP y el fichero Car Scanner de jpires71.
- SOC alternativo: DID 22F231, fórmula (A*256+B)/10, consultado únicamente si 22F22F no entrega un valor válido. Las dos referencias documentales discrepan; el diagnóstico identifica qué DID se utilizó.
- Tensión pack F228: (A*256+B)/10 V.
- Corriente pack F229: ((A*256+B)-6015)/10 A.
- Potencia pack calculada con la convención del perfil Car Scanner: -(V*A)/1000 kW.
- Consumo instantáneo: potencia neta × 100 / velocidad GPS en kWh/100 km. En parado muestra potencia en kW; durante regeneración puede mostrar consumo negativo.
- Consumo medio: integración trapezoidal de potencia y velocidad entre muestras OBD consecutivas. Solo integra mientras el vehículo se desplaza; incluye el efecto neto de la regeneración y excluye la carga estacionaria.
- La energía y distancia integradas se conservan en el dispositivo y se reinician junto con los contadores del viaje.
- Se mantienen los valores RAW en el panel técnico y se añaden valores convertidos al diagnóstico.
- Google Sheets recibe tanto RAW como SOC, V, A, kW, consumo instantáneo/medio, velocidad y acumulados del viaje. El Apps Script amplía los alias de encabezados; no crea columnas ni pestañas.
- Caché del Service Worker: ev-cockpit-pwa-v33.

FUENTES TÉCNICAS
- Perfil comunitario ABRP / EV-OBD-PIDs: https://github.com/jpires71/ev-obd-pids/tree/main/deepal/s05
- Perfil Car Scanner para Vgate iCar Pro 2S: https://github.com/jpires71/CarScanner_sensors_Deepal_S05
- Referencia de PIDs/DIDs y análisis Deepal S05: https://github.com/jpires71/Deepal_S05_PIDs

LIMITACIONES Y VALIDACIÓN
- La documentación consultada discrepa sobre SOC: el perfil Car Scanner y el perfil ABRP candidato usan F22F directo; el README del repositorio Deepal_S05_PIDs identifica F231 con escala /10. Se usa F22F como principal y F231 como respaldo; no se mezclan escalas.
- Las fórmulas F228/F229 están documentadas como válidas para uso diario. La potencia se deriva de tensión y corriente con el signo indicado en el perfil Car Scanner.
- No se ha realizado una prueba física con el vehículo desde este entorno. Hay que contrastar SOC con el cuadro del coche y verificar potencia/consumo durante conducción y regeneración.
- El consumo medio empieza a integrar desde que hay muestras OBD válidas y velocidad GPS; no reconstruye energía anterior a la conexión.
- El promedio se guarda localmente y se pone a cero al reiniciar los contadores del viaje. Una pausa larga entre muestras no se integra para evitar acumular energía con datos obsoletos.
- El Tesla sigue sin consultas de CAN específicas; no se le envían los DIDs Deepal.
- No se envían comandos de escritura, borrado de averías ni activación de actuadores.

INSTALACIÓN
Publicar juntos los ficheros actualizados de EV Cockpit en GitHub Pages. Para Google Sheets, copiar la versión actualizada de Google_Apps_Script_V29.gs al proyecto Apps Script existente y volver a desplegar una nueva versión de la aplicación web. No se sobrescriben encabezados ni se crean pestañas; las columnas deben existir previamente.