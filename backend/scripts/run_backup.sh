#!/usr/bin/env bash
# Script de Backup + Upload Google Drive + Relatório de Auditoria LGPD (T.E.I.A)
# Projetado para rodar automaticamente às 17:00 e 00:00 (Brasília).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(dirname "$SCRIPT_DIR")"
PYTHON_BIN="${PYTHON_BIN:-$BACKEND_DIR/venv/bin/python}"

if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN="python3"
fi

echo "[$(TZ='America/Sao_Paulo' date +"%Y-%m-%d %H:%M:%S %Z")] === Iniciando Backup + Auditoria T.E.I.A ==="
"$PYTHON_BIN" "$BACKEND_DIR/manage.py" backup_db --ator agendador_cron
"$PYTHON_BIN" "$BACKEND_DIR/manage.py" backup_db --rotate
"$PYTHON_BIN" "$BACKEND_DIR/manage.py" export_lgpd_audit_report --days 30 --ator agendador_cron
echo "[$(TZ='America/Sao_Paulo' date +"%Y-%m-%d %H:%M:%S %Z")] === Finalizado com sucesso ==="
