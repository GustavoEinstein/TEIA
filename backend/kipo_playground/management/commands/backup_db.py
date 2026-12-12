"""
Management command para backup, criptografia (LGPD Art. 46), envio automático ao Google Drive
e restore do banco de dados + mídia do T.E.I.A.

Suporta PostgreSQL (pg_dump/pg_restore) e SQLite (Online Backup API atômica via sqlite3.backup()).
Inclui rotação deduplicada (política 7/4/12/5), criptografia Fernet (AES) e upload automático ao Drive.

Uso:
    python manage.py backup_db                       # Backup completo (BD + mídia) + upload automático Drive
    python manage.py backup_db --db-only             # Apenas banco de dados + upload Drive
    python manage.py backup_db --no-upload           # Apenas backup local (sem enviar ao Drive)
    python manage.py backup_db --rotate              # Aplica rotação local (7/4/12/5) e no Drive
    python manage.py backup_db --list                # Lista backups existentes
    python manage.py backup_db --test-restore <arq>  # Testa restore em banco temporário
    python manage.py backup_db --restore <arq> --confirm  # Restaura backup (destrutivo)
"""

import gzip
import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from kipo_playground.services.google_drive import (
    GoogleDriveNotConfiguredError,
    ensure_drive_hierarchy,
    format_month_folder_name,
    prune_drive_daily_folders,
    upload_file_to_drive,
)
from kipo_playground.services.lgpd import registrar_auditoria_lgpd

BRASILIA_TZ = ZoneInfo('America/Sao_Paulo')

try:
    import psycopg2
    PG_AVAILABLE = True
except ImportError:
    PG_AVAILABLE = False


BACKUP_AES256GCM_MAGIC = b'TEIA256\x01'
BACKUP_AES256GCM_SALT_LEN = 16
BACKUP_AES256GCM_NONCE_LEN = 12
BACKUP_AES256GCM_INFO = b'teia-backup-aes256gcm-v1'


def _derive_aes256_key(key: str, salt: bytes) -> bytes:
    """Deriva chave de 256 bits via HKDF-SHA256 (128 bits efetivos pós-quânticos sob Grover)."""
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    key_bytes = key.encode('utf-8') if isinstance(key, str) else key
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=BACKUP_AES256GCM_INFO,
    )
    return hkdf.derive(key_bytes)


def encrypt_file_aes256(filepath: Path, key: str) -> Path:
    """
    Criptografa arquivo usando AES-256-GCM + HKDF-SHA256 (padrão simétrico pós-quântico NIST)
    e remove o arquivo em texto claro.
    Formato: MAGIC (8B) || SALT (16B) || NONCE (12B) || CIPHERTEXT+TAG.
    """
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    salt = os.urandom(BACKUP_AES256GCM_SALT_LEN)
    nonce = os.urandom(BACKUP_AES256GCM_NONCE_LEN)
    aes_key = _derive_aes256_key(key, salt)
    aad = BACKUP_AES256GCM_MAGIC + salt

    raw_bytes = filepath.read_bytes()
    ciphertext = AESGCM(aes_key).encrypt(nonce, raw_bytes, aad)

    encrypted_path = Path(f"{filepath}.enc")
    encrypted_path.write_bytes(BACKUP_AES256GCM_MAGIC + salt + nonce + ciphertext)
    filepath.unlink(missing_ok=True)
    return encrypted_path


def decrypt_file_auto(filepath: Path, key: str, target_path: Path) -> Path:
    """
    Descriptografa arquivo .enc automaticamente:
    - Formato novo (prefixo TEIA256\\x01): AES-256-GCM + HKDF-SHA256.
    - Formato legado (sem prefixo): Fernet (AES-128-CBC + HMAC-SHA256), garantindo
      100% de retrocompatibilidade com backups antigos já armazenados no Google Drive.
    """
    if not key:
        raise CommandError('Arquivo criptografado (.enc), mas BACKUP_ENCRYPTION_KEY não está definida no .env.')

    raw = filepath.read_bytes()
    if raw.startswith(BACKUP_AES256GCM_MAGIC):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM

        header_len = len(BACKUP_AES256GCM_MAGIC)
        salt_end = header_len + BACKUP_AES256GCM_SALT_LEN
        nonce_end = salt_end + BACKUP_AES256GCM_NONCE_LEN
        if len(raw) <= nonce_end + 16:
            raise CommandError('Arquivo de backup AES-256-GCM corrompido ou truncado.')

        salt = raw[header_len:salt_end]
        nonce = raw[salt_end:nonce_end]
        ciphertext = raw[nonce_end:]
        aes_key = _derive_aes256_key(key, salt)
        aad = BACKUP_AES256GCM_MAGIC + salt
        decrypted_bytes = AESGCM(aes_key).decrypt(nonce, ciphertext, aad)
    else:
        from cryptography.fernet import Fernet

        fernet = Fernet(key.encode('utf-8') if isinstance(key, str) else key)
        decrypted_bytes = fernet.decrypt(raw)

    target_path.write_bytes(decrypted_bytes)
    return target_path


