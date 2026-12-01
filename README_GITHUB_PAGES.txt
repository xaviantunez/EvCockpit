EV COCKPIT - PUBLICACION EN GITHUB PAGES

1. Copia TODOS los archivos de este ZIP directamente a la raiz del repositorio
   (index.html, app.js, road-data.js, sw.js, manifest.json e iconos).
   No subas la carpeta contenedora como un nivel adicional salvo que quieras
   publicar deliberadamente desde esa subcarpeta.
2. En GitHub: Settings > Pages > Deploy from a branch; selecciona la rama y
   la carpeta / (root), o la carpeta donde hayas puesto estos archivos.
3. Abre la URL HTTPS publicada con Chrome en Android.
4. Recarga la pagina. Si Chrome ya tenia una version antigua instalada/cacheada,
   borra los datos del sitio o desregistra el Service Worker y vuelve a cargar.
5. En Chrome: menu ⋮ > Instalar aplicacion / Añadir a pantalla de inicio.

Los recursos del manifest y del Service Worker usan rutas relativas para funcionar
bajo URLs de proyecto de GitHub Pages: https://usuario.github.io/repositorio/.
