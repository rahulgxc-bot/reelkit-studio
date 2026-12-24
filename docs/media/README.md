# Capturas, GIF y vídeo del README

Todo está hecho con ReelKit Studio de verdad (motor real, sin el stub) sobre un vídeo de demo neutro: sin personas reales, sin marcas de terceros y sin datos personales en pantalla.

| Archivo | Qué enseña | Medidas |
|---|---|---|
| `demo.gif` | 12 s del panel: comprobación inicial, los 3 estilos reproduciéndose, dos órdenes escritas ("pon un zoom en el segundo 4", "palabra gigante GRATIS en el 8") y el resultado | 720 px de ancho, 13 fps, ~1,3 MB |
| `antes-despues.mp4` | El vídeo en bruto y el editado (estilo Viral + las dos órdenes), lado a lado | 1080×1040, 15 s, ~1,2 MB |
| `antes-despues.png` | Portada de `antes-despues.mp4` (en el README enlaza al vídeo) | 720 px de ancho |
| `subir.png` | Pantalla de subida con el vídeo cargado y el guion | 1560 px de ancho |
| `estilos.png` | Los 3 estilos del mismo vídeo | 1560 px de ancho |
| `editor.png` | Editor con la línea de tiempo y las dos órdenes aplicadas | 1560 px de ancho |
| `bienvenida.png` | Comprobación del equipo al abrir el panel por primera vez | 1560 px de ancho |

## Cómo se hizo la demo

- **Voz**: una voz de serie (*premade*) de ElevenLabs que habla español, con el modelo multilingüe. No es una voz clonada ni imita a nadie. El texto (unos 380 caracteres) explica qué es ReelKit Studio, con pausas y algún "eh" para que se vean los cortes.
- **Imagen**: escenas animadas propias (`escenas/`: reloj, bombilla, hucha, pasos, paisaje y confeti) en estilo acuarela, a 1080×1920, sin subtítulos. Así el "antes" se ve en bruto.
- **Edición**: con el panel (puerto local), el motor real y Whisper local: procesar, 3 estilos, elegir Viral, dos órdenes escritas y exportar.
- **GIF**: capturas de puppeteer-core a intervalos reales y montadas con ffmpeg (`palettegen`/`paletteuse`). Las esperas del render van aceleradas. Las rutas locales del equipo se recortan al nombre del archivo antes de capturar.

Si rehaces algo, mira los fotogramas antes de subirlo: subtítulos limpios, nada cortado y ninguna ruta ni nombre de usuario en pantalla.

## Límites

- `npm run revisar` rechaza archivos de más de 5 MB. Todo `docs/media` debería quedarse por debajo de 15 MB.
- `.gitignore` ignora `*.mp4`, salvo `docs/media/*.mp4`.
- GitHub no reproduce dentro del README un `.mp4` del repositorio: la portada enlaza al archivo. Si se quiere el reproductor dentro de la página, en la edición web del README se arrastra `antes-despues.mp4` y GitHub lo sube como adjunto (`user-attachments`).
