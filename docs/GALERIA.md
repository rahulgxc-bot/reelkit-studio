# Galería de ReelKit Studio

<!-- Este archivo lo genera `npm run galeria` (scripts/galeria.mjs). No lo edites a mano: cambia el campo `autor`, `nombre` o `descripcion` de cada archivo. -->

Todo lo que se puede usar en un reel: 54 piezas. Cada una es un archivo que puedes copiar para hacer la tuya.
Si aportas una, sales aquí con tu nombre. Cómo hacerlo, en [CONTRIBUTING.md](../CONTRIBUTING.md).

## Estilos de reel (3)

Cómo se usa: Elige uno en el panel o pide "hazlo en estilo <id>".

| id | Nombre | Qué hace | Autor |
|---|---|---|---|
| `animado` | Animado | Escenas dibujadas en canvas detrás de la cara o en una tarjeta, en un estilo visual (papel, neón, tiza…). Para contar una historia. | ReelKit |
| `limpio` | Limpio | Subtítulos de dos palabras, zooms suaves y música tranquila. Para explicar algo con calma. | ReelKit |
| `viral` | Viral | Gancho de pecho al empezar, cortes rápidos de encuadre, flash, palabra gigante y efectos de sonido en los momentos clave. | ReelKit |

## Estilos de subtítulos (7)

Cómo se usa: `{ "tipo": "subtitulos", "params": { "estilo": "<id>" } }`

| id | Nombre | Qué hace | Autor |
|---|---|---|---|
| `caja-color` | Caja de color | 2 palabras en blanco con contorno; la que suena va dentro de una caja de color, como texto seleccionado. | ReelKit |
| `dos-palabras-blanco` | Dos palabras, blanco | El clásico: 1-2 palabras en blanco grueso con contorno negro y las palabras clave en color. Entra con un pequeño bote. | ReelKit |
| `marcador` | Marcador | Hasta 3 palabras en minúsculas; la que suena se pinta con un trazo de rotulador de color detrás, un poco torcido, como subrayado a mano. | ReelKit |
| `minimal-minusculas` | Minimal en minúsculas | Hasta 3 palabras en minúsculas, más pequeñas y limpias, que aparecen con un fundido suave. Para vídeos calmados, de estética o de marca personal. | ReelKit |
| `pop-viral` | Pop viral | 1-2 palabras grandes que saltan con un golpe de escala; la que suena se ilumina en color. Para ritmo rápido. | ReelKit |
| `tres-palabras-karaoke` | Karaoke, tres palabras | Hasta 3 palabras en blanco con contorno; cada palabra se pinta de color mientras suena, como un karaoke. | ReelKit |
| `una-palabra` | Una palabra | Una sola palabra cada vez, enorme, en blanco con contorno negro grueso. Cada una entra con un golpe y las palabras clave salen en color. Para ritmo muy rápido. | ReelKit |

## Efectos (7)

Cómo se usa: `{ "tipo": "efecto", "t": 8, "nombre": "<id>" }`

| id | Nombre | Qué hace | Autor |
|---|---|---|---|
| `circulo-cara` | Cara en círculo | La cámara se cierra en un círculo con aro (la cara sigue hablando) y deja la pantalla libre detrás. Va con escenas en modo "completa". | ReelKit |
| `flash` | Flash | Destello blanco de unos fotogramas que se apaga. Para marcar un corte o un golpe. | ReelKit |
| `gancho` | Gancho de pecho | Titular de 3-5 palabras que entra palabra a palabra con la voz, con golpe de escala. Para los primeros segundos. | ReelKit |
| `palabra-gigante` | Palabra gigante | Una palabra enorme a pantalla completa (0,6-1,2 s) que entra entera con un golpe de escala. Para el dato o la idea clave. Usa \| para partir líneas. | ReelKit |
| `sacudida` | Sacudida | Temblor corto de la cámara, como un golpe. Úsalo poco. | ReelKit |
| `whip` | Barrido (whip) | Barrido lateral con desenfoque de movimiento y una raya de luz. Va en un corte entre dos ideas. | ReelKit |
| `zoom` | Zoom | Acerca la cámara a la cara. "golpe" entra de golpe y sale suave, "suave" va despacio y "corte" cambia el encuadre sin transición. | ReelKit |

## Escenas animadas (13)

Cómo se usa: `{ "tipo": "escena", "t": 20, "dur": 4, "params": { "escena": "<id>" } }`

