---
name: reelkit
description: 'Edita reels, Shorts y TikToks en local con ReelKit Studio (herramientas MCP reelkit_*): crear proyecto desde vídeos, quitar silencios, subtítulos, elegir entre 3 estilos, poner zooms, efectos, sonidos, escenas y música en segundos concretos, cortar, subir o bajar volumen, mirar fotogramas y exportar a 1080x1920. Úsala cuando el usuario quiera editar o montar un vídeo vertical o pida cambios como "en el segundo 12 pon un zoom", "corta del 30 al 35", "hazlo más dinámico" o "baja la música". / Edit vertical short videos locally with ReelKit Studio.'
---

# Editar reels con ReelKit Studio

Todo pasa en el ordenador del usuario. El panel (http://127.0.0.1:4777) enseña cada cambio en directo y todo se puede deshacer.

## Flujo
1. **Proyecto**: `reelkit_crear_proyecto` con las rutas de los vídeos (en orden) y el guion si lo hay. Si ya existe, `reelkit_listar_proyectos` + `reelkit_abrir_proyecto`.
2. **Procesar**: `reelkit_procesar` (silencios, 9:16, Whisper local, un plan y una vista previa por estilo). Tarda minutos.
3. **Estilos**: enseña los 3 (limpio, viral, animado). Mira un par de fotogramas de cada uno con `reelkit_fotograma estilo=…`, descríbelos en una línea y deja elegir al usuario. Luego `reelkit_elegir_estilo`.
4. **Editar**: `reelkit_estado` para ver la transcripción y los eventos con sus tiempos, y `reelkit_aplicar_orden` con órdenes concretas. Los tiempos son SIEMPRE segundos del vídeo final. Después de cortar, los tiempos posteriores se desplazan, así que manda los cortes de atrás hacia delante o vuelve a leer el estado.
5. **Comprobar**: `reelkit_fotograma` en los segundos que has tocado. Mira que los subtítulos no tapen la cara, que el texto se lea y que el efecto esté donde toca. Si algo falla, `reelkit_deshacer` y prueba otra cosa.
6. **Exportar**: `reelkit_render`. Da la ruta del mp4 al usuario.

Procesar, las vistas previas y exportar tardan minutos. Si una herramienta dice que «sigue en segundo plano», no la relances: avisa al usuario y consulta `reelkit_estado` cada minuto. Mientras tanto, `reelkit_fotograma fuente="base"` enseña el vídeo sin efectos al momento.

Catálogos: `reelkit_listar_efectos` (efectos, sonidos, música, subtítulos), `reelkit_listar_escenas` y `reelkit_listar_estilos`. Usa solo ids que aparezcan ahí. Si algo falla por la instalación, usa `reelkit_doctor`.

## Qué hace bueno a un reel
- La voz empieza en el fotograma 0, sin título. El gancho "de pecho" tiene de 3 a 5 palabras y entra con un golpe de escala (de 1,35 a 1).
- Subtítulos de 1 a 3 palabras (casi siempre 2), blancos y gruesos con contorno, al 70 % de la altura (al 47 % si la cara está abajo) y palabras clave en color.
- Ritmo: un cambio visual cada 0,4-1 s en las partes de montaje. Nada de pausas muertas.
- Audio: música 17-18 dB por debajo de la voz y bajada poco a poco al final, nunca en seco. Sfx al 30 %, solo en el gancho y en unos 8 momentos clave.
- Evita música épica, risers fuertes, adornos que no cuentan lo que se dice y tapar la cara mientras habla.

## De petición vaga a órdenes
Lee primero la transcripción y busca los momentos que lo justifican. Después aplica órdenes y resume en una línea qué has puesto y en qué segundos.
- **"Más dinámico"**: zooms de 1,1 a 1,2 en las frases fuertes cada 2-4 s, un `whip` o `flash` en los cambios de tema, sfx `whoosh` en 2-3 de ellos y corta las muletillas.
- **"Más tranquilo" o "más limpio"**: quita flashes y la mayoría de los sfx (`quitar` por id), deja zooms suaves (1,05-1,08) y baja la música 2-3 dB.
- **"Que enganche más"**: gancho de 3-5 palabras con lo más fuerte de la primera frase en t=0, `palabra-gigante` en la idea clave y corta la presentación si tarda en llegar al grano.
- **"Más corto"** o **"déjalo en 30 s"**: corta repeticiones, ejemplos de más y despedidas largas. Nunca cortes el gancho ni la llamada a la acción.
- **"No se oye" o "la música molesta"**: `volumen` de la pista `voz` +2/+3 dB o de la `musica` −3 dB (o solo en ese tramo, con desde/hasta).
- **"Pon algo visual cuando hablo de X"**: busca el segundo de X en la transcripción y pon una `escena` de 3-5 s en modo `tarjeta` (no tapa la cara) con la escena que mejor lo cuente.

Si la petición es ambigua y el cambio es grande (borrar mucho, cambiar de estilo), pregunta antes. Si es pequeño, hazlo y di cómo deshacerlo.
