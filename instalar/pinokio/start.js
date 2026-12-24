// Arranca el panel. Los proyectos se guardan en datos/ (fuera de app/, para que "Borrar" no los toque).
const path = require("path")
const os = require("os")
const python = os.platform() === "win32"
  ? path.join(__dirname, "app", "env", "Scripts", "python.exe")
  : path.join(__dirname, "app", "env", "bin", "python")

module.exports = {
  daemon: true,
  run: [
    {
      method: "shell.run",
      params: {
        path: "app",
        env: {
          REELKIT_HOME: path.join(__dirname, "datos"),
          REELKIT_PYTHON: python
        },
        message: ["node instalar/arrancar.mjs --no-abrir --puerto {{port}}"],
        on: [{
          event: "/Panel listo: (http:\\/\\/[0-9.:]+)/",
          done: true
        }]
      }
    },
    {
      method: "local.set",
      params: { url: "{{input.event[1]}}" }
    }
  ]
}
