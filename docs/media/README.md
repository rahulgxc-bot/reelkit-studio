# README screenshots, GIF and video

Everything here was made with ReelKit Studio itself (the real engine, not the test stub), with the panel in English, on a neutral demo video: no real people, no third-party brands and no personal data on screen.

| File | What it shows | Size |
|---|---|---|
| `demo.gif` | 12 s of the panel: setup check, the 3 styles playing, two typed commands ("add a zoom at second 4", "giant word FREE at 8") and the result | 720 px wide, 13 fps, ~1.3 MB |
| `antes-despues.mp4` | The raw video and the edited one (Viral style + the two commands), side by side, labelled BEFORE / AFTER | 1080×1040, 15 s, ~0.9 MB |
| `antes-despues.png` | Cover for `antes-despues.mp4` (in the README it links to the video) | 720 px wide |
| `bienvenida.png` | Setup check the first time the panel opens | 1560 px wide |
| `subir.png` | Upload screen with the clip loaded | 1560 px wide |
| `estilos.png` | The same video in the 3 styles (Clean, Viral, Animated) | 1560 px wide |
| `editor.png` | Editor with the timeline and the two commands applied | 1560 px wide |
| `claude.png` | Editor chat sent to Claude Code over the channel: a real conversation (Claude Code with Sonnet, only the ReelKit MCP tools allowed), one question and one edit | 1560 px wide |
| `ia.png` | "Generate with AI" with the recipes, in simulated mode (`REELKIT_SIMULADO=1`): nothing is sent or spent and no balance is shown | 1560 px wide |

## How the demo was made

- **Voice**: a stock (*premade*) ElevenLabs voice speaking Spanish, with the multilingual model. It is not a cloned voice and does not imitate anyone. The script (about 380 characters) explains what ReelKit Studio is, with pauses and a few "eh"s so the cuts show. That is why the captions are in Spanish; the giant word is "FREE" because the voice says "gratis" there.
- **Picture**: our own animated scenes (`escenas/`: clock, light bulb, piggy bank, steps, landscape and confetti) in watercolour style, 1080×1920, with no captions, so the "before" really is raw.
- **Editing**: in the panel, with the real engine and local Whisper: process, 3 styles, pick Viral, two typed commands and export.

## How to regenerate them

1. Start a panel with a fresh data folder and the interface in English. In `REELKIT_HOME/config.json` put `{ "idioma": "en", "whisper": { "idioma": "es" } }` (the panel language and the audio language are separate settings). Then run `REELKIT_HOME=<folder> REELKIT_PUERTO=<port> REELKIT_SIMULADO=1 npm run panel`. `REELKIT_SIMULADO=1` only affects the AI providers, not the editing engine.
2. Drive the panel with `puppeteer-core` (the browser from `escenas/navegador.mjs`) at 1300×812 with `deviceScaleFactor: 1.2`, which gives the 1560 px screenshots, and the browser started with `--lang=en-US`. Upload the demo video, wait for the 3 styles, pick Viral, type the two commands, take the screenshots and export.
3. **GIF**: JPEG screenshots every ~66 ms while the walkthrough runs (welcome, styles, the two commands, playback). The waits for the preview are sped up when the frames are put together (concat list with durations), and then:
   ```bash
   ffmpeg -f concat -safe 0 -i lista.txt -vf "fps=13,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" demo.gif
   ```
4. **Before/after**: the raw video and the exported reel, each scaled to 540×960, side by side under an 80 px band with the labels in Montserrat Black (`estilos/fuentes/`):
   ```bash
   ffmpeg -i raw.mp4 -i edited.mp4 -filter_complex "[0:v]scale=540:960,setsar=1,fps=30[a];[1:v]scale=540:960,setsar=1,fps=30[d];[a][d]hstack=inputs=2,pad=1080:1040:0:80:color=0x0e0e10,drawbox=x=539:y=80:w=2:h=960:color=0x0e0e10:t=fill,drawtext=fontfile=Montserrat-Black.ttf:text='BEFORE · raw':fontsize=40:fontcolor=0xc8c8cc:x=(540-tw)/2:y=(80-th)/2,drawtext=fontfile=Montserrat-Black.ttf:text='AFTER · ReelKit Studio':fontsize=40:fontcolor=0xff5b3a:x=540+(540-tw)/2:y=(80-th)/2[v]" -map "[v]" -map 1:a -t 15 -c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 128k antes-despues.mp4
   ffmpeg -ss 2.2 -i antes-despues.mp4 -frames:v 1 -vf scale=720:-2 antes-despues.png
   ```
5. **Claude Code chat**: as in [`docs/PROBAR-CHAT-CLAUDE.md`](../PROBAR-CHAT-CLAUDE.md), with an MCP config of your own pointing both servers at the same `REELKIT_HOME` and port: `claude --dangerously-load-development-channels server:reelkit-canal --mcp-config <file> --strict-mcp-config --model sonnet --allowedTools mcp__reelkit mcp__reelkit-canal`. Then write in the editor chat with the Claude Code tab selected.

Before replacing a file, look at the frames: clean captions, nothing cut off, and no local path, Windows user name, key, balance, brand or client on screen. Local paths (the Chrome path and the data folder in the setup check) are cut down to the file name before the screenshots are taken.

## Limits

- `npm run revisar` rejects files over 5 MB. All of `docs/media` should stay under 15 MB (it is ~4 MB now).
- `.gitignore` ignores `*.mp4`, except `docs/media/*.mp4`.
- GitHub does not play an `.mp4` from the repository inside the README, so the cover links to the file. To get the player inside the page, drag `antes-despues.mp4` into the README while editing it on the web, and GitHub uploads it as an attachment (`user-attachments`).
