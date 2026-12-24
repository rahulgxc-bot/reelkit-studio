<p align="center"><img src="instalar/reelkit.png" width="96" alt="Icono de ReelKit Studio"></p>

<h1 align="center">ReelKit Studio</h1>

<p align="center"><b>Edita reels gratis, en tu ordenador y hablándole.</b><br>
Le das un vídeo en el que hablas a cámara. ReelKit Studio quita los silencios, pone subtítulos palabra a palabra y te propone 3 montajes para elegir. Después le pides cambios como "en el segundo 12 pon un zoom" o "corta del 30 al 35", escribiendo o con la voz.</p>

<p align="center"><a href="README.md">English</a> · <a href="docs/GALERIA.md">Galería</a> · <a href="CONTRIBUTING.md">Colaborar</a></p>

<p align="center"><img src="docs/media/demo.gif" width="720" alt="ReelKit Studio: la comprobación inicial, los 3 estilos en marcha, dos órdenes escritas y el resultado"></p>

## Instalar (una línea)


**Windows** (abre PowerShell y pega):

```powershell
irm https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.ps1 | iex
```

**Mac y Linux** (abre la Terminal y pega):

```sh
curl -fsSL https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.sh | sh
```

El instalador te cuenta cada paso. Comprueba o instala Node 20+, FFmpeg y un Python propio con faster-whisper (con uv, sin tocar el Python de tu sistema), descarga ReelKit Studio en `~/ReelKit/app`, crea el acceso directo **ReelKit Studio** y abre el panel. Puedes volver a lanzarlo cuando quieras para actualizar. Si solo quieres ver lo que haría, sin cambiar nada: `--prueba` en Mac y Linux, o `$env:REELKIT_PRUEBA='1'` antes del comando en Windows.

Otras formas: pega [`instalar/setup-prompt.md`](instalar/setup-prompt.md) en Claude Code y que lo instale él, o usa el [lanzador de Pinokio](instalar/pinokio/).

## Cómo funciona

| 1. Sube | 2. Elige uno de 3 estilos | 3. Pide cambios |
|---|---|---|
| <img src="docs/media/subir.png" width="260" alt="Pantalla de subida"> | <img src="docs/media/estilos.png" width="260" alt="Los tres estilos a la vez"> | <img src="docs/media/editor.png" width="260" alt="Línea de tiempo con órdenes de voz"> |
| Un vídeo o varios clips, y el guion si lo tienes. | **Limpio**, **Viral** y **Animado**, cada uno con su vista previa en bucle. | "En el segundo 12 pon un zoom", "baja la música", "quita el último efecto". Cada cambio aparece en la línea de tiempo y se puede deshacer. |

Exporta a 1080×1920 y −14 LUFS, listo para Reels, Shorts y TikTok.

### Antes y después

<a href="docs/media/antes-despues.mp4"><img src="docs/media/antes-despues.png" width="540" alt="A la izquierda el vídeo en bruto; a la derecha, el mismo vídeo después de ReelKit Studio"></a>

A la izquierda, la toma en bruto, con sus pausas y algún "eh". A la derecha, lo que ha hecho ReelKit Studio: silencios fuera, subtítulos palabra a palabra, el estilo Viral y dos órdenes escritas en inglés ("add a zoom at second 4" y "giant word FREE at 8"; en español serían "pon un zoom en el segundo 4" y "palabra gigante GRATIS en el 8"). [Ver el vídeo de 15 s](docs/media/antes-despues.mp4). En la demo no sale ninguna persona real: la voz es una voz de serie de un servicio de texto a voz y las imágenes son escenas animadas del propio ReelKit Studio.

## Para qué se usa

- **Consejos diarios en Reels, Shorts y TikTok.** Te grabas hablando un minuto y lo recuperas sin pausas y con subtítulos palabra a palabra, sin saber editar.
- **Pequeños negocios y autónomos.** Explicar un producto, un servicio o una duda frecuente en un vídeo vertical corto, sin pagar a un editor ni una suscripción.
- **Profesores y creadores de cursos.** Convertir una explicación corta en un clip con subtítulos. Las escenas animadas (pasos, calendario, crecimiento, antes y después) ayudan a ilustrar la idea.
- **Creadores en cualquier idioma.** Los subtítulos funcionan en todos los idiomas que entiende Whisper. El panel está en español e inglés.
- **Vídeos que no puedes subir a ningún sitio.** Trabajos de clientes, productos sin lanzar, vídeos internos: todo pasa en tu ordenador. No sale nada salvo que añadas una clave opcional y pidas tú una función en la nube.
- **Quien usa Claude Code.** Editar hablando ("corta los 3 primeros segundos y pon un zoom cuando digo el precio") y ver cada cambio en el panel.

