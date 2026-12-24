# Licencias

El código de ReelKit Studio es **MIT** (ver `LICENSE`). Este documento recoge lo que va dentro del repositorio y lo que se instala con `npm install`, con su licencia. Revisado el 21/12/2026: las de npm, leyendo el `package.json` de cada paquete en `node_modules` (no se usó `license-checker`).

## Lo que va dentro del repositorio

| Archivo | Qué es | Licencia | Aviso |
|---|---|---|---|
| `estilos/fuentes/Montserrat-Variable.ttf` | Montserrat (The Montserrat Project Authors) | SIL OFL 1.1 | `estilos/fuentes/OFL.txt` |
| `estilos/fuentes/Montserrat-Black.ttf` | Instancia estática (peso 900) de la anterior | SIL OFL 1.1 (obra derivada; Montserrat no tiene *Reserved Font Name*) | `estilos/fuentes/OFL.txt` |
| `estilos/fuentes/BebasNeue-Regular.ttf` | Bebas Neue (The Bebas Neue Project Authors) | SIL OFL 1.1 | `estilos/fuentes/OFL.txt` |
| `escenas/fuentes/space-grotesk-latin-{500,700}-normal.woff2` | Space Grotesk (The Space Grotesk Project Authors) | SIL OFL 1.1 | `escenas/fuentes/OFL.txt` |
| `panel/public/fuentes/inter.woff2` | Inter 4.0, subconjunto latino (The Inter Project Authors) | SIL OFL 1.1 | `panel/public/fuentes/OFL.txt` |
| `panel/public/icono.svg`, `instalar/reelkit.png`, `instalar/reelkit.ico`, `instalar/pinokio/icon.png` | Icono propio, generado con `scripts/generar-icono.mjs` | MIT (ReelKit Studio) | — |
| `motor/modelos/face_detection_yunet_2023mar.onnx` | YuNet, detector de caras de OpenCV Zoo (232 KB). Lo usa `motor/lib/cara.py` con OpenCV 5, que ya no trae los clasificadores Haar | MIT | `motor/modelos/LICENSE-yunet.txt` |
| Sonidos y música | No hay archivos: se sintetizan al momento (`sonido/`) | MIT (ReelKit Studio) | — |
| `docs/media/` | Capturas, GIF y vídeo antes/después hechos con el propio ReelKit Studio. Imagen: escenas propias. Voz: una voz de serie de ElevenLabs (texto propio, sin clonar a nadie), generada con una cuenta de pago del responsable del proyecto | MIT (ReelKit Studio); el audio de la voz, según las condiciones de ElevenLabs para cuentas de pago, que permiten uso comercial | — |

Las fuentes OFL se pueden redistribuir junto a software MIT siempre que vayan con su licencia (los tres `OFL.txt` están en su sitio) y que no se vendan solas. Las fuentes que el motor incrusta en base64 dentro de las composiciones y de los vídeos están permitidas: la OFL no pone condiciones a lo que se hace *con* la fuente.

Los sonidos generados con IA (ElevenLabs) no van en el repositorio. Se guardan en `REELKIT_HOME/cache` del usuario, bajo las condiciones de su cuenta. El panel enseña el aviso: con el plan gratis, solo uso no comercial y con atribución.

## Dependencias de npm (`dependencies`)

| Paquete | Licencia | ¿Compatible con MIT? |
|---|---|---|
| `puppeteer-core`, `@puppeteer/browsers` | Apache-2.0 | Sí |
| `gsap` 3.15 | "Standard 'no charge' license" de GreenSock/Webflow (no es una licencia de código abierto) | Sí con matices: ver abajo |
| `@hyperframes/core` | Apache-2.0 (archivo LICENSE; el package.json no trae campo `license`) | Sí, pero **no se usa** (ver abajo) |

Árbol completo instalado (198 paquetes, contando los opcionales por plataforma):

- **MIT** (114), **ISC** (14), **BSD-2-Clause** (17), **BSD-3-Clause** (3), **0BSD** (1), **Apache-2.0** (29) y **Python-2.0** (1: `argparse`, permisiva): todas compatibles con MIT.
- **LGPL-3.0-or-later** (13, todos opcionales): los binarios `@img/sharp-libvips-*` y `@img/sharp-win32-*` de `sharp`, que **solo llegan por `@hyperframes/core`**. LGPL permite usarlos como biblioteca enlazada dinámicamente desde código MIT, pero es la única licencia con condiciones fuertes del árbol. Al quitar `@hyperframes/core`, desaparecen.
- Sin licencia en `package.json`: los cuatro `@hyperframes/*` (core, lint, parsers, studio-server). Llevan un archivo LICENSE Apache-2.0.

Ninguna dependencia de producción es GPL, AGPL ni SSPL.

## GSAP: ¿vale como dependencia de un proyecto MIT?

GSAP está bajo la **Standard "No Charge" License** (gsap.com/standard-license; en vigor desde el 30/04/2025, modificada el 30/05/2025). En resumen:

- **Se permite**: usarlo gratis, también en proyectos comerciales, «en cualquier web, aplicación web o interfaz digital».
- **Se prohíbe** («Prohibited Uses»): usarlo en herramientas que permitan *crear animaciones visuales sin código* y que compitan con las de Webflow, salvo permiso por escrito. También quitar o cambiar sus avisos de copyright o de marca.
- No exige atribución, y la licencia no dice nada sobre redistribuirlo.

Para ReelKit Studio:

1. **No lo redistribuimos.** GSAP no está copiado en el repositorio: es una dependencia de npm, y cada usuario la descarga de npm aceptando su licencia. El motor lo carga desde `node_modules/gsap/dist/gsap.min.js` dentro de la composición que pinta Chrome, en local. Nuestro código sigue siendo MIT; GSAP tiene su propia licencia, y hay que decirlo en el README (sección de licencias) para que nadie crea que todo es MIT.
2. **El riesgo está en la cláusula de Webflow.** ReelKit Studio es un editor de vídeo, no un constructor de animaciones web, y el usuario no diseña animaciones GSAP: elige efectos ya hechos o los pide con la voz. La FAQ de GSAP dice que el código generado por IA no es un uso prohibido y que las herramientas visuales que no compiten con Webflow «se fomentan». Creemos que entramos en lo permitido. Aun así, es una cláusula que Webflow interpreta y puede cambiar.
3. **Recomendación:** mantener GSAP (es lo que esperan las escenas y la comunidad de HyperFrames). Además:
   - En el README, en «Licencias»: «ReelKit Studio es MIT. Usa GSAP, que tiene su propia licencia gratuita (gsap.com/standard-license)».
   - No copiar `gsap.min.js` dentro del repositorio ni del plugin; que siempre venga de npm.
   - No quitar el comentario de copyright de `gsap.min.js` al incrustarlo en composiciones o vídeos.
   - Si algún día ReelKit Studio exporta animaciones web editables, preguntar antes a Webflow. Si hiciera falta salir de GSAP, las escenas usan poco de él (timelines y `fromTo`) y se podría cambiar por la Web Animations API o por anime.js (MIT).

## Pendiente (para el coordinador)

- **Quitar `@hyperframes/core` de `package.json`.** Ningún archivo del producto lo importa (`grep` en motor, panel, mcp, escenas, efectos y estilos). Arrastra 102 de los 198 paquetes del árbol (sharp con libvips LGPL, esbuild, hono…), la única LGPL del árbol, y cuatro paquetes sin licencia en `package.json`. Después, `npm install` para rehacer `package-lock.json`.
- Añadir al README la línea sobre GSAP.
