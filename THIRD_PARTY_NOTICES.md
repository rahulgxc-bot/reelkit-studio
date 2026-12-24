# Third-party notices

ReelKit Studio's own code is under the [MIT license](LICENSE). It uses the third-party software and assets below, each under its own license. Some of them ship inside this repository; others are downloaded by npm or by the installer on your computer and are **not** bundled here.

More detail (in Spanish) in [docs/LICENCIAS.md](docs/LICENCIAS.md).

## Included in this repository

| Component | Where | License | Notice |
|---|---|---|---|
| Montserrat (The Montserrat Project Authors) | `estilos/fuentes/Montserrat-*.ttf` | SIL Open Font License 1.1 | [`estilos/fuentes/OFL.txt`](estilos/fuentes/OFL.txt) |
| Bebas Neue (The Bebas Neue Project Authors) | `estilos/fuentes/BebasNeue-Regular.ttf` | SIL Open Font License 1.1 | [`estilos/fuentes/OFL.txt`](estilos/fuentes/OFL.txt) |
| Space Grotesk (The Space Grotesk Project Authors) | `escenas/fuentes/*.woff2` | SIL Open Font License 1.1 | [`escenas/fuentes/OFL.txt`](escenas/fuentes/OFL.txt) |
| Inter (The Inter Project Authors) | `panel/public/fuentes/inter.woff2` | SIL Open Font License 1.1 | [`panel/public/fuentes/OFL.txt`](panel/public/fuentes/OFL.txt) |
| YuNet face detector (OpenCV Zoo) | `motor/modelos/face_detection_yunet_2023mar.onnx` | MIT | [`motor/modelos/LICENSE-yunet.txt`](motor/modelos/LICENSE-yunet.txt) |

## Installed separately (not bundled)

| Component | Installed by | License | Notes |
|---|---|---|---|
| [GSAP](https://gsap.com) | `npm install` | GSAP **Standard "No Charge" License** ([gsap.com/standard-license](https://gsap.com/standard-license)). **Not MIT** and not an open-source license | Free to use, also commercially. It is downloaded from npm by each user and is not copied into this repository. Its copyright notices must not be removed. |
| [Puppeteer](https://github.com/puppeteer/puppeteer) (`puppeteer-core`, `@puppeteer/browsers`) | `npm install` | Apache-2.0 | Drives a local Chrome/Chromium/Edge to render frames. |
| [Whisper](https://github.com/openai/whisper) (model weights) | downloaded on first use | MIT | Speech-to-text models, run on your computer. |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and its converted Whisper models | installer (Python venv) | MIT | Local transcription engine (built on CTranslate2, MIT). |
| [FFmpeg](https://ffmpeg.org) | installer or your system | LGPL-2.1+ / GPL depending on the build | Called as a separate program; not linked or bundled. |
| Chrome, Chromium or Edge | already on your computer | their own licenses | Used headless for rendering. |

The full npm dependency tree is listed with its licenses in [docs/LICENCIAS.md](docs/LICENCIAS.md). None of the production dependencies are GPL, AGPL or SSPL.

## Optional online services

ElevenLabs, OpenAI and APIMart are only used if you add your own API key. What you generate with them is subject to your account's terms with each provider (for example, ElevenLabs' free plan requires attribution and does not allow commercial use).

## Trademarks

ReelKit Studio is an independent project. It is not affiliated with or endorsed by Anthropic, OpenAI, ElevenLabs or APIMart. Claude and Claude Code are trademarks of Anthropic. All other names belong to their respective owners and are used only to describe compatibility.
