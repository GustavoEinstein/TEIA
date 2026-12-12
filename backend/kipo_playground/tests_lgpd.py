"""
Testes automatizados para conformidade LGPD no T.E.I.A:
- Período de arrependimento ("Limbo" de 30 dias)
- Cancelamento do pedido pelo titular na tela de login
- Restauração e efetivação definitiva pelo Administrador Master
- Anonimização irreversível de produções aprovadas + exclusão de rascunhos
- Ausência de erros 500 ao exibir produções/fórum/avaliações anonimizados
- Sigilo duplo-cego na exportação de dados (Art. 18)
- Política de Retenção configurável e validação legal (Art. 15 MCI >= 180 dias)
"""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from kipo_playground.models import (
    Avaliacao,
    Comentario,
    LogAuditoriaLGPD,
    Notificacao,
    PoliticaRetencao,
    Producao,
    Profile,
    SolicitacaoExclusao,
    Topico,
)

User = get_user_model()


class LGPDLimboAndAnonymizationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Superusuário Master
        self.master = User.objects.create_superuser(
            username='master_admin',
            email='master@unb.br',
            password='MasterPassword!123',
            first_name='Admin Master',
        )
        self.master.profile.status_conta = 'Aprovado'
        self.master.profile.disciplina = 'História'
        self.master.profile.save()

        # Docente comum
        self.docente = User.objects.create_user(
            username='prof_maria',
            email='maria@escola.df.gov.br',
            password='DocentePassword!123',
            first_name='Maria Silva',
        )
        self.docente.profile.status_conta = 'Aprovado'
        self.docente.profile.disciplina = 'História'
        self.docente.profile.escola = 'CEF 01 de Brasília'
        self.docente.profile.pontos = 250
        self.docente.profile.save()

        # Outro docente (revisor/leitor)
        self.colega = User.objects.create_user(
            username='prof_joao',
            email='joao@escola.df.gov.br',
            password='ColegaPassword!123',
            first_name='João Revisor',
        )
        self.colega.profile.status_conta = 'Aprovado'
        self.colega.profile.disciplina = 'História'
        self.colega.profile.save()

        # Produções da docente: 1 aprovada + 1 em revisão (não aprovada)
        self.prod_aprovada = Producao.objects.create(
            user=self.docente,
            escola='CEF 01 de Brasília',
            titulo='História do Brasil com IA',
            disciplina='História',
            nivel='Ensino Médio',
            modelo_ia='ChatGPT',
            categoria='Plano de Aula',
            experiencia='Relato completo da atividade.',
            status='Aprovado',
            exibir_autor=True,
        )
        self.prod_rascunho = Producao.objects.create(
            user=self.docente,
            escola='CEF 01 de Brasília',
            titulo='Rascunho não publicado',
            disciplina='História',
            nivel='Ensino Médio',
            modelo_ia='Gemini',
            categoria='Plano de Aula',
            status='Em revisão',
            exibir_autor=False,
        )

        # Avaliação feita pelo colega na produção aprovada
        self.avaliacao = Avaliacao.objects.create(
            producao=self.prod_aprovada,
            revisor=self.colega,
            aprovado=True,
            feedback_revisao='PONTOS FORTES:\nExcelente\n\nSUGESTÕES DE MELHORIA:\nNenhuma',
            nota_coerencia=10,
        )

        # Tópico e comentário no fórum
        self.topico = Topico.objects.create(
            autor=self.docente,
            titulo='Dúvida sobre BNCC',
            conteudo='Como aplicar na aula?',
            categoria='Dúvida BNCC',
        )
        self.comentario = Comentario.objects.create(
            topico=self.topico,
            autor=self.docente,
            conteudo='Complementando minha dúvida.',
        )

    def _auth_as(self, user):
        token = str(RefreshToken.for_user(user).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

    def test_delete_account_puts_user_in_30_day_limbo_and_login_shows_card_then_restores(self):
        self._auth_as(self.docente)

        # 1. Docente solicita exclusão -> vai para o limbo de 30 dias (não é deletada imediatamente)
        resp = self.client.delete(
            '/api/user/delete-account/',
            {'confirm': True, 'reason': 'Pausa temporária'},
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        self.assertIn('protocolo', resp.data)
        self.assertEqual(resp.data['dias_limbo'], 30)

        self.docente.refresh_from_db()
        self.docente.profile.refresh_from_db()
        self.assertTrue(self.docente.profile.in_deletion_limbo)

        # Durante o limbo, a produção aprovada oculta o nome do autor
        self.prod_aprovada.refresh_from_db()
        self.assertFalse(self.prod_aprovada.exibir_autor)

        # 2. Tentativa de login normal -> retorna 409 ACCOUNT_IN_LIMBO (sem emitir token)
        self.client.credentials()
        login_resp = self.client.post(
            '/api/token/',
            {'username': 'prof_maria', 'password': 'DocentePassword!123'},
            format='json',
        )
        self.assertEqual(login_resp.status_code, 409)
        self.assertEqual(login_resp.data['code'], 'ACCOUNT_IN_LIMBO')
        self.assertNotIn('access', login_resp.data)
        self.assertGreaterEqual(login_resp.data['dias_restantes'], 29)

        # 3. Docente clica em "Cancelar exclusão e entrar" -> cancel_deletion=True
        cancel_login_resp = self.client.post(
            '/api/token/',
            {
                'username': 'prof_maria',
                'password': 'DocentePassword!123',
                'cancel_deletion': True,
            },
            format='json',
        )
        self.assertEqual(cancel_login_resp.status_code, 200)
        self.assertIn('access', cancel_login_resp.data)
        self.assertTrue(cancel_login_resp.data.get('deletion_cancelled'))

        # Conta restaurada e exibir_autor restaurado!
        self.docente.profile.refresh_from_db()
        self.prod_aprovada.refresh_from_db()
        self.assertFalse(self.docente.profile.in_deletion_limbo)
        self.assertTrue(self.prod_aprovada.exibir_autor)

        sol = SolicitacaoExclusao.objects.get(protocolo=resp.data['protocolo'])
        self.assertEqual(sol.status, 'cancelada')
        self.assertEqual(sol.cancelado_por, 'titular')

    def test_definitive_deletion_anonymizes_approved_productions_and_prevents_500_errors(self):
        # Docente entra no limbo
        self._auth_as(self.docente)
        del_resp = self.client.delete(
            '/api/user/delete-account/',
            {'confirm': True, 'reason': 'Saindo definitivamente'},
            format='json',
        )
        self.assertEqual(del_resp.status_code, 200)
        sol = SolicitacaoExclusao.objects.get(protocolo=del_resp.data['protocolo'])

        # Master efetiva exclusão definitiva
        self._auth_as(self.master)
        exec_resp = self.client.post(
            f'/api/admin/lgpd/limbo/{sol.id}/execute/',
            {'confirm': True},
            format='json',
        )
        self.assertEqual(exec_resp.status_code, 200)

        # Usuário e Profile foram eliminados
        self.assertFalse(User.objects.filter(username='prof_maria').exists())

        # Produção APROVADA permanece na comunidade, mas anonimizada permanentemente
        self.prod_aprovada.refresh_from_db()
        self.assertIsNone(self.prod_aprovada.user)
        self.assertFalse(self.prod_aprovada.exibir_autor)
        self.assertTrue(self.prod_aprovada.is_anonymized)
        self.assertEqual(self.prod_aprovada.escola, 'Escola não informada')

        # Produção NÃO aprovada (rascunho/em revisão) foi eliminada
        self.assertFalse(Producao.objects.filter(id=self.prod_rascunho.id).exists())

        # Fórum dissociado do titular
        self.topico.refresh_from_db()
        self.comentario.refresh_from_db()
        self.assertIsNone(self.topico.autor)
        self.assertIsNone(self.comentario.autor)

        # Solicitação registrada como concluída SEM PII (user=None)
        sol.refresh_from_db()
        self.assertEqual(sol.status, 'concluida')
        self.assertIsNone(sol.user)
        self.assertEqual(sol.producoes_aprovadas_anonimizadas, 1)
        self.assertEqual(sol.producoes_nao_aprovadas_excluidas, 1)

        # Verificar que NENHUMA rota dá erro 500 com registros anonimizados
        self.assertEqual(self.client.get('/api/public/feed/').status_code, 200)
        self.assertEqual(self.client.get(f'/api/production/{self.prod_aprovada.id}/').status_code, 200)
        self.assertEqual(self.client.get('/api/forum/topicos/').status_code, 200)
        self.assertEqual(self.client.get(f'/api/forum/topicos/{self.topico.id}/').status_code, 200)
        self.assertEqual(self.client.get('/api/admin/productions/').status_code, 200)
        self.assertEqual(self.client.get('/api/admin/forum/').status_code, 200)

        # Feed público retorna autor=None para a produção anonimizada
        feed = self.client.get('/api/public/feed/').data
        prod_feed = next(p for p in feed if p['id'] == self.prod_aprovada.id)
        self.assertIsNone(prod_feed['autor'])
        self.assertTrue(prod_feed['is_anonymized'])

    def test_export_my_data_does_not_leak_double_blind_reviewer_identity(self):
        self._auth_as(self.docente)
        resp = self.client.get('/api/user/export-data/')
        self.assertEqual(resp.status_code, 200)
        avals = resp.data['avaliacoes_recebidas']
        self.assertEqual(len(avals), 1)
        self.assertNotIn('revisor_id', avals[0])
        self.assertNotIn('revisor_nome', avals[0])
        self.assertIn('Anônimo', avals[0]['revisor'])

    def test_master_only_lgpd_endpoints_and_retention_policy_validation(self):
        # Docente comum recebe 403
        self._auth_as(self.docente)
        self.assertEqual(self.client.get('/api/admin/lgpd/overview/').status_code, 403)
        self.assertEqual(self.client.get('/api/admin/lgpd/retention-policy/').status_code, 403)

        # Master recebe 200 e consegue atualizar política (respeitando mínimo legal MCI >= 180d)
        self._auth_as(self.master)
        overview = self.client.get('/api/admin/lgpd/overview/')
        self.assertEqual(overview.status_code, 200)
        self.assertIn('politica', overview.data)
        self.assertIn('limbo', overview.data)

        # Rejeita logs < 180 dias (Art. 15 MCI)
        bad_update = self.client.put(
            '/api/admin/lgpd/retention-policy/',
            {'dias_retencao_logs_acesso': 90},
            format='json',
        )
        self.assertEqual(bad_update.status_code, 400)

        # Aceita atualização válida
        ok_update = self.client.put(
            '/api/admin/lgpd/retention-policy/',
            {'dias_limbo_exclusao': 30, 'dias_retencao_logs_acesso': 180},
            format='json',
        )
        self.assertEqual(ok_update.status_code, 200)
        self.assertTrue(LogAuditoriaLGPD.objects.filter(acao='ATUALIZACAO_POLITICA').exists())

    def test_process_expired_limbo_accounts(self):
        self._auth_as(self.docente)
        del_resp = self.client.delete('/api/user/delete-account/', {'confirm': True}, format='json')
        sol = SolicitacaoExclusao.objects.get(protocolo=del_resp.data['protocolo'])
        # Simula que os 30 dias já passaram
        sol.expira_em = timezone.now() - timedelta(days=1)
        sol.save(update_fields=['expira_em'])

        self._auth_as(self.master)
        batch_resp = self.client.post('/api/admin/lgpd/limbo/process-expired/', {'dry_run': False}, format='json')
        self.assertEqual(batch_resp.status_code, 200)
        self.assertEqual(batch_resp.data['resultado']['total_processadas'], 1)
        self.assertFalse(User.objects.filter(username='prof_maria').exists())

    def test_existing_account_consent_and_public_retention_policy(self):
        # Conta legada (sem terms_version / terms_accepted_at) já aparece como aceita ao consultar /api/user/consent/
        self._auth_as(self.docente)
        consent_resp = self.client.get('/api/user/consent/')
        self.assertEqual(consent_resp.status_code, 200)
        self.assertTrue(consent_resp.data['terms_accepted'])
        self.assertEqual(consent_resp.data['terms_version'], '4.1')
        self.assertIsNone(consent_resp.data['terms_accepted_at'])
        self.assertTrue(consent_resp.data['cookies_consent'])

        # Política de retenção pública acessível sem autenticação e sem expor username de admin
        self.client.credentials()
        pub_resp = self.client.get('/api/public/retention-policy/')
        self.assertEqual(pub_resp.status_code, 200)
        self.assertIn('tabela_regras', pub_resp.data)
        self.assertEqual(pub_resp.data['dias_limbo_exclusao'], 30)
        self.assertNotIn('atualizado_por', pub_resp.data)

    def test_ranking_opt_out_and_avatar_upload_validation(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        self._auth_as(self.docente)

        # Inicialmente aparece no ranking
        r1 = self.client.get('/api/ranking/')
        self.assertEqual(r1.status_code, 200)
        ids_before = [u['id'] for u in r1.data['top_xp']]
        self.assertIn(self.docente.id, ids_before)

        # Desativa aparecer_no_ranking via PATCH /api/user/consent/
        patch_resp = self.client.patch('/api/user/consent/', {'aparecer_no_ranking': False}, format='json')
        self.assertEqual(patch_resp.status_code, 200)

        r2 = self.client.get('/api/ranking/')
        ids_after = [u['id'] for u in r2.data['top_xp']]
        self.assertNotIn(self.docente.id, ids_after)

        # Validação de upload de avatar: bloqueia arquivo falso (EXE renomeado para .png)
        fake_img = SimpleUploadedFile('evil.png', b'MZ\x90\x00\x03\x00\x00\x00', content_type='image/png')
        bad_avatar = self.client.put('/api/user/me/', {'avatar': fake_img}, format='multipart')
        self.assertEqual(bad_avatar.status_code, 400)

        # Retificação de dados pessoais via PUT /api/user/me/
        ok_edit = self.client.put(
            '/api/user/me/',
            {'username': 'Maria Atualizada', 'disciplina': 'Geografia', 'escola': 'CED 02'},
            format='json',
        )
        self.assertEqual(ok_edit.status_code, 200)
        self.assertEqual(ok_edit.data['username'], 'Maria Atualizada')
        self.assertEqual(ok_edit.data['disciplina'], 'Geografia')

    def test_backup_encryption_roundtrip_and_auto_drive_upload(self):
        import sqlite3
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        from cryptography.fernet import Fernet
        from django.test import override_settings

        from kipo_playground.management.commands.backup_db import (
            BACKUP_AES256GCM_MAGIC,
            Command as BackupCmd,
            decrypt_file_auto,
            decrypt_file_fernet,
            encrypt_file_aes256,
            encrypt_file_fernet,
        )

        # 1. Testa criptografia e descriptografia AES-256-GCM (PQC) + detecção de adulteração
        key = Fernet.generate_key().decode('utf-8')
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            sample = tmp / 'dados.txt'
            sample.write_bytes(b'conteudo-sensivel-teia-lgpd')
            enc = encrypt_file_aes256(sample, key)
            self.assertFalse(sample.exists())
            self.assertTrue(enc.exists())
            enc_bytes = enc.read_bytes()
            self.assertTrue(enc_bytes.startswith(BACKUP_AES256GCM_MAGIC))
            self.assertNotIn(b'conteudo-sensivel', enc_bytes)

            restored = tmp / 'restored.txt'
            decrypt_file_auto(enc, key, restored)
            self.assertEqual(restored.read_bytes(), b'conteudo-sensivel-teia-lgpd')

            # Adulteração de 1 byte deve falhar na autenticação GCM
            tampered = tmp / 'tampered.enc'
            tampered_bytes = bytearray(enc_bytes)
            tampered_bytes[-1] ^= 0xFF
            tampered.write_bytes(bytes(tampered_bytes))
            with self.assertRaises(Exception):
                decrypt_file_auto(tampered, key, tmp / 'tampered_out.txt')

            # 1b. Retrocompatibilidade: backups antigos criptografados com Fernet (AES-128) continuam restauráveis
            legacy_enc = tmp / 'legacy_backup.sqlite3.gz.enc'
            legacy_enc.write_bytes(Fernet(key.encode('utf-8')).encrypt(b'backup-antigo-fernet'))
            legacy_out = tmp / 'legacy_out.bin'
            decrypt_file_fernet(legacy_enc, key, legacy_out)
            self.assertEqual(legacy_out.read_bytes(), b'backup-antigo-fernet')

            # 2. Testa backup SQLite online + criptografia + upload automático (Drive mockado) + test-restore
            fake_db = tmp / 'test_source.sqlite3'
            conn = sqlite3.connect(str(fake_db))
            conn.execute('CREATE TABLE auth_user (id INTEGER PRIMARY KEY, username TEXT)')
            conn.execute('CREATE TABLE kipo_playground_producao (id INTEGER PRIMARY KEY, titulo TEXT)')
            conn.execute("INSERT INTO auth_user VALUES (1, 'prof_teste')")
            conn.execute("INSERT INTO kipo_playground_producao VALUES (1, 'Plano Teste')")
            conn.commit()
            conn.close()

            backup_dir = tmp / 'out_backups'
            with override_settings(
                DATABASES={'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': str(fake_db)}},
                BACKUP_ENCRYPTION_KEY=key,
                BACKUP_AUTO_UPLOAD_DRIVE=True,
                GDRIVE_BACKUP_FOLDER_ID='14KJuhNB8JyTFWoYbzX5him4TlwAvPOgB',
            ), patch(
                'kipo_playground.management.commands.backup_db.ensure_drive_hierarchy',
                return_value='fake-slot-folder-id',
            ) as mock_hierarchy, patch(
                'kipo_playground.management.commands.backup_db.upload_file_to_drive',
                side_effect=lambda fp, folder_id, **kw: {
                    'id': 'fake-drive-id',
                    'name': Path(fp).name,
                    'webViewLink': 'https://drive.google.com/file/d/fake/view',
                },
            ) as mock_upload, patch(
                'kipo_playground.management.commands.backup_db.prune_drive_daily_folders',
                return_value=0,
            ):
                cmd = BackupCmd()
                cmd._init_runtime(str(backup_dir))
                entry = cmd.handle_backup({'db_only': True, 'compress': True, 'no_upload': False, 'no_encrypt': False, 'ator': 'teste'})

                self.assertTrue(entry['encrypted'])
                self.assertTrue(entry['drive_uploaded'])
                self.assertEqual(mock_upload.call_count, 2)  # .sqlite3.gz.enc + manifesto .json
                mock_hierarchy.assert_called_once()
                folder_parts = mock_hierarchy.call_args[0][1]
                self.assertEqual(len(folder_parts), 3)  # Mês / Dia / Horário
                self.assertTrue(folder_parts[1].startswith('Backup '))
                self.assertIn('Backup Manual', folder_parts[2])
                self.assertTrue(any(f.startswith('TEIA_Banco_de_Dados_') and f.endswith('.sqlite3.gz.enc') for f in entry['files']))
                self.assertTrue(any(f.startswith('TEIA_Manifesto_Integridade_') and f.endswith('.json') for f in entry['files']))
                self.assertTrue(LogAuditoriaLGPD.objects.filter(acao='BACKUP_SISTEMA').exists())

                # Valida test-restore no arquivo criptografado!
                db_enc_name = next(f for f in entry['files'] if f.endswith('.sqlite3.gz.enc'))
                res_test = cmd.handle_test_restore({'test_restore': db_enc_name})
                self.assertEqual(res_test['users'], 1)
                self.assertEqual(res_test['productions'], 1)

    def test_lgpd_audit_report_pdf_and_drive_endpoints(self):
        from unittest.mock import patch

        # Docente comum bloqueado (403)
        self._auth_as(self.docente)
        self.assertEqual(self.client.get('/api/admin/lgpd/audit-report/pdf/').status_code, 403)
        self.assertEqual(self.client.post('/api/admin/lgpd/audit-report/send-drive/').status_code, 403)
        self.assertEqual(self.client.post('/api/admin/lgpd/backup/run/').status_code, 403)

        # Master consegue baixar PDF válido
        self._auth_as(self.master)
        pdf_resp = self.client.get('/api/admin/lgpd/audit-report/pdf/?days=30')
        self.assertEqual(pdf_resp.status_code, 200)
        self.assertEqual(pdf_resp['Content-Type'], 'application/pdf')
        self.assertTrue(pdf_resp.content.startswith(b'%PDF'))

        # Master consegue gerar e enviar relatório (PDF + JSON) ao Google Drive (mockado)
        with patch(
            'kipo_playground.services.lgpd_report.ensure_drive_hierarchy',
            return_value='fake-audit-slot-id',
        ) as mock_audit_hierarchy, patch(
            'kipo_playground.services.lgpd_report.upload_bytes_to_drive',
            side_effect=lambda content, folder_id, filename, **kw: {
                'id': f'id-{filename}',
                'name': filename,
                'webViewLink': 'https://drive.google.com/file/d/mock/view',
            },
        ) as mock_up, patch(
            'kipo_playground.services.lgpd_report.prune_drive_daily_folders',
            return_value=0,
        ):
            drive_resp = self.client.post('/api/admin/lgpd/audit-report/send-drive/', {'days': 30}, format='json')
            self.assertEqual(drive_resp.status_code, 200)
            self.assertEqual(mock_up.call_count, 2)  # PDF + JSON
            mock_audit_hierarchy.assert_called_once()
            audit_parts = mock_audit_hierarchy.call_args[0][1]
            self.assertEqual(len(audit_parts), 3)
            self.assertTrue(audit_parts[1].startswith('Auditoria LGPD '))
            self.assertTrue(drive_resp.data['resultado']['pdf_name'].startswith('TEIA_Relatorio_Auditoria_LGPD_'))
            self.assertTrue(drive_resp.data['resultado']['json_name'].startswith('TEIA_Dados_Auditoria_LGPD_'))
            self.assertTrue(drive_resp.data['resultado']['drive_uploaded'])
            self.assertTrue(LogAuditoriaLGPD.objects.filter(acao='RELATORIO_AUDITORIA').exists())

    def test_resilient_smtp_backend_fallback_587_to_465_and_case_insensitive_reset(self):
        from unittest.mock import MagicMock, patch
        from kipo_playground.email_backend import ResilientSMTPEmailBackend

        # 1. Testa fallback automático da porta 587 -> 465 (SSL) no Gmail
        backend = ResilientSMTPEmailBackend(
            host='smtp.gmail.com',
            port=587,
            username='suporte@gmail.com',
            password='abcdefghijklmnop',
            use_tls=True,
            use_ssl=False,
            fail_silently=False,
        )
        fake_ssl_conn = MagicMock()
        with patch('smtplib.SMTP', side_effect=TimeoutError('Port 587 blocked')), patch(
            'smtplib.SMTP_SSL', return_value=fake_ssl_conn
        ) as mock_ssl:
            opened = backend.open()
            self.assertTrue(opened)
            mock_ssl.assert_called_once()
            self.assertEqual(mock_ssl.call_args.kwargs['port'], 465)
            fake_ssl_conn.login.assert_called_once_with('suporte@gmail.com', 'abcdefghijklmnop')

        # 2. Testa reset de senha com e-mail em maiúsculas e espaços extras
        self.client.credentials()
        with patch('django.core.mail.EmailMultiAlternatives.send', return_value=1) as mock_send:
            resp = self.client.post(
                '/api/password_reset/',
                {'email': '  MARIA@ESCOLA.DF.GOV.BR  '},
                format='json',
            )
            self.assertEqual(resp.status_code, 200)
            mock_send.assert_called_once()
