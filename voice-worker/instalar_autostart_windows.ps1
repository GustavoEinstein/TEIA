<#
.SYNOPSIS
    Instala inicializacao automatica (SEM LOGIN) do Tailscale, Ollama (qwen2.5:7b)
    e T.E.I.A Voice Worker (faster-whisper large-v3-turbo) no Windows.

.DESCRIPTION
    Execute clicando com o botao direito -> "Executar com PowerShell" como Administrador.
    Apos queda de luz/reinicio, os servicos sobem automaticamente na tela de login do Windows.
#>

#Requires -RunAsAdministrator
$ErrorActionPreference = "Stop"

Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "  T.E.I.A GPU Worker - Instalador de Auto-Start sem Login (Windows)" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host ""

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogsDir = Join-Path $WorkerDir "logs"
$VenvPython = Join-Path $WorkerDir "venv\Scripts\python.exe"
$EnvFile = Join-Path $WorkerDir ".env"

if (-not (Test-Path $VenvPython)) {
    Write-Error "Ambiente virtual nao encontrado em $VenvPython. Execute iniciar_worker.bat pelo menos 1 vez antes."
    exit 1
}

if (-not (Test-Path $EnvFile)) {
    Write-Error "Arquivo .env nao encontrado em $EnvFile. Configure VOICE_API_KEY antes."
    exit 1
}

New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

# Detecta o usuario dono do cache do Ollama e HuggingFace (mesmo rodando elevado)
$TargetUser = $env:USERNAME
$UserProfilePath = $env:USERPROFILE
$OllamaModelsDir = Join-Path $UserProfilePath ".ollama\models"
$HfCacheDir = Join-Path $UserProfilePath ".cache\huggingface"

# Le VOICE_HOST e VOICE_PORT do .env
$VoiceHost = "0.0.0.0"
$VoicePort = "8001"
Get-Content $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $parts = $line.Split("=", 2)
        $k = $parts[0].Trim()
        $v = $parts[1].Trim().Trim('"').Trim("'")
        if ($k -eq "VOICE_HOST" -and $v) { $VoiceHost = $v }
        if ($k -eq "VOICE_PORT" -and $v) { $VoicePort = $v }
    }
}

Write-Host "[1/4] Configurando Tailscale em modo Unattended (conecta antes do login)..." -ForegroundColor Yellow
$tailscaleCmd = Get-Command tailscale -ErrorAction SilentlyContinue
if ($tailscaleCmd) {
    try {
        & tailscale set --unattended
        Write-Host "  [OK] Tailscale Unattended ativado." -ForegroundColor Green
    } catch {
        Write-Warning "Nao foi possivel aplicar 'tailscale set --unattended' automaticamente: $_"
    }
} else {
    Write-Warning "Tailscale CLI nao encontrado no PATH. Verifique se o Tailscale esta instalado."
}

# Gera wrapper .cmd para o Ollama rodar como SYSTEM usando os modelos do usuario atual
Write-Host "[2/4] Criando tarefa de inicializacao TEIA-Ollama-GPU..." -ForegroundColor Yellow
$OllamaExe = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (-not $OllamaExe) {
    $Candidate1 = Join-Path $UserProfilePath "AppData\Local\Programs\Ollama\ollama.exe"
    $Candidate2 = "C:\Program Files\Ollama\ollama.exe"
    if (Test-Path $Candidate1) { $OllamaExe = $Candidate1 }
    elseif (Test-Path $Candidate2) { $OllamaExe = $Candidate2 }
}

if ($OllamaExe) {
    $OllamaWrapper = Join-Path $WorkerDir "_run_ollama_service.cmd"
    @"
@echo off
set OLLAMA_MODELS=$OllamaModelsDir
set OLLAMA_HOST=127.0.0.1:11434
set OLLAMA_KEEP_ALIVE=-1
set OLLAMA_NUM_PARALLEL=2
"$OllamaExe" serve >> "$LogsDir\ollama.log" 2>&1
"@ | Set-Content -Path $OllamaWrapper -Encoding ASCII

    $ollamaAction = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$OllamaWrapper`"" -WorkingDirectory $WorkerDir
    $ollamaTrigger = New-ScheduledTaskTrigger -AtStartup
    $ollamaPrincipal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
    $ollamaSettings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -StartWhenAvailable `
        -RestartCount 999 `
        -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit (New-TimeSpan -Days 0)

    Register-ScheduledTask `
        -TaskName "TEIA-Ollama-GPU" `
        -Description "Inicia Ollama GPU (qwen2.5:7b) para o T.E.I.A antes do login do Windows." `
        -Action $ollamaAction `
        -Trigger $ollamaTrigger `
        -Principal $ollamaPrincipal `
        -Settings $ollamaSettings `
        -Force | Out-Null

    Write-Host "  [OK] Tarefa TEIA-Ollama-GPU registrada (modelos em: $OllamaModelsDir)." -ForegroundColor Green
} else {
    Write-Warning "Ollama nao encontrado automaticamente. Se instalar depois, rode este script novamente."
}

# Gera wrapper .cmd para o Voice Worker aguardar 15s (Tailscale + GPU + Ollama) e iniciar
Write-Host "[3/4] Criando tarefa de inicializacao TEIA-Voice-Worker..." -ForegroundColor Yellow
$WorkerWrapper = Join-Path $WorkerDir "_run_voice_worker_service.cmd"
@"
@echo off
cd /d "$WorkerDir"
set HF_HOME=$HfCacheDir
set HUGGINGFACE_HUB_CACHE=$HfCacheDir\hub
timeout /t 15 /nobreak >nul
"$VenvPython" -m uvicorn app:app --host $VoiceHost --port $VoicePort --log-level info >> "$LogsDir\voice_worker.log" 2>&1
"@ | Set-Content -Path $WorkerWrapper -Encoding ASCII

$workerAction = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$WorkerWrapper`"" -WorkingDirectory $WorkerDir
$workerTrigger = New-ScheduledTaskTrigger -AtStartup
$workerPrincipal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$workerSettings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 999 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Days 0)

Register-ScheduledTask `
    -TaskName "TEIA-Voice-Worker" `
    -Description "Inicia T.E.I.A Voice Worker (faster-whisper + proxy Ollama) antes do login do Windows." `
    -Action $workerAction `
    -Trigger $workerTrigger `
    -Principal $workerPrincipal `
    -Settings $workerSettings `
    -Force | Out-Null

Write-Host "  [OK] Tarefa TEIA-Voice-Worker registrada (escutando em http://${VoiceHost}:${VoicePort})." -ForegroundColor Green

Write-Host "[4/4] Resumo final:" -ForegroundColor Yellow
Write-Host "  • Logs salvos em: $LogsDir" -ForegroundColor White
Write-Host "  • Cache Whisper:  $HfCacheDir" -ForegroundColor White
Write-Host "  • Cache Ollama:   $OllamaModelsDir" -ForegroundColor White
Write-Host ""
Write-Host "IMPORTANTE (1 unica vez na BIOS do PC):" -ForegroundColor Magenta
Write-Host "  Ative 'Restore on AC Power Loss -> Power On' na BIOS/UEFI para o PC ligar sozinho quando a energia voltar." -ForegroundColor White
Write-Host ""
Write-Host "Para testar agora mesmo sem reiniciar, feche o iniciar_worker.bat aberto e rode:" -ForegroundColor Cyan
Write-Host "  Start-ScheduledTask -TaskName 'TEIA-Ollama-GPU'" -ForegroundColor Gray
Write-Host "  Start-ScheduledTask -TaskName 'TEIA-Voice-Worker'" -ForegroundColor Gray
Write-Host ""
pause
