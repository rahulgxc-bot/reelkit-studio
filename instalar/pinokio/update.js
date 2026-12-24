module.exports = {
  run: [
    { method: "shell.run", params: { message: "git pull" } },
    { method: "shell.run", params: { path: "app", message: "git pull" } },
    { method: "shell.run", params: { path: "app", message: ["npm install --omit=dev --no-audit --no-fund"] } },
    { method: "shell.run", params: { venv: "env", path: "app", message: ["uv pip install --upgrade faster-whisper"] } }
  ]
}
