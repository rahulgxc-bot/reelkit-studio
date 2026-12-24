# ReelKit Studio for Claude Code

Edit your reels by talking to **your own Claude Code**, with your session and your subscription. ReelKit Studio does not use the Anthropic API, does not read your Claude credentials and does not sit in the middle. Whatever Claude changes shows up live in the panel (http://127.0.0.1:4777).

There are two plugins in the `reelkit` marketplace:

| Plugin | What it does |
|---|---|
| `reelkit` | MCP server with the `reelkit_*` tools and the `reelkit:reelkit` skill. It is all you need. |
| `reelkit-canal` | **Optional and experimental.** What you type in the panel chat reaches your Claude Code session, and Claude answers in the panel. It uses *Channels*, which is in *research preview*. |

## Install

First install ReelKit Studio (engine and panel) with the installer from the main README. Then, in your terminal:

```bash
claude plugin marketplace add thedestructorrrr/reelkit-studio
claude plugin install reelkit@reelkit
```

You can also do it inside Claude Code with `/plugin marketplace add …` and `/plugin install reelkit@reelkit`.

The plugin looks for the ReelKit Studio install in this order: the `REELKIT_DIR` variable, the folder that contains the plugin, `~/ReelKit/app` (or `REELKIT_HOME/app`) and the current folder. If it cannot find it, the `reelkit_estado` tool explains how to install it.

To try it from the repo without installing anything: `claude --plugin-dir ./plugin`.

## Use

Open Claude Code in any folder and ask in your own words, in English or Spanish:

> Edit the video C:\Videos\take1.mp4 as a reel. Show me the 3 styles.
>
> At second 12 add a zoom, cut from 30 to 35 and turn the music down a bit.
>
> Make it more dynamic.

Processing, generating previews and exporting can take minutes. If a tool does not finish in about 50 s, it hands control back and the job keeps running in the background: the panel shows the progress and Claude checks it with `reelkit_estado`.

Claude uses the skill: it creates the project, processes it, shows you the styles, applies timed commands, looks at frames to check the result and exports at 1080x1920. Everything can be undone.

### Tools

`reelkit_estado`, `reelkit_listar_proyectos`, `reelkit_abrir_proyecto`, `reelkit_crear_proyecto`, `reelkit_procesar`, `reelkit_elegir_estilo`, `reelkit_aplicar_orden`, `reelkit_deshacer`, `reelkit_rehacer`, `reelkit_previsualizar`, `reelkit_render`, `reelkit_fotograma` (returns a PNG so Claude can *see* the video), `reelkit_listar_efectos`, `reelkit_listar_escenas`, `reelkit_listar_estilos` and `reelkit_doctor`.

## Panel chat (optional, experimental)

```bash
claude plugin install reelkit-canal@reelkit
claude --dangerously-load-development-channels plugin:reelkit-canal@reelkit
```

- Custom channels are not on the Anthropic allowlist during the *research preview*. That is why `--dangerously-load-development-channels` is needed. Claude Code asks you to confirm when it starts.
- It only works in an interactive session: with `-p` the flag is ignored.
- In Team or Enterprise organizations, the admin has to turn on channels (`channelsEnabled`).
- The channel does not open any port: it connects as a client to the local panel. It does not forward permission requests: you approve those in the terminal.
- If you don't want to use channels, the panel has a **"Copy command for Claude Code"** button. It copies your request so you can paste it into Claude Code.

Without the plugin, from the repo folder (tested on 2026-12-22 with Claude Code 2.1.316):

```bash
claude --mcp-config mcp/ejemplo.mcp.json --dangerously-load-development-channels server:reelkit-canal --allowedTools mcp__reelkit mcp__reelkit-canal
```

Claude Code asks whether you trust the folder and warns you about development channels: choose "I am using this for local development". `--allowedTools` stops it from asking permission for every ReelKit Studio tool. Step by step in `docs/PROBAR-CHAT-CLAUDE.md`.

- The channel negotiates MCP protocol 2025-11-25 or older on purpose: according to the Channels documentation, a channel that negotiates 2026-07-28 does not deliver messages in Claude Code 2.1.323 or later. `MCP_PROTOCOL_NEGOTIATION=legacy` is not needed.

## Development

- The source code is in `mcp/` (`servidor.mjs`, `canal.mjs`, `jsonrpc.mjs`) and in `skill/reelkit/SKILL.md`. The plugin carries copies of those files because Claude Code only copies the plugin folder. After changing them, run `node mcp/empaquetar-plugin.mjs`.
- Tests: `node mcp/probar.mjs`. They use the fake engine and a fake panel. With `--real`, they use the real engine.
- To validate: `claude plugin validate ./plugin` and `claude plugin validate ./plugin/canal`.
- Panel notices: after every change, the server does `POST /api/notificar`. The active project is shared in `REELKIT_HOME/activo.json`.