# Aliases preservados para retrocompatibilidade com scripts/testes existentes
encrypt_file_fernet = encrypt_file_aes256
decrypt_file_fernet = decrypt_file_auto


class Command(BaseCommand):
    help = 'Backup seguro (SQLite Online / PostgreSQL) + criptografia + upload automático ao Google Drive.'

    def add_arguments(self, parser):
        parser.add_argument('--db-only', action='store_true', help='Faz backup apenas do banco de dados (sem mídia)')
        parser.add_argument('--media-only', action='store_true', help='Faz backup apenas dos arquivos de mídia')
        parser.add_argument('--list', action='store_true', help='Lista backups locais existentes')
        parser.add_argument('--restore', type=str, metavar='ARQUIVO', help='Restaura backup (EXIGE --confirm)')
        parser.add_argument('--test-restore', type=str, metavar='ARQUIVO', help='Testa restore em banco temporário')
        parser.add_argument('--decrypt', type=str, metavar='ARQUIVO_ENC', help='Descriptografa um arquivo .enc usando BACKUP_ENCRYPTION_KEY')
        parser.add_argument('--output', type=str, default=None, help='Caminho de saída para --decrypt')
        parser.add_argument('--decompress', action='store_true', help='Usado com --decrypt: também descompacta .sqlite3.gz para .sqlite3')
        parser.add_argument('--verify', action='store_true', help='Após criar o backup, valida integridade com teste de restauração')
        parser.add_argument('--rotate', action='store_true', help='Aplica rotação 7/4/12/5 local e limpeza no Drive')
        parser.add_argument('--confirm', action='store_true', help='Confirma restauração destrutiva')
        parser.add_argument('--output-dir', type=str, default=None, help='Diretório de saída (padrão: ./backups/)')
        parser.add_argument('--compress', action='store_true', default=True, help='Comprime com gzip (padrão: True)')
        parser.add_argument('--no-compress', action='store_false', dest='compress', help='Não comprime output')
        parser.add_argument('--no-upload', action='store_true', help='Não envia automaticamente para o Google Drive')
        parser.add_argument('--no-encrypt', action='store_true', help='Ignora BACKUP_ENCRYPTION_KEY neste backup')
        parser.add_argument('--ator', type=str, default='sistema_automatico', help='Identificação do ator para auditoria LGPD')

    def _init_runtime(self, output_dir_override=None):
        self.db_config = settings.DATABASES['default']
        self.engine = self.db_config['ENGINE']
        self.is_postgres = 'postgresql' in self.engine
        self.is_sqlite = 'sqlite3' in self.engine

        self.backup_root = Path(
            output_dir_override
            or getattr(settings, 'BACKUP_ROOT', None)
            or os.environ.get('BACKUP_ROOT')
            or (Path(settings.BASE_DIR).parent / 'backups')
        )
        self.backup_root.mkdir(parents=True, exist_ok=True)
        self.meta_file = self.backup_root / 'backup_metadata.json'
        self.metadata = self._load_metadata()
        self.encryption_key = (getattr(settings, 'BACKUP_ENCRYPTION_KEY', '') or '').strip()

    def _load_metadata(self):
        if self.meta_file.exists():
            try:
                return json.loads(self.meta_file.read_text(encoding='utf-8'))
            except Exception:
                return {'backups': []}
        return {'backups': []}

    def _save_metadata(self):
        self.meta_file.write_text(json.dumps(self.metadata, indent=2, default=str), encoding='utf-8')

    def _timestamp(self):
        return datetime.now().strftime('%Y%m%d_%H%M%S')

    def _date_label(self, dt=None):
        dt = dt or datetime.now()
        return {
            'daily': dt.strftime('%Y%m%d'),
            'weekly': f"W{dt.isocalendar().week:02d}_{dt.year}",
            'monthly': dt.strftime('%Y%m'),
            'yearly': str(dt.year),
        }

    def _calc_hash(self, filepath):
        sha256 = hashlib.sha256()
        with open(filepath, 'rb') as f:
            for chunk in iter(lambda: f.read(65536), b''):
                sha256.update(chunk)
        return sha256.hexdigest()

    def _run_cmd(self, cmd_list, env=None, capture=True):
        """Executa comando sem shell=True (prevenção de command injection) e propaga env."""
        self.stdout.write(f"  $ {' '.join(str(c) for c in cmd_list)}")
        result = subprocess.run(
            cmd_list,
            shell=False,
            env=env,
            capture_output=capture,
            text=True,
        )
        if result.returncode != 0:
            raise CommandError(f'Comando falhou (exit {result.returncode}):\n{result.stderr}')
        return result

    # ============================================================
    # BACKUP
    # ============================================================
    def _backup_postgres(self, output_path: str, compress: bool = True) -> str:
        db = self.db_config
        env = os.environ.copy()
        if db.get('PASSWORD'):
            env['PGPASSWORD'] = str(db['PASSWORD'])

        host = str(db.get('HOST') or 'localhost')
        port = str(db.get('PORT') or '5432')
        user = str(db.get('USER') or 'postgres')
        name = str(db.get('NAME') or 'teia')

        raw_dump = f'{output_path}.dump'
        cmd = [
            'pg_dump',
            '-h', host,
            '-p', port,
            '-U', user,
            '-d', name,
            '--no-owner',
            '--no-privileges',
            '--clean',
            '--if-exists',
            '--format=custom',
            '-f', raw_dump,
        ]
        self._run_cmd(cmd, env=env, capture=True)

        if compress:
            output_file = f'{raw_dump}.gz'
            with open(raw_dump, 'rb') as f_in, gzip.open(output_file, 'wb') as f_out:
                shutil.copyfileobj(f_in, f_out)
            Path(raw_dump).unlink(missing_ok=True)
            return output_file

        return raw_dump

    def _backup_sqlite(self, output_path: str, compress: bool = True) -> str:
        """
        Backup seguro e consistente de SQLite usando sqlite3.Connection.backup() (Online Backup API).
        Evita corrupção mesmo com múltiplos workers do Gunicorn gravando simultaneamente.
        """
        db_path = Path(self.db_config['NAME'])
        if not db_path.exists():
            raise CommandError(f'SQLite não encontrado: {db_path}')

        raw_snapshot = Path(f'{output_path}.sqlite3')

        src_conn = sqlite3.connect(str(db_path), timeout=30.0)
        dst_conn = sqlite3.connect(str(raw_snapshot))
        try:
            with dst_conn:
                src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

        if compress:
            gz_path = Path(f'{raw_snapshot}.gz')
            with open(raw_snapshot, 'rb') as f_in, gzip.open(gz_path, 'wb') as f_out:
                shutil.copyfileobj(f_in, f_out)
            raw_snapshot.unlink(missing_ok=True)
            return str(gz_path)

        return str(raw_snapshot)

    def _backup_media(self, output_path: str, compress: bool = True):
        media_root = Path(settings.MEDIA_ROOT)
        if not media_root.exists():
            self.stdout.write(self.style.WARNING(f'  ⚠ MEDIA_ROOT não existe: {media_root}'))
            return None

        output_file = f'{output_path}_media.tar'
        mode = 'w:gz' if compress else 'w'
        if compress:
            output_file += '.gz'
        with tarfile.open(output_file, mode) as tar:
            tar.add(media_root, arcname='media')
        return output_file

    def _create_backup_manifest(self, base_name: Path, backup_files: list, backup_type: str, timestamp: str, encrypted: bool) -> str:
        manifest = {
            'timestamp': timestamp,
            'datetime': datetime.now().isoformat(),
            'type': backup_type,
            'engine': self.engine,
            'database': str(self.db_config.get('NAME')),
            'encrypted': encrypted,
            'encryption_algorithm': 'AES-256-GCM (HKDF-SHA256)' if encrypted else None,
            'files': [],
            'total_size': 0,
        }

        for f in backup_files:
            fp = Path(f)
            if fp.exists():
                stat = fp.stat()
                manifest['files'].append({
                    'path': str(fp),
                    'name': fp.name,
                    'size': stat.st_size,
                    'sha256': self._calc_hash(fp),
                    'modified': datetime.fromtimestamp(stat.st_mtime).isoformat(),
                })
                manifest['total_size'] += stat.st_size

        manifest_file = Path(f'{base_name}.json')
        manifest_file.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
        return str(manifest_file)

    def handle_backup(self, options) -> dict:
        db_only = options.get('db_only', False)
        media_only = options.get('media_only', False)
        compress = options.get('compress', True)
        no_upload = options.get('no_upload', False)
        no_encrypt = options.get('no_encrypt', False)
        ator = options.get('ator', 'sistema_automatico')

        output_dir = self.backup_root
        now_br = datetime.now(BRASILIA_TZ)
        timestamp = now_br.strftime('%Y%m%d_%H%M%S')
        date_br = now_br.strftime('%d-%m-%Y')
        time_br = now_br.strftime('%Hh%M')
        month_folder = format_month_folder_name(now_br)
        day_folder = f'Backup {date_br}'
        is_auto = ator in ('sistema_automatico', 'agendador_automatico')
        slot_folder = f"{time_br} - Backup {'Automatico' if is_auto else 'Manual'}"
        drive_path_parts = [month_folder, day_folder, slot_folder]

        db_base_name = output_dir / f'TEIA_Banco_de_Dados_{date_br}_{time_br}'
        media_base_name = output_dir / f'TEIA_Midia_e_Anexos_{date_br}_{time_br}'
        manifest_base_name = output_dir / f'TEIA_Manifesto_Integridade_{date_br}_{time_br}'
        backup_files = []
        should_encrypt = bool(self.encryption_key and not no_encrypt)

        self.stdout.write(self.style.NOTICE('\n=== BACKUP T.E.I.A. ==='))
        self.stdout.write(f'Data/Hora (BRT): {date_br} {time_br}')
        self.stdout.write(f'Destino local: {output_dir}')
        self.stdout.write(f'Pasta Drive: {" / ".join(drive_path_parts)}')
        self.stdout.write(f'Tipo: {"DB apenas" if db_only else "Mídia apenas" if media_only else "Completo (DB + Mídia)"}')
        self.stdout.write(f'Criptografia (AES-256-GCM / PQC): {"Ativa" if should_encrypt else "Desativada"}')

        # 1. Banco de Dados
        if not media_only:
            self.stdout.write('\n📦 Realizando backup do banco de dados...')
            if self.is_postgres:
                db_file = self._backup_postgres(str(db_base_name), compress)
            elif self.is_sqlite:
                db_file = self._backup_sqlite(str(db_base_name), compress)
            else:
                raise CommandError(f'Engine não suportado: {self.engine}')

            if should_encrypt:
                db_file = str(encrypt_file_fernet(Path(db_file), self.encryption_key))
            backup_files.append(db_file)
            self.stdout.write(self.style.SUCCESS(f'  ✓ Banco salvo: {Path(db_file).name}'))

        # 2. Mídia
        if not db_only:
            self.stdout.write('\n📁 Realizando backup dos arquivos de mídia...')
            media_file = self._backup_media(str(media_base_name), compress)
            if media_file:
                if should_encrypt:
                    media_file = str(encrypt_file_fernet(Path(media_file), self.encryption_key))
                backup_files.append(media_file)
                self.stdout.write(self.style.SUCCESS(f'  ✓ Mídia salva: {Path(media_file).name}'))

        # 3. Manifest SHA-256
        backup_type = 'db-only' if db_only else 'media-only' if media_only else 'full'
        manifest_file = self._create_backup_manifest(manifest_base_name, backup_files, backup_type, timestamp, should_encrypt)
        backup_files.append(manifest_file)
        self.stdout.write(self.style.SUCCESS(f'  ✓ Manifesto: {Path(manifest_file).name}'))

        # 4. Upload automático ao Google Drive organizado por Mês / Dia / Horário
        auto_upload = getattr(settings, 'BACKUP_AUTO_UPLOAD_DRIVE', True) and not no_upload
        drive_uploads = []
        drive_error = None
        drive_folder_id = getattr(settings, 'GDRIVE_BACKUP_FOLDER_ID', '')

        if auto_upload and drive_folder_id:
            self.stdout.write(
                f'\n☁️  Enviando backup automaticamente para o Google Drive ({" / ".join(drive_path_parts)})...'
            )
            try:
                target_folder_id = ensure_drive_hierarchy(drive_folder_id, drive_path_parts)
                for filepath in backup_files:
                    uploaded = upload_file_to_drive(
                        filepath,
                        folder_id=target_folder_id,
                        description=f"Backup T.E.I.A ({backup_type}) — {date_br} às {time_br} BRT",
                    )
                    drive_uploads.append({
                        'id': uploaded.get('id'),
                        'name': uploaded.get('name'),
                        'link': uploaded.get('webViewLink'),
                        'folder': ' / '.join(drive_path_parts),
                    })
                    self.stdout.write(self.style.SUCCESS(f"  ✓ Enviado ao Drive: {uploaded.get('name')}"))

                keep_days = getattr(settings, 'BACKUP_DRIVE_KEEP_DAYS', 60)
                pruned = prune_drive_daily_folders(
                    drive_folder_id,
                    day_folder_prefix='Backup ',
                    keep_days=keep_days,
                )
                if pruned:
                    self.stdout.write(f'  🧹 Rotação no Drive: {pruned} pasta(s) diária(s) excedente(s) removida(s)')
            except GoogleDriveNotConfiguredError as exc:
                drive_error = str(exc)
                self.stdout.write(self.style.WARNING(f'  ⚠ Upload ao Drive pulado: {exc}'))
            except Exception as exc:
                drive_error = str(exc)
                self.stdout.write(self.style.ERROR(f'  ✗ Erro no upload ao Drive (backup local preservado): {exc}'))

        # 5. Registrar metadados locais
        total_size = sum(Path(f).stat().st_size for f in backup_files if Path(f).exists())
        entry = {
            'timestamp': timestamp,
            'datetime': now_br.replace(tzinfo=None).isoformat(),
            'type': backup_type,
            'encrypted': should_encrypt,
            'files': [Path(f).name for f in backup_files],
            'total_size': total_size,
            'manifest': Path(manifest_file).name,
            'directory': str(output_dir),
            'drive_folder_path': ' / '.join(drive_path_parts),
            'drive_uploaded': len(drive_uploads) > 0,
            'drive_files': drive_uploads,
            'drive_error': drive_error,
        }
        self.metadata['backups'].append(entry)
        self._save_metadata()

        # 6. Registrar na Trilha de Auditoria LGPD
        try:
            registrar_auditoria_lgpd(
                acao='BACKUP_SISTEMA',
                ator=ator,
                detalhes=(
                    f"Backup {backup_type} concluído ({total_size / 1024 / 1024:.2f} MB, "
                    f"{'criptografado' if should_encrypt else 'sem criptografia'}). "
                    + (
                        f"Enviado automaticamente ao Google Drive ({len(drive_uploads)} arquivo(s))."
                        if drive_uploads
                        else (f"Salvo apenas localmente ({drive_error})." if drive_error else "Salvo localmente.")
                    )
                ),
                metadados={
                    'timestamp': timestamp,
                    'type': backup_type,
                    'encrypted': should_encrypt,
                    'total_size_bytes': total_size,
                    'drive_uploaded': len(drive_uploads) > 0,
                    'drive_files_count': len(drive_uploads),
                    'drive_error': drive_error,
                },
            )
        except Exception:
            pass

        self.stdout.write(self.style.SUCCESS('\n✅ BACKUP CONCLUÍDO'))
        self.stdout.write(f'   Arquivos: {len(backup_files)} • Tamanho total: {total_size / 1024 / 1024:.2f} MB')

        if options.get('verify') and not media_only:
            db_candidates = [f for f in backup_files if any(s in Path(f).name for s in ('.sqlite3', '.dump'))]
            if db_candidates:
                verify_result = self.handle_test_restore({'test_restore': db_candidates[0]})
                entry['verify_ok'] = True
                entry['verify_result'] = verify_result
                self._save_metadata()

        return entry

    # ============================================================
    # LIST
    # ============================================================
    def handle_list(self, options):
        self.stdout.write(self.style.NOTICE('\n=== BACKUPS EXISTENTES ==='))
        self.stdout.write(f'Diretório: {self.backup_root}\n')

        if not self.metadata['backups']:
            self.stdout.write('  (nenhum backup registrado)')
            return

        for i, backup in enumerate(self.metadata['backups'], 1):
            dt = backup['datetime'][:19].replace('T', ' ')
            size_mb = backup['total_size'] / 1024 / 1024
            drive_tag = '☁️ Drive OK' if backup.get('drive_uploaded') else '💾 Local'
            enc_tag = '🔒 AES-256' if backup.get('encrypted') else ''
            self.stdout.write(f'  {i}. [{backup["type"].upper()}] {dt} — {size_mb:.2f} MB — {drive_tag} {enc_tag}')
            for f in backup['files']:
                fp = self.backup_root / f
                exists = '✓' if fp.exists() else '✗ FALTANDO'
                self.stdout.write(f'      {exists}  {f}')

    # ============================================================
    # PREPARAÇÃO DE ARQUIVO PARA RESTORE (descriptografia + descompressão)
    # ============================================================
    def _prepare_restore_file(self, source_path: Path, tmpdir: Path) -> Path:
        current = source_path
        if current.suffix == '.enc':
            decrypted = tmpdir / current.stem
            decrypt_file_fernet(current, self.encryption_key, decrypted)
            current = decrypted

        if current.suffix == '.gz' and not current.name.endswith('.tar.gz'):
            decompressed = tmpdir / current.stem
            with gzip.open(current, 'rb') as f_in, open(decompressed, 'wb') as f_out:
                shutil.copyfileobj(f_in, f_out)
            current = decompressed

        return current

    # ============================================================
    # RESTORE
    # ============================================================
    def handle_restore(self, options):
        backup_file = options['restore']
        if not options['confirm']:
            raise CommandError(
                '⚠ RESTAURAÇÃO DESTRUTIVA — IRREVERSÍVEL!\n'
                'Para confirmar, execute novamente com: --confirm'
            )

        backup_path = Path(backup_file)
        if not backup_path.is_absolute():
            backup_path = self.backup_root / backup_file
        if not backup_path.exists():
            raise CommandError(f'Arquivo não encontrado: {backup_path}')

        manifest = None
        for meta in self.metadata['backups']:
            if backup_path.name in meta['files']:
                mp = self.backup_root / meta['manifest']
                if mp.exists():
                    manifest = json.loads(mp.read_text(encoding='utf-8'))
                break

        self.stdout.write(self.style.ERROR('\n⚠️  ATENÇÃO: ESTA OPERAÇÃO SOBRESCREVERÁ OS DADOS ATUAIS!'))
        self.stdout.write('   Digite "CONFIRMO RESTAURACAO" para prosseguir: ')
        if input().strip() != 'CONFIRMO RESTAURACAO':
            raise CommandError('Restauração cancelada pelo usuário.')

        with tempfile.TemporaryDirectory() as tmpdir_str:
            tmpdir = Path(tmpdir_str)
            files_to_restore = (
                [self.backup_root / Path(f['name']).name for f in manifest['files']]
                if manifest
                else [backup_path]
            )

            db_candidates = [
                p for p in files_to_restore
                if any(s in p.name for s in ('.sqlite3', '.dump')) and p.exists()
            ]
            media_candidates = [
                p for p in files_to_restore
                if '_media.tar' in p.name and p.exists()
            ]

            if db_candidates and not options.get('media_only', False):
                prepared_db = self._prepare_restore_file(db_candidates[0], tmpdir)
                if self.is_postgres:
                    self._restore_postgres(prepared_db)
                elif self.is_sqlite:
                    self._restore_sqlite(prepared_db)

            if media_candidates and not options.get('db_only', False):
                prepared_media = media_candidates[0]
                if prepared_media.suffix == '.enc':
                    prepared_media = decrypt_file_fernet(
                        prepared_media, self.encryption_key, tmpdir / prepared_media.stem
                    )
                self._restore_media(prepared_media)

        self.stdout.write(self.style.SUCCESS('\n✅ RESTAURAÇÃO CONCLUÍDA'))

    def _restore_postgres(self, dump_file: Path):
        db = self.db_config
        env = os.environ.copy()
        if db.get('PASSWORD'):
            env['PGPASSWORD'] = str(db['PASSWORD'])

        cmd = [
            'pg_restore',
            '-h', str(db.get('HOST') or 'localhost'),
            '-p', str(db.get('PORT') or '5432'),
            '-U', str(db.get('USER') or 'postgres'),
            '-d', str(db.get('NAME') or 'teia'),
            '--clean',
            '--if-exists',
            '--no-owner',
            '--no-privileges',
            '--jobs=4',
            str(dump_file),
        ]
        self._run_cmd(cmd, env=env, capture=True)
        self.stdout.write(self.style.SUCCESS('  ✓ PostgreSQL restaurado'))

    def _restore_sqlite(self, dump_file: Path):
        db_path = Path(self.db_config['NAME'])
        if db_path.exists():
            safety_backup = db_path.with_name(f'{db_path.stem}.pre_restore_{self._timestamp()}.sqlite3')
            shutil.copy2(db_path, safety_backup)
            self.stdout.write(f'  Safety backup criado: {safety_backup.name}')
        shutil.copy2(dump_file, db_path)
        self.stdout.write(self.style.SUCCESS('  ✓ SQLite restaurado'))

    def _restore_media(self, archive_file: Path):
        media_root = Path(settings.MEDIA_ROOT)
        if media_root.exists():
            safety_backup = media_root.parent / f'media_pre_restore_{self._timestamp()}'
            shutil.move(str(media_root), str(safety_backup))
            self.stdout.write(f'  Safety backup mídia: {safety_backup.name}')

        media_root.mkdir(parents=True, exist_ok=True)
        mode = 'r:gz' if archive_file.suffix == '.gz' else 'r'
        with tarfile.open(archive_file, mode) as tar:
            tar.extractall(path=media_root.parent, filter='data')
        self.stdout.write(self.style.SUCCESS('  ✓ Mídia restaurada'))

    # ============================================================
    # TEST RESTORE (em BD temporário)
    # ============================================================
    def handle_test_restore(self, options) -> dict:
        backup_file = options['test_restore']
        backup_path = Path(backup_file)
        if not backup_path.is_absolute():
            backup_path = self.backup_root / backup_file
        if not backup_path.exists():
            raise CommandError(f'Arquivo não encontrado: {backup_path}')

        self.stdout.write(self.style.NOTICE('\n=== TESTE DE RESTAURAÇÃO (BD TEMPORÁRIO) ==='))
        db = self.db_config

        with tempfile.TemporaryDirectory() as tmpdir_str:
            tmpdir = Path(tmpdir_str)
            prepared = self._prepare_restore_file(backup_path, tmpdir)

            if self.is_postgres:
                if not PG_AVAILABLE:
                    raise CommandError('psycopg2 não instalado.')
                from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT

                test_db = f'teia_test_restore_{self._timestamp()}'
                conn = psycopg2.connect(
                    host=db.get('HOST', 'localhost'),
                    port=db.get('PORT', '5432'),
                    user=db.get('USER', 'postgres'),
                    password=db.get('PASSWORD'),
                    database='postgres',
                )
                conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
                with conn.cursor() as cur:
                    cur.execute(f'DROP DATABASE IF EXISTS {test_db}')
                    cur.execute(f'CREATE DATABASE {test_db}')
                conn.close()

                env = os.environ.copy()
                if db.get('PASSWORD'):
                    env['PGPASSWORD'] = str(db['PASSWORD'])
                try:
                    self._run_cmd(
                        [
                            'pg_restore',
                            '-h', str(db.get('HOST') or 'localhost'),
                            '-p', str(db.get('PORT') or '5432'),
                            '-U', str(db.get('USER') or 'postgres'),
                            '-d', test_db,
                            '--clean', '--if-exists', '--no-owner', '--no-privileges',
                            str(prepared),
                        ],
                        env=env,
                    )
                    conn = psycopg2.connect(
                        host=db.get('HOST'), port=db.get('PORT'),
                        user=db.get('USER'), password=db.get('PASSWORD'),
                        database=test_db,
                    )
                    with conn.cursor() as cur:
                        cur.execute("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'")
                        table_count = cur.fetchone()[0]
                        cur.execute('SELECT COUNT(*) FROM auth_user')
                        user_count = cur.fetchone()[0]
                        cur.execute('SELECT COUNT(*) FROM kipo_playground_producao')
                        prod_count = cur.fetchone()[0]
                    conn.close()
                finally:
                    conn = psycopg2.connect(
                        host=db.get('HOST', 'localhost'), port=db.get('PORT', '5432'),
                        user=db.get('USER', 'postgres'), password=db.get('PASSWORD'),
                        database='postgres',
                    )
                    conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
                    with conn.cursor() as cur:
                        cur.execute(f'DROP DATABASE IF EXISTS {test_db}')
                    conn.close()

                result = {'tables': table_count, 'users': user_count, 'productions': prod_count}
            elif self.is_sqlite:
                conn = sqlite3.connect(str(prepared))
                try:
                    cur = conn.cursor()
                    cur.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table'")
                    table_count = cur.fetchone()[0]
                    cur.execute('SELECT COUNT(*) FROM auth_user')
                    user_count = cur.fetchone()[0]
                    cur.execute('SELECT COUNT(*) FROM kipo_playground_producao')
                    prod_count = cur.fetchone()[0]
                finally:
                    conn.close()
                result = {'tables': table_count, 'users': user_count, 'productions': prod_count}
            else:
                raise CommandError(f'Engine não suportado: {self.engine}')

        self.stdout.write(
            self.style.SUCCESS(
                f"✅ TESTE OK — Tabelas: {result['tables']} | Usuários: {result['users']} | Produções: {result['productions']}"
            )
        )
        return result

    # ============================================================
    # ROTATE (Política 7/4/12/5 com deduplicação correta por período)
    # ============================================================
    def handle_rotate(self, options) -> dict:
        self.stdout.write(self.style.NOTICE('\n=== ROTAÇÃO DE BACKUPS (Política 7/4/12/5) ==='))

        sorted_backups = sorted(
            self.metadata['backups'],
            key=lambda b: datetime.fromisoformat(b['datetime']),
            reverse=True,
        )

        keep = set()
        seen_daily, seen_weekly, seen_monthly, seen_yearly = set(), set(), set(), set()

        for backup in sorted_backups:
            dt = datetime.fromisoformat(backup['datetime'])
            lbl = self._date_label(dt)
            ts = backup['timestamp']

            if lbl['daily'] not in seen_daily and len(seen_daily) < 7:
                seen_daily.add(lbl['daily'])
                keep.add(ts)
            if dt.weekday() == 6 and lbl['weekly'] not in seen_weekly and len(seen_weekly) < 4:
                seen_weekly.add(lbl['weekly'])
                keep.add(ts)
            if dt.day == 1 and lbl['monthly'] not in seen_monthly and len(seen_monthly) < 12:
                seen_monthly.add(lbl['monthly'])
                keep.add(ts)
            if dt.month == 1 and dt.day == 1 and lbl['yearly'] not in seen_yearly and len(seen_yearly) < 5:
                seen_yearly.add(lbl['yearly'])
                keep.add(ts)

        removed_files = 0
        freed_bytes = 0
        kept_backups = []

        for backup in self.metadata['backups']:
            if backup['timestamp'] in keep:
                kept_backups.append(backup)
            else:
                base_dir = Path(backup.get('directory') or self.backup_root)
                for fname in backup['files']:
                    fp = base_dir / fname
                    if fp.exists():
                        freed_bytes += fp.stat().st_size
                        fp.unlink(missing_ok=True)
                        removed_files += 1

        self.metadata['backups'] = kept_backups
        self._save_metadata()

        self.stdout.write(
            self.style.SUCCESS(
                f'✅ ROTAÇÃO CONCLUÍDA — Mantidos: {len(kept_backups)} | Removidos: {removed_files} arquivo(s) ({freed_bytes / 1024 / 1024:.2f} MB)'
            )
        )
        return {'kept': len(kept_backups), 'removed_files': removed_files, 'freed_bytes': freed_bytes}

    # ============================================================
    # DECRYPT (Descriptografa arquivo .enc baixado do Drive)
    # ============================================================
    def handle_decrypt(self, options) -> str:
        source = Path(options['decrypt'])
        if not source.is_absolute() and not source.exists():
            source = self.backup_root / source
        if not source.exists():
            raise CommandError(f'Arquivo não encontrado: {source}')
        if source.suffix != '.enc':
            raise CommandError(f'O arquivo informado não termina com .enc: {source}')

        out_arg = options.get('output')
        target = Path(out_arg) if out_arg else source.with_suffix('')
        target.parent.mkdir(parents=True, exist_ok=True)

        decrypt_file_fernet(source, self.encryption_key, target)
        self.stdout.write(self.style.SUCCESS(f'✅ Arquivo descriptografado salvo em: {target}'))

        if options.get('decompress') and target.suffix == '.gz' and not target.name.endswith('.tar.gz'):
            plain_path = target.with_suffix('')
            with gzip.open(target, 'rb') as f_in, open(plain_path, 'wb') as f_out:
                shutil.copyfileobj(f_in, f_out)
            self.stdout.write(self.style.SUCCESS(f'✅ Arquivo descompactado salvo em: {plain_path}'))
            return str(plain_path)

        return str(target)

    # ============================================================
    # MAIN HANDLE
    # ============================================================
    def handle(self, *args, **options):
        self._init_runtime(options.get('output_dir'))
        if options['list']:
            self.handle_list(options)
        elif options['decrypt']:
            self.handle_decrypt(options)
        elif options['restore']:
            self.handle_restore(options)
        elif options['test_restore']:
            self.handle_test_restore(options)
        elif options['rotate']:
            self.handle_rotate(options)
        else:
            self.handle_backup(options)


def run_backup_programmatic(
    db_only: bool = False,
    media_only: bool = False,
    upload_drive: bool = True,
    rotate_after: bool = True,
    ator: str = 'sistema_automatico',
    output_dir: str = None,
) -> dict:
    """Wrapper programático para acionar backup (com upload automático ao Drive) a partir de views/schedulers."""
    cmd = Command()
    cmd._init_runtime(output_dir)
    entry = cmd.handle_backup({
        'db_only': db_only,
        'media_only': media_only,
        'compress': True,
        'no_upload': not upload_drive,
        'no_encrypt': False,
        'ator': ator,
    })
    rotation = cmd.handle_rotate({}) if rotate_after else None
    return {'backup': entry, 'rotation': rotation}
