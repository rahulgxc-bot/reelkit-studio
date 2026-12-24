// Borra la app (código y Python). Los proyectos de datos/ se quedan.
module.exports = {
  run: [
    { method: "fs.rm", params: { path: "app" } }
  ]
}
