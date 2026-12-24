@echo off
rem ReelKit Studio: arranca el panel en local y abre el navegador.
rem Doble clic para usarlo. Los datos van en %%REELKIT_HOME%% (por defecto %%USERPROFILE%%\ReelKit).
setlocal
cd /d "%~dp0"
title ReelKit Studio
chcp 65001 >nul
if not defined REELKIT_HOME set "REELKIT_HOME=%USERPROFILE%\ReelKit"
where node >nul 2>nul
if errorlevel 1 (
  echo No encuentro Node.js. Instala Node 20 o superior desde https://nodejs.org y vuelve a abrir ReelKit Studio.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Instalando dependencias por primera vez...
  call npm install --no-audit --no-fund
)
node instalar/arrancar.mjs --home "%REELKIT_HOME%" %*
if errorlevel 1 pause
endlocal
