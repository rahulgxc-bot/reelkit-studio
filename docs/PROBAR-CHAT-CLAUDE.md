# Probar el chat del panel con tu Claude Code (2 minutos)

El chat del panel puede hablar con **tu** sesión de Claude Code a través de un canal (*Channels*, en *research preview*). Probado el 22/12/2026 en Windows con Claude Code 2.1.316: pregunta en el panel → respuesta de Claude en el panel en 13 s; «pon un zoom en el segundo 3» → zoom añadido en el plan en 8 s.

Necesitas Claude Code con sesión de claude.ai (Pro, Max, Team o Enterprise; en Team y Enterprise el administrador tiene que activar `channelsEnabled`).

## Windows

Doble clic en `probar-chat.bat` (en la raíz del repo). Abre el panel en otra ventana y arranca Claude Code con el canal.

## Mac y Linux

En una terminal, dentro de la carpeta del repo:

```bash
npm run panel
```

En otra terminal, también dentro de la carpeta del repo:

```bash
claude --mcp-config mcp/ejemplo.mcp.json --dangerously-load-development-channels server:reelkit-canal --allowedTools mcp__reelkit mcp__reelkit-canal
```

## Qué contestar al arrancar Claude Code

1. **¿Confías en esta carpeta?** → «Yes, I trust this folder» (solo la primera vez).
2. **Aviso de canales de desarrollo** → «I am using this for local development».

## Probarlo

1. Abre http://127.0.0.1:4777, abre un proyecto y ve al editor.
2. En el chat, pulsa **Claude Code**. El punto verde dice que el canal está conectado.
3. Escribe: `¿qué estilos tiene ReelKit? contesta en una frase`. La respuesta aparece en el chat con la etiqueta «Claude Code».
4. Escribe: `pon un zoom en el segundo 3`. El plan cambia en directo y Claude te dice qué ha hecho.
5. Para terminar, escribe `/exit` en Claude Code y cierra el panel.

## Si algo no va

- **El punto no se pone verde**: el panel tiene que estar abierto antes o después de arrancar Claude Code (el canal reintenta solo cada pocos segundos). Escribe `/mcp` en Claude Code: `reelkit-canal` tiene que estar `connected`.
- **Claude no contesta**: mira si Claude Code te está pidiendo un permiso en la terminal. El canal no reenvía permisos al panel, a propósito.
- **Puerto distinto de 4777**: arranca los dos con la variable `REELKIT_PUERTO`.
- Para ver qué llega: `claude --debug-file canal.log …` y busca `reelkit-canal`.
- No uses `--dangerously-skip-permissions` con el canal (ver `docs/SEGURIDAD.md`).