## Tu primer reel, paso a paso

1. **Instala** con el comando de una línea de arriba. Crea un acceso directo **ReelKit Studio**: ábrelo y el panel sale en el navegador, en `http://127.0.0.1:4777`.
2. **Bienvenida.** La primera vez comprueba FFmpeg, Chrome y Whisper, te ofrece las claves opcionales y te hace tres preguntas rápidas (ritmo, música y tamaño de subtítulos). Las claves te las puedes saltar.
3. **Vídeo nuevo.** Arrastra un vídeo o varios clips; se unen en el orden que elijas. Pega el guion si lo tienes: los nombres salen bien escritos y quita mejor las tomas repetidas. Pulsa **Editar vídeo**. Una toma de 40 segundos está lista en 2-3 minutos en un portátil normal.
4. **Elige estilo.** Las tres versiones se reproducen a la vez. Elige una; la puedes cambiar después.
5. **Pide cambios.** Escríbelos, o pulsa el micrófono, dilos y vuelve a pulsar: *"en el segundo 12 pon un zoom"*, *"corta del 30 al 35"*, *"baja la música"*, *"palabra gigante GRATIS en el 8"*, *"quita el último efecto"*. Cada cambio aparece en la línea de tiempo. Haz clic en uno y pulsa Supr para quitarlo, `Ctrl+Z` para deshacer y la barra espaciadora para reproducir.
6. **Exporta.** Pulsa **Exportar** y te da un MP4 de 1080×1920 a −14 LUFS. También se guarda en `~/ReelKit/proyectos/<proyecto>/salida/final.mp4`.

### Extras opcionales

| Generar con IA | Hablar con Claude Code |
|---|---|
| <img src="docs/media/ia.png" width="400" alt="Pantalla Generar con IA con recetas de imagen, vídeo y sonido"> | <img src="docs/media/claude.png" width="400" alt="Editor con el chat enviado a Claude Code"> |
| Con tu clave de APIMart: fotos realistas y b-roll animado corto. Con ElevenLabs: efectos de sonido. El coste sale antes de enviar nada, y lo que pase de tu límite te pide confirmación. | Manda el chat a tu propia sesión de Claude Code y edita el reel con las herramientas de ReelKit Studio. Experimental: mira [docs/PROBAR-CHAT-CLAUDE.md](docs/PROBAR-CHAT-CLAUDE.md). |

## Por qué ReelKit Studio

|  | ReelKit Studio | Descript · CapCut · Submagic · OpusClip | video-use |
|---|---|---|---|
| Precio | Gratis, MIT | Planes de pago o créditos | Gratis |
| Dónde va tu vídeo | Se queda en tu ordenador | Se sube a su nube | En local, pero el audio se envía a transcribir |
| Transcripción | Whisper en tu ordenador | En sus servidores | ElevenLabs Scribe (API de pago) |
| Editor visual | Panel en `localhost` | Sí | No (solo Claude Code) |
| Editar por voz o texto, con tiempos | Sí | En parte | A través de Claude Code |
| Funciona con Claude Code | Sí (plugin, con tu propia sesión) | No | Sí |

Datos de la competencia a diciembre de 2026; mira sus webs para los planes actuales.

## Qué hace

- **Quita silencios**: corta las pausas de más de 0,28 s y deja un poco de aire para que no suene a tijeretazo. También quita tomas repetidas y arranques en falso.
- **Subtítulos palabra a palabra**: 7 estilos (dos palabras en blanco, una palabra, pop viral, karaoke, caja de color, marcador y minimal en minúsculas), con las palabras clave en color. [Míralos todos](docs/GALERIA.md).
- **3 montajes para elegir**: Limpio, Viral y Animado. Cada uno es un JSON que puedes copiar y cambiar.
- **Edición con tiempos**: "12", "12,5", "0:12" o "1:05". Zooms, cortes, volumen, efectos, sonidos, escenas y música. Con deshacer y rehacer.
- **Órdenes por voz**: se graban en el navegador y se transcriben con Whisper en tu ordenador.
- **13 escenas animadas** (crecimiento, pasos, calendario, dinero, antes y después…) en 6 estilos de dibujo: óleo, acuarela, papel, tiza, neón y plano.
- **Sonido sin problemas de licencias**: 13 efectos de sonido y 5 géneros de música, todo sintetizado con código. La música baja sola cuando hablas.
- **Plugin de Claude Code**: 16 herramientas MCP. Lo que cambia Claude aparece en directo en el panel.
- **Claves opcionales** para ir más rápido o tener más cosas: OpenAI (transcribir en la nube), ElevenLabs (efectos de sonido) y APIMart (imágenes y vídeo). Ninguna es obligatoria. La clave que pongas (APIMart, ElevenLabs u OpenAI) se guarda solo en tu ordenador, en `~/ReelKit/config.json`, y nunca se manda al navegador ni a nadie más que a ese proveedor.

