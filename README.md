<p align="center"><img src="instalar/reelkit.png" width="96" alt="ReelKit Studio icon"></p>

<h1 align="center">ReelKit Studio</h1>

<p align="center"><b>Edit reels for free, locally, by talking to it.</b><br>
Drop in a talking-head video. ReelKit Studio cuts the silences, adds word-by-word captions and gives you 3 edits to pick from. Then you ask for changes like "zoom in at 0:12" or "cut from 30 to 35", by typing or by voice.</p>

<p align="center"><a href="README.es.md">Leer en español</a> · <a href="docs/GALERIA.md">Gallery</a> · <a href="CONTRIBUTING.md">Contribute</a></p>

<p align="center"><img src="docs/media/demo.gif" width="720" alt="ReelKit Studio: the welcome check, the 3 styles playing, two typed edits and the result"></p>

## Install (one line)


**Windows** (PowerShell):

```powershell
irm https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.ps1 | iex
```

**Mac / Linux**:

```sh
curl -fsSL https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.sh | sh
```

The installer explains each step as it goes. It checks or installs Node 20+, FFmpeg and a private Python with faster-whisper (through uv, so your system Python is not touched), downloads ReelKit Studio into `~/ReelKit/app`, creates a **ReelKit Studio** shortcut and opens the panel. Run it again at any time to update. Add `--prueba` (Mac/Linux) or `$env:REELKIT_PRUEBA='1'` (Windows) to see what it would do without changing anything.

Other ways: paste [`instalar/setup-prompt.md`](instalar/setup-prompt.md) into Claude Code and let it install everything, or use the [Pinokio launcher](instalar/pinokio/).

## How it works

| 1. Upload | 2. Pick one of 3 styles | 3. Ask for changes |
|---|---|---|
| <img src="docs/media/subir.png" width="260" alt="Upload screen"> | <img src="docs/media/estilos.png" width="260" alt="Three styles side by side"> | <img src="docs/media/editor.png" width="260" alt="Timeline with voice commands"> |
| One video or several clips, plus your script if you have one. | **Clean**, **Viral** and **Animated**, each with a looping preview. | "At second 12 add a zoom", "lower the music", "remove the last effect". Every change shows up on the timeline and can be undone. |

Export is 1080×1920 at −14 LUFS, ready for Reels, Shorts and TikTok.

### Before and after

<a href="docs/media/antes-despues.mp4"><img src="docs/media/antes-despues.png" width="540" alt="Raw video on the left, the same video after ReelKit Studio on the right"></a>

Left, the raw take with its pauses and a filler "eh". Right, what ReelKit Studio made from it: silences cut, word-by-word captions, the Viral style, plus two typed edits ("add a zoom at second 4", "giant word FREE at 8"). The demo is narrated in Spanish, so its captions are in Spanish; the panel and the commands are in English. [Watch the 15 s clip](docs/media/antes-despues.mp4). The demo uses no real people: the voice is a stock text-to-speech voice and the images are ReelKit Studio's own animated scenes.

## What people use it for

- **Daily tips on Reels, Shorts and TikTok.** Record yourself talking for a minute and get it back with the pauses cut and word-by-word captions, without knowing how to edit.
- **Small businesses and freelancers.** Explain a product, a service or a common question in a short vertical video, without paying for an editor or an app subscription.
- **Teachers and course creators.** Turn a short explanation into a captioned clip. The animated scenes (steps, calendar, growth, before/after) help illustrate the point.
- **Creators in any language.** Captions work in every language Whisper supports. The panel is in English and Spanish.
- **Footage you can't upload anywhere.** Client work, unreleased products, internal videos: everything runs on your computer. Nothing leaves it unless you add an optional key and ask for a cloud feature yourself.
- **Claude Code users.** Edit by chatting ("cut the first 3 seconds and add a zoom when I say the price") and watch each change appear in the panel.

## Your first reel, step by step

1. **Install** with the one-line command above. It creates a **ReelKit Studio** shortcut: double-click it and the panel opens in your browser at `http://127.0.0.1:4777`.
2. **Welcome check.** The first time, it checks FFmpeg, Chrome and Whisper, offers the optional keys and asks three quick questions (pace, music, caption size). You can skip the keys.
3. **New video.** Drag in one video or several clips; they are joined in the order you choose. Paste your script if you have one: names come out spelled right and repeated takes are removed more accurately. Click **Edit video**. A 40-second take is ready in about 2–3 minutes on a normal laptop.
4. **Pick a style.** The three versions play side by side. Choose one; you can switch later.
5. **Ask for changes.** Type them, or click the microphone, say them and click again: *"zoom in at 0:12"*, *"cut from 30 to 35"*, *"lower the music"*, *"giant word FREE at 8"*, *"remove the last effect"*. Every change appears on the timeline. Click an item and press Delete to remove it, `Ctrl+Z` to undo, Space to play.
6. **Export.** Click **Export** to get a 1080×1920 MP4 at −14 LUFS. It is also saved in `~/ReelKit/proyectos/<project>/salida/final.mp4`.

### Optional extras

| Generate with AI | Chat with Claude Code |
|---|---|
| <img src="docs/media/ia.png" width="400" alt="Generate with AI screen with image, video and sound recipes"> | <img src="docs/media/claude.png" width="400" alt="Editor with the chat sent to Claude Code"> |
| With your own APIMart key: realistic photos and short animated b-roll. With ElevenLabs: sound effects. The cost is shown before anything is sent, and anything over your limit asks first. | Send the chat to your own Claude Code session and it edits the reel with ReelKit Studio's tools. Experimental: see [docs/PROBAR-CHAT-CLAUDE.md](docs/PROBAR-CHAT-CLAUDE.md). |