| id | Nombre | Qué hace | Autor |
|---|---|---|---|
| `antes-despues` | Antes y después | Comparación en dos paneles: antes (gris, caótico) y después (ordenado, en color) con números. Para resultados, cambios, transformaciones, "así estaba y así está". | ReelKit |
| `calendario` | Calendario | Hoja de calendario donde caen publicaciones programadas en sus días, con sello de reloj. Para posts programados, constancia, planificar el mes. | ReelKit |
| `celebracion` | Celebración | Explosión de confeti con un texto grande. Para logros, cifras redondas, lanzamientos, "¡lo conseguimos!", finales de vídeo. | ReelKit |
| `comunidad` | Comunidad | Flor = tu comunidad o tu negocio; abejas = personas. Para seguidores, clientes, actividad, gente que llega (nuevos) o se va (bajas). | ReelKit |
| `crecimiento` | Crecimiento | Brote que crece hasta florecer con el sol saliendo, contador que sube y gráfica opcional. Para crecimiento, seguidores, ventas, resultados. | ReelKit |
| `dinero` | Dinero y ahorro | Hucha que se llena de monedas mientras sube un contador. Para ahorro, ingresos, precios, "lo que te ahorras al mes". | ReelKit |
| `embudo` | Embudo | Embudo: muchas personas entran, pocas salen convertidas en monedas que se apilan. Para pipeline, leads, conversión, "de visitas a clientes". | ReelKit |
| `idea` | Idea | Bombilla que se enciende y espanta las dudas. Para "la clave es…", trucos, ideas, el momento en que algo se entiende. | ReelKit |
| `mensajes` | Mensajes | Mensajes preparados que la persona envía con un toque: sobres que vuelan del bocadillo central a varios avatares, que reciben su check. Para seguimiento, mensajes personalizados, avisos, reactivar clientes. | ReelKit |
| `nota` | Nota | Marcador con una nota de 0 a 100 y cinco barras. Para puntuaciones, valoraciones, "cómo está tu negocio", comparativas. | ReelKit |
| `paisaje` | Paisaje (fondo) | Fondo animado de paisaje con capas en parallax, hora del día (amanecer, día, atardecer, noche), ciudad y confeti opcionales. Para poner detrás de la cara o entre partes. | ReelKit |
| `pasos` | Lista de pasos | Pasos numerados que entran uno a uno, se unen con una línea y se marcan con un check. Para tutoriales, "en 3 pasos", listas y procesos. | ReelKit |
| `tiempo` | Tiempo | Reloj que frena y suelta "horas" (fichas) que se apilan con un contador. Para automatizar, ahorrar tiempo, "recupera X horas a la semana". | ReelKit |

## Estilos de dibujo de las escenas (6)

Cómo se usa: `"params": { "estilo": "<id>" }` dentro de una escena

| id | Nombre | Qué hace | Autor |
|---|---|---|---|
| `acuarela` | Acuarela | Manchas de agua translúcidas con borde de pigmento sobre papel de grano. | ReelKit |
| `neon` | Neón | Noche azul con rejilla en perspectiva y tubos de neón con halo. | ReelKit |
| `oleo` | Óleo | Pinceladas con relieve, cerdas y textura de lienzo. | ReelKit |
| `papel` | Papel | Collage de papel recortado sobre cartulina kraft, con sombra dura. | ReelKit |
| `plano` | Plano | Vector limpio de paleta neutra con sombras suaves. | ReelKit |
| `tiza` | Tiza | Pizarra verde con rellenos rayados y trazos granulados. | ReelKit |

## Sonido (sfx y música sintetizados) (18)

Cómo se usa: `{ "tipo": "sfx", "t": 8, "sonido": "<id>" }` o `{ "tipo": "musica", "params": { "genero": "<id>" } }`

| id | Nombre | Qué hace | Autor |
|---|---|---|---|
| `whoosh` | Whoosh (barrido) | sfx | ReelKit |
| `swoosh` | Swoosh (zoom rápido) | sfx | ReelKit |
| `golpe` | Golpe suave | sfx | ReelKit |
| `impacto` | Impacto grave (suave) | sfx | ReelKit |
| `subida` | Subida suave (riser) | sfx | ReelKit |
| `reverse` | Platillo al revés | sfx | ReelKit |
| `destello` | Destello brillante | sfx | ReelKit |
| `pop` | Pop | sfx | ReelKit |
| `clic` | Clic | sfx | ReelKit |
| `tecleo` | Tecleo | sfx | ReelKit |
| `campana` | Campanita (ding) | sfx | ReelKit |
| `burbuja` | Burbuja | sfx | ReelKit |
| `aviso` | Aviso (dos notas) | sfx | ReelKit |
| `lofi` | Lofi | música: Piano eléctrico cálido, bombo y caja polvorientos, vinilo y swing. Para hablar con calma. | ReelKit |
| `chill` | Chill | música: Arpegio suave, pad y palmadas con reverb. Tranquila pero con movimiento. | ReelKit |
| `house-suave` | House suave | música: Deep house tranquilo: bombo a negras suave, acordes de piano filtrados y bajo a contratiempo. Para dinamismo sin agobiar. | ReelKit |
| `acustico` | Acústico | música: Guitarra rasgueada, shaker y bombo blando. Cercano y optimista, estilo folk-pop tranquilo. | ReelKit |
| `ambient` | Ambient | música: Pads largos, notas sueltas de marimba y mucha reverb, sin batería. Para reflexiones y momentos tranquilos. | ReelKit |
