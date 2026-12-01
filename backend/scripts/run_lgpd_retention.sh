#!/usr/bin/env bash
# Rotina diária automatizada de Retenção LGPD do T.E.I.A.
# Executa:
#  1) Expurgo de contas com >30 dias no limbo + limpeza de notificações e logs administrativos
#  2) Limpeza de arquivos físicos de logs >180 dias (Art. 15 Marco Civil da Internet)
#
# Exemplo de agendamento via crontab (todos os dias às 02:30):
#   30 2 * * * /home/teia/TEIA/backend/scripts/run_lgpd_retention.sh >> /home/teia/TEIA/backend/logs/retention_cron.log 2>&1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(dirname "$SCRIPT_DIR")"
PYTHON_BIN="${PYTHON_BIN:-$BACKEND_DIR/venv/bin/python}"

if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN="python"
fi

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Iniciando rotina de retenção LGPD..."
"$PYTHON_BIN" "$BACKEND_DIR/manage.py" process_scheduled_deletions --execute --full-retention
"$PYTHON_BIN" "$BACKEND_DIR/manage.py" cleanup_old_logs --execute
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Rotina de retenção LGPD concluída."
