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

A la izquierda, la toma en bruto, con sus pausas y algún "eh". A la derecha, lo que ha hecho ReelKit Studio: silencios fuera, subtítulos palabra a palabra, el estilo Viral y dos órdenes escritas ("pon un zoom en el segundo 4" y "palabra gigante GRATIS en el 8"). [Ver el vídeo de 15 s](docs/media/antes-despues.mp4). En la demo no sale ninguna persona real: la voz es una voz de serie de un servicio de texto a voz y las imágenes son escenas animadas del propio ReelKit Studio.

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
- **Subtítulos palabra a palabra**: 4 estilos (dos palabras en blanco, pop, karaoke y caja de color), con las palabras clave en color. [Míralos todos](docs/GALERIA.md).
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

**¿En qué idiomas?** Los subtítulos, en cualquier idioma que entienda Whisper. El panel está en español e inglés y sigue el idioma del navegador; el portugués, el francés y el italiano son [issues para empezar](https://github.com/thedestructorrrr/reelkit-studio/labels/good%20first%20issue).

**¿Cómo lo desinstalo?** Borra la carpeta `ReelKit` de tu usuario y el acceso directo.

## Colaborar

Lo más fácil para empezar es crear un estilo de subtítulos, un efecto o una escena: cada uno es un solo archivo y quien lo hace sale con su nombre en la [galería](docs/GALERIA.md). Empieza por [CONTRIBUTING.md](CONTRIBUTING.md) y los [issues para empezar](docs/ISSUES_INICIALES.md).

## Licencia

[MIT](LICENSE) © ReelKit Studio contributors. Las fuentes tienen licencia SIL Open Font License. GSAP se instala desde npm con su propia licencia (la [GSAP Standard "No Charge" License](https://gsap.com/standard-license), que no es MIT) y no va incluido en este repositorio. Todos los componentes de terceros y sus licencias están en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

> **ReelKit Studio es un proyecto independiente. No tiene relación con Anthropic, OpenAI, ElevenLabs ni APIMart, ni cuenta con su respaldo. Claude y Claude Code son marcas de Anthropic.** Solo se nombran para decir con qué funciona ReelKit Studio.