## Why ReelKit Studio

|  | ReelKit Studio | Descript · CapCut · Submagic · OpusClip | video-use |
|---|---|---|---|
| Price | Free, MIT | Paid plans or credits | Free |
| Where your video goes | Stays on your computer | Uploaded to their cloud | Local, but audio is sent for transcription |
| Transcription | Whisper on your machine | Their servers | ElevenLabs Scribe (paid API) |
| Visual editor | Panel on `localhost` | Yes | No (Claude Code only) |
| Edit by voice or text, with timestamps | Yes | Partly | Through Claude Code |
| Works with Claude Code | Yes (plugin, uses your own session) | No | Yes |

Competitor details as of December 2026; check their sites for current plans.

## Features

- **Silence removal**: cuts pauses longer than 0.28 s and leaves a little air so it doesn't sound choppy. Also drops repeated takes and false starts.
- **Word-by-word captions**: 7 styles (two white words, one word, viral pop, karaoke, color box, highlighter, minimal lowercase). Keywords in color. [See them all](docs/GALERIA.md).
- **3 edits to choose from**: Clean, Viral and Animated, each one a JSON file you can copy and change.
- **Edit with timestamps**: "12", "12.5", "0:12" or "1:05". Zooms, cuts, volume, effects, sound effects, scenes, music. Undo and redo.
- **Voice commands**: recorded in the browser and transcribed with Whisper on your machine.
- **13 animated scenes** (growth, steps, calendar, money, before/after…) in 6 drawing styles: oil, watercolor, paper, chalk, neon and flat.
- **Sound with no licensing trouble**: 13 sound effects and 5 music genres, all synthesized by code. Music ducks under your voice.
- **Claude Code plugin**: 16 MCP tools. Changes made by Claude appear live in the panel.
- **Optional keys** for faster or extra features: OpenAI (cloud transcription), ElevenLabs (sound effects), APIMart (images and video). Nothing is required. Any key you add (APIMart, ElevenLabs or OpenAI) is stored only on your computer, in `~/ReelKit/config.json`, and is never sent to the browser or to anyone other than that provider.

## Use it with Claude Code

ReelKit Studio works with Claude Code through a plugin. It uses **your own Claude Code session**: no API key, no proxy, and it never reads your Claude credentials.

```text
/plugin marketplace add https://github.com/thedestructorrrr/reelkit-studio
/plugin install reelkit@reelkit
```

Then just ask: *"Edit ~/Videos/take3.mp4 in the viral style and put a zoom at 0:08."* The panel shows each change as it happens. Details in [`plugin/README.md`](plugin/README.md).

## Command line

```sh
reelkit doctor                       # checks FFmpeg, Chrome, Whisper, GPU
reelkit editar video.mp4 --estilo viral
reelkit orden <id> '{"tipo":"zoom","t":12,"dur":0.6}'
reelkit render <id>
```

## FAQ

**Is it free?** Yes. MIT license, no account, no watermark, no credits.

**Are my videos uploaded anywhere?** No. Everything runs on your computer and your files live in `~/ReelKit`. The only exception is if you add an optional API key yourself (for example OpenAI for faster transcription); then that service receives the audio.

**Which API keys do I need?** None. If you add one (APIMart, ElevenLabs or OpenAI), it is saved only on your computer (`config.json` in your `ReelKit` folder). The panel never sends it to the browser, and it only travels to that provider when you use its feature.

**What do I need on my computer?** Windows 10/11, macOS or Linux, about 2 GB free, and Chrome, Chromium or Edge. An NVIDIA GPU makes transcription faster but is not required.

**Which languages?** Captions work in any language Whisper supports. The panel is in English and Spanish and follows your browser language. Adding a language is one file, `i18n/<code>.json`, and more than a dozen are open as [good first issues](https://github.com/thedestructorrrr/reelkit-studio/labels/good%20first%20issue+label%3Ai18n).

**How do I uninstall it?** Delete the `ReelKit` folder in your user folder and the shortcut.

## Contributing

The fastest way in is to add a caption style, an effect, a scene, a sound or a translation: each one is a single file, and contributors are credited by name in the [gallery](docs/GALERIA.md) and below. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and pick one of the [good first issues](https://github.com/thedestructorrrr/reelkit-studio/labels/good%20first%20issue). **One good first issue per person**, so there is room for everyone who is starting out; after that, any other issue is yours to take.

## Contributors

Thank you to everyone who has made ReelKit Studio better.

<!-- colaboradores:inicio -->
| | Contributor | Contribution |
|---|---|---|
| <img src="https://github.com/anushkasingh-commits.png?size=80" width="40" height="40" alt=""> | [anushkasingh-commits](https://github.com/anushkasingh-commits) | Check translation keys across all i18n language files ([#19](https://github.com/thedestructorrrr/reelkit-studio/pull/19)) |
<!-- colaboradores:fin -->

This list is generated from merged pull requests with `npm run colaboradores`.

## License

[MIT](LICENSE) © ReelKit Studio contributors. Fonts are under the SIL Open Font License. GSAP is installed from npm under its own license (the [GSAP Standard "No Charge" License](https://gsap.com/standard-license), not MIT) and is not bundled in this repository. Every third-party component and its license is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

> **ReelKit Studio is an independent project. Not affiliated with or endorsed by Anthropic, OpenAI, ElevenLabs or APIMart. Claude and Claude Code are trademarks of Anthropic.** They are named only to say what ReelKit Studio works with.
