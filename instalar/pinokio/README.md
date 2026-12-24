# ReelKit Studio on Pinokio

One-click launcher for [Pinokio](https://pinokio.co). Script format `version: "5.0"`, checked against launchers published in December 2026.

- `install.js`: clones ReelKit Studio into `app/`, installs the Node dependencies and creates `app/env` (Python 3.11 with faster-whisper, using uv).
- `start.js`: starts the panel on a free port chosen by Pinokio and shows the "Abrir ReelKit Studio" (Open ReelKit Studio) button.
- `update.js` and `reset.js`: update and delete the app. Projects are stored in `datos/` and are not deleted.

To publish it: Pinokio installs from the root of a git repository, so this folder has to live in its own repo (for example `reelkit.pinokio`), which already points to this repo in `install.js`.

Not tested inside Pinokio yet: if something fails, open an issue with the output of the Pinokio terminal.
