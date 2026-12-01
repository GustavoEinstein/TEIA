#!/usr/bin/env bash
# Instala automaticamente no crontab do servidor Linux as rotinas do T.E.I.A:
# - 17:00 (Brasília): Backup completo + Upload Drive + Relatório Auditoria LGPD
# - 00:00 (Brasília): Retenção LGPD (limbo 30d + logs 180d) + Backup completo + Upload Drive + Relatório Auditoria LGPD

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(dirname "$SCRIPT_DIR")"
LOG_DIR="$BACKEND_DIR/logs"
mkdir -p "$LOG_DIR"

CRON_MARK="# TEIA_AUTO_BACKUP_LGPD"
NEW_CRON=$(cat <<EOF
CRON_TZ=America/Sao_Paulo
0 17 * * * $SCRIPT_DIR/run_backup.sh >> $LOG_DIR/backup_cron.log 2>&1 $CRON_MARK
0 0 * * * $SCRIPT_DIR/run_lgpd_retention.sh >> $LOG_DIR/retention_cron.log 2>&1 && $SCRIPT_DIR/run_backup.sh >> $LOG_DIR/backup_cron.log 2>&1 $CRON_MARK
EOF
)

(crontab -l 2>/dev/null | grep -v "$CRON_MARK" | grep -v "^CRON_TZ=America/Sao_Paulo$" || true; echo "$NEW_CRON") | crontab -

echo "✅ Crontab configurado com sucesso (horário de Brasília: 17:00 e 00:00 diariamente)!"
crontab -l | grep -E "TEIA_AUTO_BACKUP_LGPD|CRON_TZ"