## Con Claude Code

ReelKit Studio funciona con Claude Code gracias a un plugin que usa **tu propia sesión de Claude Code**: sin clave de API, sin intermediarios y sin leer tus credenciales de Claude.

```text
/plugin marketplace add https://github.com/thedestructorrrr/reelkit-studio
/plugin install reelkit@reelkit
```

Y le pides: *"Edita ~/Vídeos/toma3.mp4 en estilo viral y pon un zoom en el 0:08."* El panel enseña cada cambio en cuanto se hace. Más detalles en [`plugin/README.md`](plugin/README.md).

## Desde la terminal

```sh
reelkit doctor                       # comprueba FFmpeg, Chrome, Whisper y la GPU
reelkit editar video.mp4 --estilo viral
reelkit orden <id> '{"tipo":"zoom","t":12,"dur":0.6}'
reelkit render <id>
```

## Preguntas frecuentes

**¿Es gratis?** Sí. Licencia MIT, sin cuenta, sin marca de agua y sin créditos.

**¿Se suben mis vídeos a algún sitio?** No. Todo pasa en tu ordenador y tus archivos se guardan en `~/ReelKit`. Solo si tú añades una clave opcional (por ejemplo, la de OpenAI para transcribir más rápido), ese servicio recibe el audio.

**¿Qué claves hacen falta?** Ninguna. Si pones alguna (APIMart, ElevenLabs u OpenAI), se guarda solo en tu ordenador (`config.json` de tu carpeta `ReelKit`). El panel nunca la manda al navegador, y solo viaja a ese proveedor cuando usas su función.

**¿Qué necesito?** Windows 10/11, macOS o Linux, unos 2 GB libres y Chrome, Chromium o Edge. Con una tarjeta gráfica NVIDIA transcribe más rápido, pero no hace falta.

**¿En qué idiomas?** Los subtítulos, en cualquier idioma que entienda Whisper. El panel está en español e inglés y sigue el idioma del navegador. Añadir un idioma es un solo archivo, `i18n/<código>.json`, y hay más de una docena abiertos como [issues para empezar](https://github.com/thedestructorrrr/reelkit-studio/labels/good%20first%20issue+label%3Ai18n).

**¿Cómo lo desinstalo?** Borra la carpeta `ReelKit` de tu usuario y el acceso directo.

## Colaborar

Lo más fácil para empezar es crear un estilo de subtítulos, un efecto, una escena, un sonido o una traducción: cada uno es un solo archivo y quien lo hace sale con su nombre en la [galería](docs/GALERIA.md) y aquí abajo. Empieza por [CONTRIBUTING.md](CONTRIBUTING.md) y elige uno de los [issues para empezar](https://github.com/thedestructorrrr/reelkit-studio/labels/good%20first%20issue). **Un issue para empezar por persona**, para que haya sitio para todos los que empiezan; después, cualquier otro issue es tuyo.

## Colaboradores

Gracias a todas las personas que han mejorado ReelKit Studio.

<!-- colaboradores:inicio -->
| | Colaborador | Aportación |
|---|---|---|
| <img src="https://github.com/anushkasingh-commits.png?size=80" width="40" height="40" alt=""> | [anushkasingh-commits](https://github.com/anushkasingh-commits) | Check translation keys across all i18n language files ([#19](https://github.com/thedestructorrrr/reelkit-studio/pull/19)) |
<!-- colaboradores:fin -->

Esta lista sale de los pull requests fusionados con `npm run colaboradores`.

## Licencia

[MIT](LICENSE) © ReelKit Studio contributors. Las fuentes tienen licencia SIL Open Font License. GSAP se instala desde npm con su propia licencia (la [GSAP Standard "No Charge" License](https://gsap.com/standard-license), que no es MIT) y no va incluido en este repositorio. Todos los componentes de terceros y sus licencias están en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

> **ReelKit Studio es un proyecto independiente. No tiene relación con Anthropic, OpenAI, ElevenLabs ni APIMart, ni cuenta con su respaldo. Claude y Claude Code son marcas de Anthropic.** Solo se nombran para decir con qué funciona ReelKit Studio.
