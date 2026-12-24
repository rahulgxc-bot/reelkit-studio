// Lanzador de ReelKit Studio para Pinokio (https://pinokio.co). Formato "version 5.0", el de los lanzadores actuales.
// Pinokio instala lanzadores desde la RAÍZ de un repo: copia esta carpeta a un repo propio
// (por ejemplo reelkit.pinokio) (el repo de la app está en install.js).
module.exports = {
  version: "5.0",
  title: "ReelKit Studio",
  icon: "icon.png",
  description: "Editor de reels gratis y en local: quita silencios, subtítulos palabra a palabra, 3 estilos y edición por voz.",
  menu: async (kernel, info) => {
    const instalado = info.exists("app/node_modules") && info.exists("app/env")
    const corriendo = {
      install: info.running("install.js"),
      start: info.running("start.js"),
      update: info.running("update.js"),
      reset: info.running("reset.js")
    }

    if (corriendo.install) {
      return [{ default: true, icon: "fa-solid fa-plug", text: "Instalando", href: "install.js" }]
    }
    if (!instalado) {
      return [{ default: true, icon: "fa-solid fa-plug", text: "Instalar", href: "install.js" }]
    }
    if (corriendo.start) {
      const local = info.local("start.js")
      if (local && local.url) {
        return [
          { default: true, icon: "fa-solid fa-rocket", text: "Abrir ReelKit Studio", href: local.url },
          { icon: "fa-solid fa-terminal", text: "Terminal", href: "start.js" }
        ]
      }
      return [{ default: true, icon: "fa-solid fa-terminal", text: "Terminal", href: "start.js" }]
    }
    if (corriendo.update) {
      return [{ default: true, icon: "fa-solid fa-terminal", text: "Actualizando", href: "update.js" }]
    }
    if (corriendo.reset) {
      return [{ default: true, icon: "fa-solid fa-terminal", text: "Borrando", href: "reset.js" }]
    }
    return [
      { default: true, icon: "fa-solid fa-power-off", text: "Arrancar", href: "start.js" },
      { icon: "fa-solid fa-rotate", text: "Actualizar", href: "update.js" },
      { icon: "fa-solid fa-plug", text: "Reinstalar", href: "install.js" },
      { icon: "fa-regular fa-circle-xmark", text: "Borrar", href: "reset.js", confirm: "¿Seguro? Se borra la app (tus proyectos están en la carpeta datos/ y no se tocan)." }
    ]
  }
}
