<#
.SYNOPSIS
    Remove as tarefas de inicializacao automatica do T.E.I.A no Windows.
#>

#Requires -RunAsAdministrator
$ErrorActionPreference = "SilentlyContinue"

Write-Host "Removendo tarefas agendadas do T.E.I.A..." -ForegroundColor Yellow

foreach ($name in @("TEIA-Voice-Worker", "TEIA-Ollama-GPU")) {
    Stop-ScheduledTask -TaskName $name
    Unregister-ScheduledTask -TaskName $name -Confirm:$false
    Write-Host "  [OK] Removida: $name" -ForegroundColor Green
}

$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Remove-Item -Force (Join-Path $WorkerDir "_run_ollama_service.cmd")
Remove-Item -Force (Join-Path $WorkerDir "_run_voice_worker_service.cmd")

Write-Host "Concluido!" -ForegroundColor Cyan
pause
