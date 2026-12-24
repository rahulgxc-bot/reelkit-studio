# Licenses

ReelKit Studio's code is **MIT** (see `LICENSE`). This document lists what ships inside the repository and what gets installed with `npm install`, with its license. Reviewed on 2026-12-21: the npm ones by reading each package's `package.json` in `node_modules` (`license-checker` was not used).

## What ships inside the repository

| File | What it is | License | Notice |
|---|---|---|---|
| `estilos/fuentes/Montserrat-Variable.ttf` | Montserrat (The Montserrat Project Authors) | SIL OFL 1.1 | `estilos/fuentes/OFL.txt` |
| `estilos/fuentes/Montserrat-Black.ttf` | Static instance (weight 900) of the one above | SIL OFL 1.1 (derivative work; Montserrat has no *Reserved Font Name*) | `estilos/fuentes/OFL.txt` |
| `estilos/fuentes/BebasNeue-Regular.ttf` | Bebas Neue (The Bebas Neue Project Authors) | SIL OFL 1.1 | `estilos/fuentes/OFL.txt` |
| `escenas/fuentes/space-grotesk-latin-{500,700}-normal.woff2` | Space Grotesk (The Space Grotesk Project Authors) | SIL OFL 1.1 | `escenas/fuentes/OFL.txt` |
| `panel/public/fuentes/inter.woff2` | Inter 4.0, Latin subset (The Inter Project Authors) | SIL OFL 1.1 | `panel/public/fuentes/OFL.txt` |
| `panel/public/icono.svg`, `instalar/reelkit.png`, `instalar/reelkit.ico`, `instalar/pinokio/icon.png` | Our own icon, generated with `scripts/generar-icono.mjs` | MIT (ReelKit Studio) | — |
| `motor/modelos/face_detection_yunet_2023mar.onnx` | YuNet, the OpenCV Zoo face detector (232 KB). Used by `motor/lib/cara.py` with OpenCV 5, which no longer ships the Haar classifiers | MIT | `motor/modelos/LICENSE-yunet.txt` |
| Sounds and music | There are no files: they are synthesized on the fly (`sonido/`) | MIT (ReelKit Studio) | — |
| `docs/media/` | Screenshots, GIFs and before/after video made with ReelKit Studio itself. Images: our own scenes. Voice: a stock ElevenLabs voice (our own text, nobody cloned), generated with the project maintainer's paid account | MIT (ReelKit Studio); the voice audio, under ElevenLabs terms for paid accounts, which allow commercial use | — |

OFL fonts can be redistributed with MIT software as long as they come with their license (the three `OFL.txt` files are in place) and are not sold on their own. Fonts that the engine embeds as base64 inside compositions and videos are allowed: the OFL sets no conditions on what you make *with* the font.

AI-generated sounds (ElevenLabs) are not in the repository. They are stored in the user's `REELKIT_HOME/cache`, under the terms of their account. The panel shows the notice: on the free plan, non-commercial use only and with attribution.

## npm dependencies (`dependencies`)

| Package | License | MIT-compatible? |
|---|---|---|
| `puppeteer-core`, `@puppeteer/browsers` | Apache-2.0 | Yes |
| `gsap` 3.15 | GreenSock/Webflow "Standard 'no charge' license" (not an open source license) | Yes, with caveats: see below |
| `@hyperframes/core` | Apache-2.0 (LICENSE file; the package.json has no `license` field) | Yes, but it is **not used** (see below) |

Full installed tree (198 packages, counting optional per-platform ones):

- **MIT** (114), **ISC** (14), **BSD-2-Clause** (17), **BSD-3-Clause** (3), **0BSD** (1), **Apache-2.0** (29) and **Python-2.0** (1: `argparse`, permissive): all MIT-compatible.
- **LGPL-3.0-or-later** (13, all optional): the `@img/sharp-libvips-*` and `@img/sharp-win32-*` binaries from `sharp`, which **only come in through `@hyperframes/core`**. LGPL allows using them as a dynamically linked library from MIT code, but it is the only license in the tree with strong conditions. Removing `@hyperframes/core` removes them.
- No license in `package.json`: the four `@hyperframes/*` packages (core, lint, parsers, studio-server). They ship an Apache-2.0 LICENSE file.

No production dependency is GPL, AGPL or SSPL.

## GSAP: is it OK as a dependency of an MIT project?

GSAP is under the **Standard "No Charge" License** (gsap.com/standard-license; in force since 2025-04-30, amended on 2025-05-30). In short:

- **Allowed**: using it for free, also in commercial projects, "on any website, web app or digital interface".
- **Prohibited** ("Prohibited Uses"): using it in tools that let people *build visual animations without code* and that compete with Webflow's, unless you have written permission. Also removing or changing its copyright or trademark notices.
- It does not require attribution, and the license says nothing about redistributing it.

For ReelKit Studio:

1. **We do not redistribute it.** GSAP is not copied into the repository: it is an npm dependency, and each user downloads it from npm and accepts its license. The engine loads it from `node_modules/gsap/dist/gsap.min.js` inside the composition that Chrome renders, locally. Our code stays MIT; GSAP has its own license, and the README must say so (licenses section) so nobody thinks everything is MIT.
2. **The risk is the Webflow clause.** ReelKit Studio is a video editor, not a web animation builder, and the user does not design GSAP animations: they pick ready-made effects or ask for them by voice. The GSAP FAQ says AI-generated code is not a prohibited use and that visual tools that do not compete with Webflow "are encouraged". We believe we are within what is allowed. Still, it is a clause that Webflow interprets and can change.
3. **Recommendation:** keep GSAP (it is what the scenes and the HyperFrames community expect). Also:
   - In the README, under "Licenses": "ReelKit Studio is MIT. It uses GSAP, which has its own free license (gsap.com/standard-license)".
   - Do not copy `gsap.min.js` into the repository or the plugin; it must always come from npm.
   - Do not remove the copyright comment from `gsap.min.js` when embedding it in compositions or videos.
   - If ReelKit Studio ever exports editable web animations, ask Webflow first. If we ever had to move away from GSAP, the scenes use little of it (timelines and `fromTo`) and it could be replaced with the Web Animations API or anime.js (MIT).

## Pending (for the maintainer)

- **Remove `@hyperframes/core` from `package.json`.** No product file imports it (`grep` over motor, panel, mcp, escenas, efectos and estilos). It pulls in 102 of the 198 packages in the tree (sharp with LGPL libvips, esbuild, hono…), the only LGPL in the tree, and four packages with no license in `package.json`. Then run `npm install` to rebuild `package-lock.json`.
- Add the GSAP line to the README.
