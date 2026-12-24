@echo off
rem Prueba del chat del panel con tu Claude Code (canal experimental). Ver docs\PROBAR-CHAT-CLAUDE.md
setlocal
cd /d "%~dp0"
chcp 65001 >nul
where claude >nul 2>nul
if errorlevel 1 (
  echo No encuentro Claude Code. Instalalo desde https://code.claude.com y vuelve a probar.
  pause
  exit /b 1
)
start "ReelKit Studio" cmd /c ReelKit.bat
echo.
echo Arrancando Claude Code con el canal del panel.
echo  1. Si pregunta si confias en la carpeta: Yes, I trust this folder
echo  2. En el aviso de canales: I am using this for local development
echo Luego, en el panel: editor, boton Claude Code, y escribe tu peticion.
echo.
claude --mcp-config mcp/ejemplo.mcp.json --dangerously-load-development-channels server:reelkit-canal --allowedTools mcp__reelkit mcp__reelkit-canal
endlocal
