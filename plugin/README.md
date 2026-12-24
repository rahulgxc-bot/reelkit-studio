# ReelKit Studio para Claude Code

Edita tus reels hablando con **tu propio Claude Code**, con tu sesión y tu suscripción. ReelKit Studio no usa la API de Anthropic, no lee tus credenciales de Claude y no hace de intermediario. Lo que cambia Claude aparece en directo en el panel (http://127.0.0.1:4777).

Hay dos plugins en el marketplace `reelkit`:

| Plugin | Qué hace |
|---|---|
| `reelkit` | Servidor MCP con las herramientas `reelkit_*` y la skill `reelkit:reelkit`. Es lo único que necesitas. |
| `reelkit-canal` | **Opcional y experimental.** Lo que escribes en el chat del panel llega a tu sesión de Claude Code y Claude te contesta en el panel. Usa *Channels*, que está en *research preview*. |

## Instalar

Primero instala ReelKit Studio (motor y panel) con el instalador del README principal. Después, en tu terminal:

```bash
claude plugin marketplace add <usuario>/<repo-de-reelkit>
claude plugin install reelkit@reelkit
```

También puedes hacerlo dentro de Claude Code con `/plugin marketplace add …` y `/plugin install reelkit@reelkit`.

El plugin busca la instalación de ReelKit Studio en este orden: la variable `REELKIT_DIR`, la carpeta que contiene el plugin, `~/ReelKit/app` (o `REELKIT_HOME/app`) y la carpeta actual. Si no la encuentra, la herramienta `reelkit_estado` te explica cómo instalarla.

Para probarlo desde el repo sin instalar nada: `claude --plugin-dir ./plugin`.

## Usar

Abre Claude Code en cualquier carpeta y pídeselo con tus palabras:

> Edita el vídeo C:\Videos\toma1.mp4 como reel. Enséñame los 3 estilos.
>
> En el segundo 12 pon un zoom, corta del 30 al 35 y baja un poco la música.
>
> Hazlo más dinámico.

Procesar, generar vistas previas y exportar pueden tardar minutos. Si una herramienta no acaba en unos 50 s, devuelve el control y el trabajo sigue en segundo plano: el panel enseña el progreso y Claude lo consulta con `reelkit_estado`.

Claude usa la skill: crea el proyecto, lo procesa, te enseña los estilos, aplica órdenes con tiempos, mira fotogramas para comprobar el resultado y exporta a 1080x1920. Todo se puede deshacer.

### Herramientas

`reelkit_estado`, `reelkit_listar_proyectos`, `reelkit_abrir_proyecto`, `reelkit_crear_proyecto`, `reelkit_procesar`, `reelkit_elegir_estilo`, `reelkit_aplicar_orden`, `reelkit_deshacer`, `reelkit_rehacer`, `reelkit_previsualizar`, `reelkit_render`, `reelkit_fotograma` (devuelve PNG para que Claude *vea* el vídeo), `reelkit_listar_efectos`, `reelkit_listar_escenas`, `reelkit_listar_estilos` y `reelkit_doctor`.

## Chat del panel (opcional, experimental)

```bash
claude plugin install reelkit-canal@reelkit
claude --dangerously-load-development-channels plugin:reelkit-canal@reelkit
```

- Los canales propios no están en la lista aprobada por Anthropic durante la *research preview*. Por eso hace falta `--dangerously-load-development-channels`. Claude Code te pide confirmación al arrancar.
- Solo funciona en una sesión interactiva: con `-p` el flag se ignora.
- En organizaciones Team o Enterprise, el administrador tiene que activar los canales (`channelsEnabled`).
- El canal no abre ningún puerto: se conecta como cliente al panel local. No reenvía las peticiones de permisos: esas se aprueban en la terminal.
- Si no quieres usar canales, el panel tiene el botón **«Copiar orden para Claude Code»**. Copia tu petición para que la pegues en Claude Code.

Sin plugin, desde la carpeta del repo (probado el 22/12/2026 con Claude Code 2.1.316):

```bash
claude --mcp-config mcp/ejemplo.mcp.json --dangerously-load-development-channels server:reelkit-canal --allowedTools mcp__reelkit mcp__reelkit-canal
```

Claude Code te pregunta si confías en la carpeta y te avisa de los canales de desarrollo: elige «I am using this for local development». `--allowedTools` evita que te pida permiso para cada herramienta de ReelKit Studio. Paso a paso en `docs/PROBAR-CHAT-CLAUDE.md`.

- El canal negocia el protocolo MCP 2025-11-25 o anterior a propósito: según la documentación de Channels, un canal que negocie 2026-07-28 no entrega mensajes en Claude Code 2.1.323 o posterior. No hace falta `MCP_PROTOCOL_NEGOTIATION=legacy`.

## Desarrollo

- El código fuente está en `mcp/` (`servidor.mjs`, `canal.mjs`, `jsonrpc.mjs`) y en `skill/reelkit/SKILL.md`. El plugin lleva copias de esos archivos porque Claude Code solo copia la carpeta del plugin. Después de cambiarlos, ejecuta `node mcp/empaquetar-plugin.mjs`.
- Pruebas: `node mcp/probar.mjs`. Usan el motor de mentira y un panel falso. Con `--real`, usan el motor de verdad.
- Para validar: `claude plugin validate ./plugin` y `claude plugin validate ./plugin/canal`.
- Avisos al panel: después de cada cambio, el servidor hace `POST /api/notificar`. El proyecto activo se comparte en `REELKIT_HOME/activo.json`.
