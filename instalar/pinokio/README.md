# ReelKit Studio en Pinokio

Lanzador de 1 clic para [Pinokio](https://pinokio.co). Formato de script `version: "5.0"`, comprobado con lanzadores publicados en diciembre de 2026.

- `install.js`: clona ReelKit Studio en `app/`, instala las dependencias de Node y crea `app/env` (Python 3.11 con faster-whisper, con uv).
- `start.js`: arranca el panel en un puerto libre que elige Pinokio y enseña el botón "Abrir ReelKit Studio".
- `update.js` y `reset.js`: actualizar y borrar la app. Los proyectos se guardan en `datos/` y no se borran.

Para publicarlo: Pinokio instala desde la raíz de un repositorio git, así que esta carpeta tiene que ir en un repo propio (por ejemplo `reelkit.pinokio`), que ya apunta a este repo en `install.js`.

Sin probar todavía dentro de Pinokio: si algo falla, abre un issue con la salida del terminal de Pinokio.
