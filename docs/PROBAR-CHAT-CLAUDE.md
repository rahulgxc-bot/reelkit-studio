# Try the panel chat with your Claude Code (2 minutes)

The panel chat can talk to **your** Claude Code session through a channel (*Channels*, in *research preview*). Tested on 2026-12-22 on Windows with Claude Code 2.1.316: a question in the panel → Claude's answer in the panel in 13 s; "add a zoom at second 3" → zoom added to the plan in 8 s.

You need Claude Code signed in with claude.ai (Pro, Max, Team or Enterprise; on Team and Enterprise the admin has to turn on `channelsEnabled`).

## Windows

Double-click `probar-chat.bat` (in the repo root). It opens the panel in another window and starts Claude Code with the channel.

## Mac and Linux

In a terminal, inside the repo folder:

```bash
npm run panel
```

In another terminal, also inside the repo folder:

```bash
claude --mcp-config mcp/ejemplo.mcp.json --dangerously-load-development-channels server:reelkit-canal --allowedTools mcp__reelkit mcp__reelkit-canal
```

## What to answer when Claude Code starts

1. **Do you trust this folder?** → "Yes, I trust this folder" (first time only).
2. **Development channels warning** → "I am using this for local development".

## Try it

1. Open http://127.0.0.1:4777, open a project and go to the editor.
2. In the chat, click **Claude Code**. The green dot means the channel is connected.
3. Type: `what styles does ReelKit have? answer in one sentence`. The answer shows up in the chat with the "Claude Code" label.
4. Type: `add a zoom at second 3`. The plan changes live and Claude tells you what it did.
5. To finish, type `/exit` in Claude Code and close the panel.

## If something doesn't work

- **The dot doesn't turn green**: the panel has to be open, before or after starting Claude Code (the channel retries on its own every few seconds). Type `/mcp` in Claude Code: `reelkit-canal` must be `connected`.
- **Claude doesn't answer**: check whether Claude Code is asking you for a permission in the terminal. The channel does not forward permissions to the panel, on purpose.
- **Port other than 4777**: start both with the `REELKIT_PUERTO` variable.
- To see what arrives: `claude --debug-file canal.log …` and search for `reelkit-canal`.
- Do not use `--dangerously-skip-permissions` with the channel (see `docs/SEGURIDAD.md`).
