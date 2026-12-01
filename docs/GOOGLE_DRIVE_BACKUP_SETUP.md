# Guia de Configuração — Backups & Relatórios LGPD Automáticos no Google Drive (Gmail Pessoal)

Este guia configura a autorização única (**OAuth2**) da sua conta pessoal Gmail (5 TB) para que o servidor T.E.I.A envie automaticamente **todos os dias às 17:00 e 00:00 (horário de Brasília)**:
- **Backups completos (Banco de Dados + Mídia + Manifest SHA-256)** → Pasta `14KJuhNB8JyTFWoYbzX5him4TlwAvPOgB`
- **Relatórios de Auditoria LGPD (PDF + JSON)** → Pasta `1YsrGgA8im-SUP0YzQ8A9mP91uU0TKQiq`

---

## Passo 1 — Conferir privacidade das pastas no Google Drive (LGPD Art. 46)
1. Abra as duas pastas no Google Drive.
2. Clique em **Compartilhar** e confirme que o acesso geral está como **Restrito** (*Somente pessoas com acesso podem abrir*) — **nunca** *"Qualquer pessoa com o link"*.

---

## Passo 2 — Gerar credencial OAuth2 no Google Cloud Console (1 única vez)
1. Acesse [console.cloud.google.com](https://console.cloud.google.com/) logado na conta Gmail dona das pastas.
2. Crie um projeto (ex.: `TEIA-Backup-LGPD`).
3. No menu lateral: **APIs e Serviços → Biblioteca** → pesquise **Google Drive API** → clique em **Ativar**.
4. Vá em **APIs e Serviços → Tela de permissão OAuth**:
   - Tipo: **Externo** → preencha Nome (`TEIA Backup`) e seu e-mail.
   - Em **Usuários de teste**, adicione o seu e-mail Gmail (ou publique o app para o token nunca expirar em 7 dias!).
   - > **Importante:** Para o refresh token **nunca expirar**, clique em **"Publicar aplicativo"** na Tela de permissão OAuth (em modo "Teste", o Google expira tokens após 7 dias).
5. Vá em **APIs e Serviços → Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo de aplicativo: **App para computador (Desktop app)**.
   - Baixe o JSON gerado e salve no servidor em:
     ```bash
     mkdir -p ~/TEIA/secrets
     mv client_secret_*.json ~/TEIA/secrets/gdrive_client_secret.json
     chmod 600 ~/TEIA/secrets/gdrive_client_secret.json
     ```
     *(A pasta `secrets/` já está protegida no `.gitignore` e nunca vai para o Git.)*

---

## Passo 3 — Autorizar o servidor (gera `gdrive_token.json`)
No servidor (via SSH, use `--headless`; em PC com navegador, pode omitir `--headless`):
```bash
cd ~/TEIA/backend
source venv/bin/activate
python manage.py setup_gdrive_oauth --headless
```
Siga o link exibido, autorize com seu Gmail e cole o código/URL de retorno. O comando salvará `~/TEIA/secrets/gdrive_token.json` e testará automaticamente o acesso às duas pastas!

---

## Passo 4 — Ativar Criptografia AES dos Backups no `.env` (Recomendado LGPD)
Gere uma chave segura (salve também em um cofre de senhas fora do servidor para conseguir restaurar em emergência):
```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```
Adicione ao arquivo `.env` da raiz (ou `backend/.env`):
```env
GDRIVE_BACKUP_FOLDER_ID=14KJuhNB8JyTFWoYbzX5him4TlwAvPOgB
GDRIVE_AUDIT_FOLDER_ID=1YsrGgA8im-SUP0YzQ8A9mP91uU0TKQiq
BACKUP_ENCRYPTION_KEY="COLE_A_CHAVE_GERADA_AQUI"
BACKUP_AUTO_UPLOAD_DRIVE=True
BACKUP_DRIVE_MAX_FILES=60
```

---

## Passo 5 — Ativar a Automação Diária (17:00 e 00:00 Brasília)

### Opção A — Usando Docker Compose (já ativo automaticamente!)
Basta subir o stack normalmente:
```bash
docker compose up -d --build
```
O container `teia-lgpd-scheduler` inicia automaticamente e executa `python manage.py run_teia_scheduler` todos os dias às **17:00** e **00:00 (Brasília)**.
> **Atenção ao migrar o SQLite existente para o volume Docker:** o `docker-compose.yml` agora usa `SQLITE_PATH=/app/database/db.sqlite3` (dentro do volume persistente `dados_db`). Antes de subir pela primeira vez em produção, copie seu `backend/db.sqlite3` atual para dentro do volume `dados_db` caso já possua dados em produção!

### Opção B — Servidor Linux sem Docker (Crontab)
Rode uma única vez:
```bash
~/TEIA/backend/scripts/install_cron.sh
```
Isso instala automaticamente os jobs de `17:00` e `00:00` (`CRON_TZ=America/Sao_Paulo`).

---

## Comandos Úteis de Teste e Restauração
```bash
# Testar um ciclo completo imediatamente (retenção + backup + Drive + relatório LGPD)
python manage.py run_teia_scheduler --run-now

# Testar integridade de um backup (descriptografa e valida em banco temporário sem tocar na produção)
python manage.py backup_db --test-restore teia_backup_YYYYMMDD_HHMMSS.sqlite3.gz.enc

# Restaurar um backup (exige --confirm + digitação manual de segurança)
python manage.py backup_db --restore teia_backup_YYYYMMDD_HHMMSS.sqlite3.gz.enc --confirm
```
