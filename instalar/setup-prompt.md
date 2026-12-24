# Install ReelKit Studio by pasting a prompt into Claude Code

If you already use Claude Code, copy the block below and paste it into a new session. Claude will ask you before installing anything, and it will answer in your language.

---

```text
I want to install ReelKit Studio, a free, local reel editor (open source, MIT license): https://github.com/thedestructorrrr/reelkit-studio

Go step by step and explain each step in one sentence before doing it. Reply in my own language (the one I use in my next messages, or my system language), even though this prompt is in English. Ask me before installing any program on the system.

1. Check which system I have (Windows, Mac or Linux) and check, without installing anything yet:
   - Node.js 20 or newer (`node -v`)
   - FFmpeg and ffprobe (`ffmpeg -version`)
   - uv (`uv --version`)
   - Chrome, Chromium or Edge (the panel uses it to render the video)
   - I already have Claude Code.
   Show me a table with what is there and what is missing.

2. Run the official ReelKit Studio installer, first in dry-run mode to see what it would do:
   - Windows (PowerShell):  $env:REELKIT_PRUEBA='1'; irm https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.ps1 | iex
   - Mac or Linux:          curl -fsSL https://github.com/thedestructorrrr/reelkit-studio/raw/main/instalar/install.sh | sh -s -- --prueba
   Summarize what it will do and, if I say yes, run it for real (without REELKIT_PRUEBA / without --prueba).
   The installer puts the program in ~/ReelKit/app, creates its own Python in ~/ReelKit/python (it does not touch the system one) and a "ReelKit Studio" shortcut.

3. If something fails, read the message, tell me what happened in plain words and suggest the fix. Do not delete any of my folders outside ~/ReelKit.

4. Install the ReelKit Studio plugin for Claude Code:
   /plugin marketplace add https://github.com/thedestructorrrr/reelkit-studio
   /plugin install reelkit@reelkit
   and tell me how to check that it is active.

5. Run `node ~/ReelKit/app/motor/cli.mjs doctor` and show me the result.

6. Open the panel with the shortcut (or `node ~/ReelKit/app/instalar/arrancar.mjs`) and tell me the address (http://127.0.0.1:4777).

7. To finish, explain in 5 lines how to edit my first reel: upload the video, pick one of the 3 styles and ask for changes like "at second 12 add a zoom" or "cut from 30 to 35", from the panel or from here.

No API key is needed. Do not ask me for keys; if I want to add an optional one (OpenAI, ElevenLabs), I will do it myself from the panel.
```

---

## What it does and what it doesn't

- It uses the same installers as the one-line command in the README. You can read them first: `instalar/install.ps1` and `instalar/install.sh`.
- It does not upload your videos anywhere and does not use the Claude API: the plugin works with your own Claude Code session.
- Everything stays in the `ReelKit` folder in your user folder. To uninstall, delete that folder and the shortcut.
