EV COCKPIT V30 — ACCESO DIRECTO AL DIAGNÓSTICO OBD

CAMBIO PRINCIPAL
- El panel de diagnóstico OBD ahora se abre desde Configuración (icono ⚙).
- Dentro de Configuración aparece el apartado «DIAGNÓSTICO OBD».
- Pulsa «Abrir diagnóstico OBD»: se cierra Configuración y se muestra el panel técnico.
- En el panel pulsa «Copiar diagnóstico» para copiar el registro y pegarlo en el chat.
- Se conserva el acceso antiguo de cinco pulsaciones sobre V30 como alternativa.

QUÉ HACER PARA LA PRUEBA
1. Despliega todos los ficheros de este ZIP en la raíz de GitHub Pages, sustituyendo los anteriores.
2. Abre EV Cockpit V30 y conecta el Vgate iCar Pro 2S BLE al perfil Deepal S05 Pro.
3. Con el coche parado, espera a que intente consultar los DIDs.
4. Abre ⚙ > Diagnóstico OBD > «Abrir diagnóstico OBD».
5. Pulsa «Ejecutar diagnóstico» una vez si ya está conectado.
6. Pulsa «Copiar diagnóstico» y pega aquí todo el texto copiado.

NOTAS
- No se han cambiado los comandos OBD ni las escalas de los DIDs.
- Los valores RAW siguen sin convertirse hasta validar su formato y escala con respuestas reales.
- La conexión BLE y la lectura real deben comprobarse en el vehículo; esta versión solo facilita el acceso al registro.
- El service worker usa una caché V30 para solicitar los nuevos recursos.
