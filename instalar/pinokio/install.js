// Instala ReelKit Studio dentro de la carpeta del lanzador:
//   app/      el código (git clone)
//   app/env   un Python propio con faster-whisper (lo crea Pinokio con uv)
module.exports = {
  requires: {
    bundle: "ai"   // git, node, uv y ffmpeg de Pinokio
  },
  run: [
    {
      when: "{{!exists('app')}}",
      method: "shell.run",
      params: { message: ["git clone https://github.com/thedestructorrrr/reelkit-studio app"] }
    },
    {
      method: "shell.run",
      params: { path: "app", message: ["npm install --omit=dev --no-audit --no-fund"] }
    },
    {
      method: "shell.run",
      params: {
        venv: "env",
        venv_python: "3.11",
        path: "app",
        message: ["uv pip install faster-whisper"]
      }
    }
  ]
}
