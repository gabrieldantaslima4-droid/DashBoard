@echo off
rem Liga o CRM, se ainda nao estiver ligado, e abre a pagina no navegador.
cd /d "%~dp0.."
curl -sf -m 2 -o nul http://localhost:8090/saude && goto abrir
where node >nul 2>nul || (echo O Node.js nao foi encontrado neste computador. & pause & exit /b 1)
start "NexPage CRM (feche esta janela para desligar)" /min node servidor\local.mjs
for /l %%i in (1,1,20) do (
  curl -sf -m 2 -o nul http://localhost:8090/saude && goto abrir
  ping -n 2 127.0.0.1 >nul
)
echo O CRM nao ligou. Outro programa pode estar usando a porta 8090.
pause
exit /b 1
:abrir
if not "%1"=="teste" start "" http://localhost:8090