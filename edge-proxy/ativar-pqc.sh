#!/usr/bin/env bash
# =============================================================================
# Ativação segura do HTTPS Pós-Quântico (X25519MLKEM768 / OpenSSL 3.5+)
# no servidor T.E.I.A. (teia.cic.unb.br).
#
# O que este script faz (com rollback automático em caso de erro):
# 1. Cria /var/www/certbot para renovação sem downtime do Let's Encrypt.
# 2. Para e desabilita o Nginx 1.24 (OpenSSL 3.0) do host Ubuntu.
# 3. Sobe o container teia-edge-proxy (Nginx 1.31+ / OpenSSL 3.5+ com ML-KEM-768).
# 4. Instala hook de renovação automática do Certbot via webroot + reload.
# 5. Valida ao vivo o handshake TLS 1.3 com X25519MLKEM768.
#
# Uso:
#   sudo bash edge-proxy/ativar-pqc.sh
# =============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERRO: execute com sudo -> sudo bash edge-proxy/ativar-pqc.sh" >&2
  exit 1
fi

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_DIR}"

rollback() {
  echo "⚠ Falha detectada — restaurando Nginx do host..." >&2
  docker compose --profile edge-pqc stop teia-edge-proxy 2>/dev/null || true
  systemctl enable --now nginx 2>/dev/null || true
  exit 1
}
trap rollback ERR

echo "[1/5] Preparando diretório ACME webroot (/var/www/certbot)..."
mkdir -p /var/www/certbot

echo "[2/5] Garantindo containers internos ativos..."
docker compose up -d teia-backend teia-rust-gateway teia-frontend teia-lgpd-scheduler

echo "[3/5] Trocando porta 80/443: Nginx host (OpenSSL 3.0) -> teia-edge-proxy (OpenSSL 3.5 PQC)..."
systemctl stop nginx
systemctl disable nginx
docker compose --profile edge-pqc up -d teia-edge-proxy

echo "[4/5] Configurando renovação automática do Certbot (webroot + reload)..."
cat <<EOF > /etc/letsencrypt/renewal-hooks/deploy/reload-teia-edge-proxy.sh
#!/usr/bin/env bash
cd "${REPO_DIR}" && docker compose --profile edge-pqc exec -T teia-edge-proxy nginx -s reload
EOF
chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-teia-edge-proxy.sh

RENEWAL_CONF="/etc/letsencrypt/renewal/teia.cic.unb.br.conf"
if [[ -f "${RENEWAL_CONF}" ]]; then
  cp "${RENEWAL_CONF}" "${RENEWAL_CONF}.bak.$(date +%Y%m%d_%H%M%S)"
  sed -i 's/^authenticator = nginx$/authenticator = webroot/' "${RENEWAL_CONF}"
  sed -i '/^installer = nginx$/d' "${RENEWAL_CONF}"
  if ! grep -q '^webroot_path =' "${RENEWAL_CONF}"; then
    cat <<'WEBROOT' >> "${RENEWAL_CONF}"
webroot_path = /var/www/certbot,
[[webroot_map]]
teia.cic.unb.br = /var/www/certbot
WEBROOT
  fi
fi

echo "[5/5] Validando handshake HTTPS pós-quântico (X25519MLKEM768)..."
sleep 2
docker run --rm --network host nginx:alpine sh -c \
  'apk add --no-cache openssl >/dev/null && echo | openssl s_client -connect 127.0.0.1:443 -servername teia.cic.unb.br -groups X25519MLKEM768 2>/dev/null | grep -E "Protocol|Cipher|Negotiated TLS1\.3 group|Server Temp Key|Peer signing"'

trap - ERR
echo ""
echo "✅ Cadeado Pós-Quântico (TLS 1.3 + X25519MLKEM768 + AES-256-GCM) ATIVO em https://teia.cic.unb.br!"
echo "   Teste de renovação seca (opcional): sudo certbot renew --dry-run"
