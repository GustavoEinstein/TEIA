@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

echo ========================================================================
echo   T.E.I.A Voice Worker (faster-whisper large-v3-turbo - GPU NVIDIA)
echo ========================================================================
echo.

cd /d "%~dp0"

if not exist ".env" (
    echo [AVISO] Arquivo .env nao encontrado!
    echo Copiando .env.example para .env...
    copy ".env.example" ".env" >nul
    echo.
    echo [ACAO NECESSARIA] Abra o arquivo .env nesta pasta e preencha VOICE_API_KEY
    echo com o mesmo token configurado no servidor do T.E.I.A. Depois execute novamente.
    pause
    exit /b 1
)

where python >nul 2>nul
if errorlevel 1 (
    echo [ERRO] Python 3.10+ nao encontrado no PATH.
    echo Instale o Python 3.11/3.12 marcando "Add Python to PATH" e tente novamente.
    pause
    exit /b 1
)

if not exist "venv\Scripts\python.exe" (
    echo [1/3] Criando ambiente virtual Python...
    python -m venv venv
    if errorlevel 1 (
        echo [ERRO] Falha ao criar venv.
        pause
        exit /b 1
    )
    echo [2/3] Instalando dependencias com suporte CUDA 12...
    venv\Scripts\python.exe -m pip install --upgrade pip
    venv\Scripts\pip.exe install -r requirements.txt
    if errorlevel 1 (
        echo [ERRO] Falha ao instalar dependencias.
        pause
        exit /b 1
    )
) else (
    echo [OK] Ambiente virtual encontrado.
)

set "VOICE_HOST=0.0.0.0"
set "VOICE_PORT=8001"
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="VOICE_HOST" set "VOICE_HOST=%%B"
    if /i "%%A"=="VOICE_PORT" set "VOICE_PORT=%%B"
)

echo.
echo [3/3] Iniciando T.E.I.A Voice Worker em http://!VOICE_HOST!:!VOICE_PORT! ...
echo (Na primeira vez, o modelo large-v3-turbo sera baixado automaticamente ~1.6 GB)
echo Pressione CTRL+C para encerrar.
echo.

venv\Scripts\python.exe -m uvicorn app:app --host !VOICE_HOST! --port !VOICE_PORT! --log-level info
pause
