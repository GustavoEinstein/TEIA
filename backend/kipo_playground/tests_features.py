"""
Testes automatizados das evoluções de produto e infraestrutura do T.E.I.A:
- Otimizações SQLite3 (PRAGMAs de concorrência/integridade)
- Feed da Comunidade com filtros combinados, ordenação e paginação real
- Curtidas reais, Salvar para minha aula (Favoritos) e Adaptar para minha turma
- Regra configurável de aprovações mínimas na Revisão Duplo-Cego (1 a 3)
- Onboarding inicial (concluir e reabrir)
- Preferências opt-in de notificações por e-mail
"""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from kipo_playground.models import (
    ConfiguracaoXP,
    Conquista,
    CurtidaProducao,
    Escola,
    FavoritoProducao,
    Notificacao,
    Producao,
    Topico,
)

User = get_user_model()


class TeiaProductAndSQLiteTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.master = User.objects.create_superuser(
            username='master_cfg',
            email='master_cfg@unb.br',
            password='MasterPassword!123',
            first_name='Coordenação',
        )
        self.master.profile.status_conta = 'Aprovado'
        self.master.profile.disciplina = 'História'
        self.master.profile.save()

        self.autor = User.objects.create_user(
            username='prof_ana',
            email='ana@escola.df.gov.br',
            password='DocentePassword!123',
            first_name='Ana Costa',
        )
        self.autor.profile.status_conta = 'Aprovado'
        self.autor.profile.disciplina = 'História'
        self.autor.profile.escola = 'CEM 01'
        self.autor.profile.save()

        self.rev1 = User.objects.create_user(
            username='prof_bruno',
            email='bruno@escola.df.gov.br',
            password='DocentePassword!123',
            first_name='Bruno Lima',
        )
        self.rev1.profile.status_conta = 'Aprovado'
        self.rev1.profile.disciplina = 'História'
        self.rev1.profile.save()

        self.rev2 = User.objects.create_user(
            username='prof_carla',
            email='carla@escola.df.gov.br',
            password='DocentePassword!123',
            first_name='Carla Souza',
        )
        self.rev2.profile.status_conta = 'Aprovado'
        self.rev2.profile.disciplina = 'História'
        self.rev2.profile.save()

        self.prod1 = Producao.objects.create(
            user=self.autor,
            titulo='Egito Antigo com ChatGPT',
            disciplina='História',
            nivel='Fundamental 2',
            modelo_ia='ChatGPT',
            categoria='Plano de Aula',
            bncc='EF06HI07 - Identificar aspectos e formas de registro das sociedades antigas',
            experiencia='Relato sobre uso de IA para explorar o Egito Antigo.',
            status='Aprovado',
            exibir_autor=True,
        )
        self.prod2 = Producao.objects.create(
            user=self.autor,
            titulo='Frações Divertidas com Gemini',
            disciplina='Matemática',
            nivel='Fundamental 1',
            modelo_ia='Gemini',
            categoria='Sequência Didática',
            bncc='EF05MA03 - Identificar e representar frações',
            experiencia='Atividade prática sobre frações com apoio do Gemini.',
            status='Aprovado',
            exibir_autor=False,
        )
        self.prod_em_revisao = Producao.objects.create(
            user=self.autor,
            titulo='República Velha com IA',
            disciplina='História',
            nivel='Ensino Médio',
            modelo_ia='Claude',
            categoria='Plano de Aula',
            bncc='EM13CHS102',
            experiencia='Roteiro de debate histórico.',
            status='Em revisão',
        )

    def _auth_as(self, user):
        token = str(RefreshToken.for_user(user).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

    def test_sqlite_pragmas_are_applied(self):
        if connection.vendor == 'sqlite':
            with connection.cursor() as cursor:
                cursor.execute('PRAGMA foreign_keys;')
                self.assertEqual(cursor.fetchone()[0], 1)
                cursor.execute('PRAGMA busy_timeout;')
                self.assertGreaterEqual(cursor.fetchone()[0], 30000)

    def test_feed_combined_filters_pagination_likes_favorites_and_adapt(self):
        self._auth_as(self.rev1)

        # Compatibilidade retroativa: sem paginated=1 retorna lista
        plain = self.client.get('/api/public/feed/')
        self.assertEqual(plain.status_code, 200)
        self.assertIsInstance(plain.data, list)
        self.assertEqual(len(plain.data), 2)

        # Curtir prod2 e favoritar prod1
        like_resp = self.client.post(f'/api/production/{self.prod2.id}/like/')
        self.assertEqual(like_resp.status_code, 200)
        self.assertTrue(like_resp.data['liked'])
        self.assertEqual(like_resp.data['likes_count'], 1)

        fav_resp = self.client.post(f'/api/production/{self.prod1.id}/favorite/')
        self.assertEqual(fav_resp.status_code, 200)
        self.assertTrue(fav_resp.data['favorited'])
        self.assertEqual(fav_resp.data['favorites_count'], 1)

        # Ordenação padrão (sem ?order=) já prioriza mais curtidas -> mais salvas -> mais recentes
        default_order = self.client.get('/api/public/feed/?paginated=1')
        self.assertEqual(default_order.status_code, 200)
        self.assertEqual(default_order.data['results'][0]['id'], self.prod2.id)

        # Ordenação por mais salvas (prod1 tem 1 favorito -> vem primeiro)
        salvas_order = self.client.get('/api/public/feed/?paginated=1&order=salvas')
        self.assertEqual(salvas_order.status_code, 200)
        self.assertEqual(salvas_order.data['results'][0]['id'], self.prod1.id)

        # Paginação + ordenação por populares (prod2 tem 1 like -> vem primeiro)
        pag = self.client.get('/api/public/feed/?paginated=1&page=1&page_size=1&order=populares')
        self.assertEqual(pag.status_code, 200)
        self.assertEqual(pag.data['count'], 2)
        self.assertEqual(pag.data['total_pages'], 2)
        self.assertEqual(pag.data['results'][0]['id'], self.prod2.id)
        self.assertEqual(pag.data['results'][0]['likes'], 1)
        self.assertTrue(pag.data['results'][0]['liked_by_me'])

        # Filtro por BNCC + disciplina
        bncc_resp = self.client.get('/api/public/feed/?paginated=1&bncc=EF06HI07&disciplina=História')
        self.assertEqual(bncc_resp.data['count'], 1)
        self.assertEqual(bncc_resp.data['results'][0]['id'], self.prod1.id)

        # Outro docente também favorita prod1 -> only_favorites preserva contagem total da comunidade (2)
        self._auth_as(self.rev2)
        self.client.post(f'/api/production/{self.prod1.id}/favorite/')
        self._auth_as(self.rev1)

        # Filtro apenas favoritos
        only_fav = self.client.get('/api/public/feed/?paginated=1&only_favorites=1')
        self.assertEqual(only_fav.data['count'], 1)
        self.assertEqual(only_fav.data['results'][0]['id'], self.prod1.id)
        self.assertTrue(only_fav.data['results'][0]['favorited_by_me'])
        self.assertEqual(only_fav.data['results'][0]['favorites_count'], 2)

        # Adaptar prática aprovada de outro docente para minha turma
        adapt = self.client.post(f'/api/production/{self.prod1.id}/duplicate/')
        self.assertEqual(adapt.status_code, 201)
        self.assertTrue(adapt.data['adapted'])
        nova = Producao.objects.get(id=adapt.data['id'])
        self.assertEqual(nova.user, self.rev1)
        self.assertEqual(nova.status, 'Rascunho')
        self.assertEqual(nova.producao_base_id, self.prod1.id)

        # Portabilidade LGPD inclui curtidas e favoritos
        export = self.client.get('/api/user/export-data/')
        self.assertEqual(export.status_code, 200)
        self.assertEqual(len(export.data['curtidas']), 1)
        self.assertEqual(len(export.data['favoritos']), 1)

        # Descurtir volta para 0
        unlike = self.client.post(f'/api/production/{self.prod2.id}/like/')
        self.assertFalse(unlike.data['liked'])
        self.assertEqual(unlike.data['likes_count'], 0)

    def test_double_blind_configurable_threshold_requires_two_approvals(self):
        # Configura explicitamente 2 aprovações mínimas via endpoint Master
        self._auth_as(self.master)
        bad_cfg = self.client.post(
            '/api/admin/configuracoes/',
            {'acao': 'atualizar_xp', 'min_aprovacoes_revisao': 9},
            format='json',
        )
        self.assertEqual(bad_cfg.status_code, 400)

        ok_cfg = self.client.post(
            '/api/admin/configuracoes/',
            {'acao': 'atualizar_xp', 'min_aprovacoes_revisao': 2},
            format='json',
        )
        self.assertEqual(ok_cfg.status_code, 200)
        self.assertEqual(ConfiguracaoXP.objects.get(pk=1).min_aprovacoes_revisao, 2)

        # 1º revisor aprova -> permanece 'Em revisão' (1/2)
        self._auth_as(self.rev1)
        r1 = self.client.post(
            f'/api/production/{self.prod_em_revisao.id}/review/',
            {'aprovado': True, 'pontos_fortes': 'Muito bom', 'pontos_melhoria': '', 'nota_coerencia': 5},
            format='json',
        )
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.data['status'], 'Em revisão')
        self.assertEqual(r1.data['aprovacoes_atuais'], 1)
        self.assertEqual(r1.data['aprovacoes_necessarias'], 2)

        # 2º revisor aprova -> publica como 'Aprovado' (2/2)
        self._auth_as(self.rev2)
        with patch('kipo_playground.views.helpers.send_mail', return_value=1) as mock_mail:
            r2 = self.client.post(
                f'/api/production/{self.prod_em_revisao.id}/review/',
                {'aprovado': True, 'pontos_fortes': 'Excelente', 'pontos_melhoria': '', 'nota_coerencia': 5},
                format='json',
            )
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r2.data['status'], 'Aprovado')
            self.assertEqual(r2.data['aprovacoes_atuais'], 2)
            # Autor tem opt-in ativo -> e-mail de aprovação disparado em formato multipart (HTML + texto)
            self.assertEqual(mock_mail.call_count, 1)
            _, mail_kwargs = mock_mail.call_args
            self.assertIn('html_message', mail_kwargs)
            self.assertIn('Comunidade T.E.I.A', mail_kwargs['html_message'])
            self.assertIn('/privacidade/preferencias', mail_kwargs['html_message'])

    def test_admin_manual_status_approval_sends_multipart_email_respecting_opt_in(self):
        superuser = User.objects.create_user(
            username='master_email_test',
            email='master_email@unb.br',
            password='StrongPassword123!',
            is_staff=True,
            is_superuser=True,
        )
        self._auth_as(superuser)

        with patch('kipo_playground.views.helpers.send_mail', return_value=1) as mock_mail:
            resp = self.client.patch(
                f'/api/admin/productions/{self.prod_em_revisao.id}/status/',
                {'status': 'Aprovado'},
                format='json',
            )
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(mock_mail.call_count, 1)
            args, kwargs = mock_mail.call_args
            self.assertIn('Prática aprovada na Comunidade T.E.I.A', args[0])
            self.assertIn('html_message', kwargs)
            self.assertIn(f'/dashboard/minha-producao/{self.prod_em_revisao.id}', kwargs['html_message'])

    def test_double_blind_privacy_admin_visibility_and_rubric_validation(self):
        # Configura mínimo de 2 aprovações para manter em revisão após 1º parecer
        ConfiguracaoXP.objects.update_or_create(pk=1, defaults={'min_aprovacoes_revisao': 2})

        # 1) Rubrica completa com nota 1 (Insuficiente) NÃO pode aprovar
        self._auth_as(self.rev1)
        bad_crit = self.client.post(
            f'/api/production/{self.prod_em_revisao.id}/review/',
            {
                'aprovado': True,
                'pontos_fortes': 'Boa proposta pedagógica inicial.',
                'pontos_melhoria': '',
                'nota_coerencia': 5,
                'nota_qualidade': 5,
                'nota_metodologia': 5,
                'nota_avaliacao': 5,
                'nota_inclusao': 1,
                'nota_inovacao': 5,
            },
            format='json',
        )
        self.assertEqual(bad_crit.status_code, 400)

        # 2) Rubrica completa com média < 3.5 NÃO pode aprovar
        bad_avg = self.client.post(
            f'/api/production/{self.prod_em_revisao.id}/review/',
            {
                'aprovado': True,
                'pontos_fortes': 'Boa proposta pedagógica inicial.',
                'pontos_melhoria': '',
                'nota_coerencia': 3,
                'nota_qualidade': 3,
                'nota_metodologia': 3,
                'nota_avaliacao': 3,
                'nota_inclusao': 3,
                'nota_inovacao': 3,
            },
            format='json',
        )
        self.assertEqual(bad_avg.status_code, 400)

        # 3) Rubrica completa com média >= 3.5 e sem nota 1 aprova normalmente (mesmo com uma nota 2)
        ok_rev = self.client.post(
            f'/api/production/{self.prod_em_revisao.id}/review/',
            {
                'aprovado': True,
                'pontos_fortes': 'Excelente alinhamento à BNCC e uso da IA.',
                'pontos_melhoria': 'Detalhar acessibilidade.',
                'nota_coerencia': 5,
                'nota_qualidade': 5,
                'nota_metodologia': 4,
                'nota_avaliacao': 4,
                'nota_inclusao': 2,
                'nota_inovacao': 4,
            },
            format='json',
        )
        self.assertEqual(ok_rev.status_code, 200)

        # 4) 2º revisor comum NÃO vê o parecer do 1º revisor nem o nome do autor (duplo-cego puro)
        self._auth_as(self.rev2)
        rev2_view = self.client.get(f'/api/production/{self.prod_em_revisao.id}/')
        self.assertEqual(rev2_view.status_code, 200)
        self.assertEqual(rev2_view.data['avaliacoes_detalhadas'], [])
        self.assertFalse(rev2_view.data['autor'])
        self.assertFalse(rev2_view.data['is_admin'])

        # 5) Autor vê o parecer recebido, mas SEM revisor_id no JSON (sigilo total)
        self._auth_as(self.autor)
        autor_view = self.client.get(f'/api/production/{self.prod_em_revisao.id}/')
        self.assertEqual(autor_view.status_code, 200)
        self.assertEqual(len(autor_view.data['avaliacoes_detalhadas']), 1)
        self.assertNotIn('revisor_id', autor_view.data['avaliacoes_detalhadas'][0])

        # 6) Somente o Administrador Master vê pareceres anteriores antes de avaliar (controle de qualidade)
        self._auth_as(self.master)
        admin_view = self.client.get(f'/api/production/{self.prod_em_revisao.id}/')
        self.assertEqual(admin_view.status_code, 200)
        self.assertTrue(admin_view.data['is_admin'])
        self.assertEqual(len(admin_view.data['avaliacoes_detalhadas']), 1)

    def test_onboarding_and_opt_in_email_preferences(self):
        self._auth_as(self.autor)

        # Onboarding começa False, conclui e pode ser reiniciado
        me = self.client.get('/api/user/me/')
        self.assertFalse(me.data['onboarding_concluido'])

        done = self.client.post('/api/user/onboarding-complete/', {'reset': False}, format='json')
        self.assertEqual(done.status_code, 200)
        self.assertTrue(done.data['onboarding_concluido'])

        reset = self.client.post('/api/user/onboarding-complete/', {'reset': True}, format='json')
        self.assertFalse(reset.data['onboarding_concluido'])

        # Desativar opt-in de respostas do fórum impede disparo de e-mail
        upd = self.client.put(
            '/api/user/me/',
            {'notif_email_forum_respostas': False},
            format='json',
        )
        self.assertEqual(upd.status_code, 200)
        self.assertFalse(upd.data['notif_email_forum_respostas'])

        topico = Topico.objects.create(
            autor=self.autor,
            titulo='Dúvida sobre prompts',
            conteudo='Como estruturar prompts para o 8º ano?',
            categoria='Uso de IA',
        )

        self._auth_as(self.rev1)
        with patch('kipo_playground.views.helpers.send_mail', return_value=1) as mock_mail:
            resp = self.client.post(
                f'/api/forum/topicos/{topico.id}/',
                {'conteudo': 'Comece definindo papel, público e habilidade BNCC!'},
                format='json',
            )
            self.assertEqual(resp.status_code, 200)
            # Opt-in desligado -> 0 e-mails enviados
            self.assertEqual(mock_mail.call_count, 0)

    def test_ranking_returns_top_autores_and_user_position_respecting_lgpd_opt_out(self):
        self.autor.profile.pontos = 300
        self.autor.profile.save()
        self.rev1.profile.pontos = 120
        self.rev1.profile.save()

        self._auth_as(self.rev1)
        resp = self.client.get('/api/ranking/')
        self.assertEqual(resp.status_code, 200)
        self.assertIn('top_xp', resp.data)
        self.assertIn('top_autores', resp.data)
        self.assertIn('minha_posicao', resp.data)
        self.assertIn('meu_perfil', resp.data)

        # autor tem 2 práticas aprovadas -> 1º em Top Autores
        self.assertEqual(resp.data['top_autores'][0]['id'], self.autor.id)
        self.assertEqual(resp.data['top_autores'][0]['total'], 2)

        # rev1 (docente comum) vê apenas sua posição (2º), sem exposição numérica de XP
        self.assertFalse(resp.data['exibir_xp'])
        self.assertTrue(all(item['pontos'] is None for item in resp.data['top_xp']))
        xp_pos = resp.data['minha_posicao']['xp']
        self.assertFalse(xp_pos['oculto_lgpd'])
        self.assertEqual(xp_pos['posicao'], 2)
        self.assertIsNone(xp_pos['falta_proximo'])

        # Superusuário vê os valores exatos de XP na aba Mestres em XP
        self._auth_as(self.master)
        resp_master = self.client.get('/api/ranking/')
        self.assertTrue(resp_master.data['exibir_xp'])
        self.assertEqual(resp_master.data['top_xp'][0]['pontos'], 300)
        self._auth_as(self.rev1)

        # Se rev1 ativar opt-out LGPD do ranking, minha_posicao sinaliza oculto_lgpd=True
        self.rev1.profile.aparecer_no_ranking = False
        self.rev1.profile.save()
        resp_hidden = self.client.get('/api/ranking/')
        self.assertTrue(resp_hidden.data['minha_posicao']['xp']['oculto_lgpd'])
        self.assertNotIn(self.rev1.id, [u['id'] for u in resp_hidden.data['top_xp']])

    def test_pedagogical_impact_dashboard_master_only_kpis_bncc_pdf_and_csv(self):
        # Docente comum recebe 403 em todos os endpoints de impacto
        self._auth_as(self.autor)
        self.assertEqual(self.client.get('/api/admin/impact/overview/').status_code, 403)
        self.assertEqual(self.client.get('/api/admin/impact/export-csv/').status_code, 403)
        self.assertEqual(self.client.get('/api/admin/impact/export-pdf/').status_code, 403)

        # Cria uma releitura + curtida + favorito para validar métricas de reuso e engajamento
        Producao.objects.create(
            user=self.rev1,
            escola='CEF 02 Guará',
            titulo='Adaptação de Egito Antigo',
            disciplina='História',
            nivel='Fundamental 2',
            modelo_ia='ChatGPT',
            categoria='Plano de Aula',
            bncc='EF06HI07',
            status='Aprovado',
            producao_base=self.prod1,
        )
        CurtidaProducao.objects.create(user=self.rev1, producao=self.prod1)
        FavoritoProducao.objects.create(user=self.rev1, producao=self.prod1)

        # Master acessa overview com sucesso
        self._auth_as(self.master)
        ov = self.client.get('/api/admin/impact/overview/?period=30d')
        self.assertEqual(ov.status_code, 200)
        kpis = ov.data['kpis']
        self.assertEqual(kpis['total_producoes'], 4)
        self.assertEqual(kpis['producoes_aprovadas'], 3)
        self.assertEqual(kpis['total_releituras'], 1)
        self.assertEqual(kpis['total_curtidas'], 1)
        self.assertEqual(kpis['total_favoritos'], 1)
        self.assertGreaterEqual(kpis['escolas_atendidas'], 2)

        # Extração automática de códigos BNCC (EF06HI07 aparece 2 vezes!)
        bncc_map = {item['codigo']: item['ocorrencias'] for item in ov.data['top_bncc']}
        self.assertEqual(bncc_map.get('EF06HI07'), 2)
        self.assertEqual(bncc_map.get('EF05MA03'), 1)

        # Export CSV retorna text/csv sem nenhum dado pessoal (PII)
        csv_resp = self.client.get('/api/admin/impact/export-csv/?period=all')
        self.assertEqual(csv_resp.status_code, 200)
        self.assertIn('text/csv', csv_resp['Content-Type'])
        csv_text = csv_resp.content.decode('utf-8-sig')
        self.assertIn('EF06HI07', csv_text)
        self.assertNotIn('ana@escola.df.gov.br', csv_text)
        self.assertNotIn('Ana Costa', csv_text)

        # Export PDF retorna PDF válido gerado pelo WeasyPrint
        pdf_resp = self.client.get('/api/admin/impact/export-pdf/?period=all')
        self.assertEqual(pdf_resp.status_code, 200)
        self.assertEqual(pdf_resp['Content-Type'], 'application/pdf')
        self.assertTrue(pdf_resp.content.startswith(b'%PDF'))

    def test_admin_moderation_diario_update_and_gamification_studio(self):
        self._auth_as(self.master)

        # 1. Congelar e descongelar docente na Auditoria de Dados
        frz = self.client.post(
            f'/api/admin/users/{self.rev1.id}/toggle-freeze/',
            {'reason': 'Verificação de cadastro'},
            format='json',
        )
        self.assertEqual(frz.status_code, 200)
        self.assertTrue(frz.data['is_frozen'])

        unfrz = self.client.post(f'/api/admin/users/{self.rev1.id}/toggle-freeze/', format='json')
        self.assertEqual(unfrz.status_code, 200)
        self.assertFalse(unfrz.data['is_frozen'])

        # 2. Moderar status de produção
        mod_prod = self.client.patch(
            f'/api/admin/productions/{self.prod_em_revisao.id}/status/',
            {'status': 'Correção solicitada'},
            format='json',
        )
        self.assertEqual(mod_prod.status_code, 200)
        self.prod_em_revisao.refresh_from_db()
        self.assertEqual(self.prod_em_revisao.status, 'Correção solicitada')

        # 3. Alternar resolvido no Fórum
        topico = Topico.objects.create(
            autor=self.autor,
            titulo='Dúvida de moderação',
            conteudo='Texto',
            categoria='Geral',
        )
        tog = self.client.patch(f'/api/admin/forum/{topico.id}/toggle-resolved/')
        self.assertEqual(tog.status_code, 200)
        self.assertTrue(tog.data['resolvido'])

        # 4. Criar e editar registro no Diário de Operações (Kanban)
        created = self.client.post(
            '/api/admin/diario/',
            {
                'titulo': 'Visita CEM 01',
                'tipo': 'Visita Escolar',
                'status': 'Pendente',
                'contato': 'Ana Costa',
                'data_evento': '2026-11-30',
                'descricao': 'Apresentação inicial do T.E.I.A.',
                'participantes': 18,
            },
            format='json',
        )
        self.assertEqual(created.status_code, 201)
        diario_id = created.data['id']

        updated = self.client.patch(
            f'/api/admin/diario/{diario_id}/update/',
            {'status': 'Resolvido', 'titulo': 'Visita CEM 01 (Concluída)'},
            format='json',
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.data['status'], 'Resolvido')
        self.assertEqual(updated.data['titulo'], 'Visita CEM 01 (Concluída)')

        # 5. Estúdio de Medalhas 3D: criar, editar e conceder XP bônus manual
        badge_resp = self.client.post(
            '/api/admin/gamificacao/',
            {
                'nome': 'Pioneiro IA',
                'descricao': 'Destaque em práticas com IA.',
                'icone': 'cerebro_ia|safira|hex',
                'xp_bonus': 100,
            },
            format='json',
        )
        self.assertEqual(badge_resp.status_code, 201)
        badge_id = badge_resp.data['id']

        upd_badge = self.client.put(
            f'/api/admin/gamificacao/{badge_id}/update/',
            {'nome': 'Pioneiro(a) IA UnB', 'icone': 'coruja|ouro|escudo', 'xp_bonus': 120},
            format='json',
        )
        self.assertEqual(upd_badge.status_code, 200)

        xp_before = self.autor.profile.pontos
        bonus_resp = self.client.post(
            '/api/admin/gamificacao/bonus-xp/',
            {'usuario_id': self.autor.id, 'quantidade': 75, 'motivo': 'Oficina presencial UnB'},
            format='json',
        )
        self.assertEqual(bonus_resp.status_code, 200)
        self.autor.profile.refresh_from_db()
        self.assertEqual(self.autor.profile.pontos, xp_before + 75)

    def test_notifications_medal_triggers_single_read_and_clear(self):
        """Medalha gera notificação MEDALHA sem +0 XP; leitura individual e limpeza funcionam."""
        self._auth_as(self.master)

        # Medalha com 0 XP bônus: deve gerar apenas notificação MEDALHA, sem '+0 XP'
        conq = Conquista.objects.create(
            nome='Embaixador Piloto',
            descricao='Participação inaugural.',
            icone='estrela|ouro|circulo',
            xp_bonus=0,
        )
        res_badge = self.client.post(
            '/api/admin/gamificacao/atribuir/',
            {'usuario_id': self.autor.id, 'conquista_id': conq.id},
            format='json',
        )
        self.assertEqual(res_badge.status_code, 200)
        self.assertTrue(
            Notificacao.objects.filter(user=self.autor, tipo='MEDALHA', titulo__icontains='Embaixador Piloto').exists()
        )
        self.assertFalse(
            Notificacao.objects.filter(user=self.autor, tipo='XP', titulo='+0 XP').exists()
        )

        # Docente lê individualmente e limpa lidas preservando não lidas
        extra_unread = Notificacao.objects.create(
            user=self.autor,
            titulo='Aviso pendente',
            mensagem='Deve permanecer não lida.',
            tipo='SISTEMA',
        )
        medal_notif = Notificacao.objects.filter(user=self.autor, tipo='MEDALHA').first()

        self._auth_as(self.autor)
        r_single = self.client.post(f'/api/notificacoes/{medal_notif.id}/ler/')
        self.assertEqual(r_single.status_code, 200)
        medal_notif.refresh_from_db()
        self.assertTrue(medal_notif.lida)

        r_clear = self.client.delete('/api/notificacoes/limpar/')
        self.assertEqual(r_clear.status_code, 200)
        self.assertGreaterEqual(r_clear.data['removidas'], 1)
        self.assertFalse(Notificacao.objects.filter(id=medal_notif.id).exists())
        self.assertTrue(Notificacao.objects.filter(id=extra_unread.id).exists())

    def test_configuracoes_bulk_edit_broadcast_and_bulk_approvals(self):
        """Configurações suporta lote, edição sincronizada, comunicado e diagnóstico; aprovação em lote funciona."""
        self._auth_as(self.master)

        # 1. Cadastro em lote + renomear escola sincronizando perfil
        self.autor.profile.escola = 'CEF Piloto Antigo'
        self.autor.profile.save()

        r_lote = self.client.post(
            '/api/admin/configuracoes/',
            {'acao': 'adicionar_escolas_lote', 'nomes': ['CEF Piloto Antigo', 'CEM 02', 'cef piloto antigo']},
            format='json',
        )
        self.assertEqual(r_lote.status_code, 200)
        self.assertEqual(r_lote.data['adicionadas'], 2)
        self.assertEqual(r_lote.data['ignoradas'], 1)

        escola_obj = Escola.objects.get(nome='CEF Piloto Antigo')
        r_edit = self.client.post(
            '/api/admin/configuracoes/',
            {'acao': 'editar_escola', 'id': escola_obj.id, 'nome': 'CEF Piloto Novo', 'atualizar_perfis': True},
            format='json',
        )
        self.assertEqual(r_edit.status_code, 200)
        self.assertEqual(r_edit.data['perfis_atualizados'], 1)
        self.autor.profile.refresh_from_db()
        self.assertEqual(self.autor.profile.escola, 'CEF Piloto Novo')

        # 2. Comunicado filtrado por escola no sininho
        r_comm = self.client.post(
            '/api/admin/configuracoes/',
            {
                'acao': 'enviar_comunicado',
                'titulo': 'Oficina Presencial',
                'mensagem': 'Encontro sexta às 14h.',
                'filtro_escola': 'CEF Piloto Novo',
            },
            format='json',
        )
        self.assertEqual(r_comm.status_code, 200)
        self.assertEqual(r_comm.data['total_enviadas'], 1)
        self.assertTrue(
            Notificacao.objects.filter(user=self.autor, titulo__icontains='Oficina Presencial').exists()
        )

        # 3. GET configurações inclui diagnóstico saudável e contagem de docentes
        r_get = self.client.get('/api/admin/configuracoes/')
        self.assertEqual(r_get.status_code, 200)
        self.assertIn('diagnostico', r_get.data)
        self.assertTrue(r_get.data['diagnostico']['database']['ok'])

        # 4. Aprovação em lote + view ?full=1
        p1 = User.objects.create_user(username='pend_1', email='p1@edu.df.gov.br', password='Password@123', first_name='Pend Um')
        p1.profile.status_conta = 'Em análise'
        p1.profile.save()
        p2 = User.objects.create_user(username='pend_2', email='p2@edu.df.gov.br', password='Password@123', first_name='Pend Dois')
        p2.profile.status_conta = 'Em análise'
        p2.profile.save()

        r_full = self.client.get('/api/admin/pending-users/?full=1')
        self.assertEqual(r_full.status_code, 200)
        self.assertGreaterEqual(r_full.data['counts']['pendentes'], 2)

        r_bulk = self.client.post(
            '/api/admin/approve-users/bulk/',
            {'user_ids': [p1.id, p2.id], 'acao': 'Aprovado'},
            format='json',
        )
        self.assertEqual(r_bulk.status_code, 200)
        self.assertEqual(r_bulk.data['processados'], 2)
        p1.profile.refresh_from_db()
        p2.profile.refresh_from_db()
        self.assertEqual(p1.profile.status_conta, 'Aprovado')
        self.assertEqual(p2.profile.status_conta, 'Aprovado')
        self.assertTrue(Notificacao.objects.filter(user=p1, titulo__icontains='Bem-vindo').exists())

    def test_delete_own_draft_and_review_history_status(self):
        """Autor pode excluir apenas próprios rascunhos; histórico inclui status_atual."""
        rascunho = Producao.objects.create(
            user=self.autor,
            titulo='Rascunho descartável',
            disciplina='Matemática',
            nivel='Ensino Médio',
            modelo_ia='ChatGPT',
            categoria='Plano de Aula',
            status='Rascunho',
        )

        # Outro usuário não pode excluir o rascunho
        self._auth_as(self.rev1)
        r_other = self.client.delete(f'/api/production/{rascunho.id}/delete/')
        self.assertEqual(r_other.status_code, 404)

        # Autor não pode excluir produção já submetida/aprovada
        self._auth_as(self.autor)
        r_submitted = self.client.delete(f'/api/production/{self.prod_em_revisao.id}/delete/')
        self.assertEqual(r_submitted.status_code, 400)

        # Autor pode excluir o próprio rascunho
        r_ok = self.client.delete(f'/api/production/{rascunho.id}/delete/')
        self.assertEqual(r_ok.status_code, 200)
        self.assertFalse(Producao.objects.filter(id=rascunho.id).exists())

        # GET /api/production/list/ inclui producao_base
        r_list = self.client.get('/api/production/list/')
        self.assertEqual(r_list.status_code, 200)
        self.assertTrue(all('producao_base' in item for item in r_list.data))

    def test_register_requires_escola_and_notifies_admin(self):
        """Cadastro exige escola obrigatória e notifica administradores Master."""
        self.client.credentials()

        # Sem escola deve retornar 400
        r_missing = self.client.post(
            '/api/register/',
            {
                'name': 'Prof Teste',
                'username': 'prof_sem_escola',
                'email': 'semescola@edu.df.gov.br',
                'password': 'Password@123',
                'disciplina': 'Matemática',
                'escola': '',
                'terms_accepted': True,
                'privacy_accepted': True,
            },
            format='json',
        )
        self.assertEqual(r_missing.status_code, 400)

        # Com todos os campos obrigatórios deve criar conta em análise e notificar master
        r_ok = self.client.post(
            '/api/register/',
            {
                'name': 'Prof Clara',
                'username': 'prof_clara',
                'email': 'clara@edu.df.gov.br',
                'password': 'Password@123',
                'disciplina': 'Matemática',
                'escola': 'CEMI-Gama',
                'terms_accepted': True,
                'privacy_accepted': True,
            },
            format='json',
        )
        self.assertEqual(r_ok.status_code, 201)
        clara = User.objects.get(username='prof_clara')
        self.assertEqual(clara.profile.status_conta, 'Em análise')
        self.assertEqual(clara.profile.escola, 'CEMI-Gama')
        self.assertTrue(
            Notificacao.objects.filter(
                user=self.master,
                titulo__icontains='Novo cadastro aguardando aprovação',
                mensagem__icontains='Prof Clara',
            ).exists()
        )

    def test_draft_lifecycle_preserves_authorship_clears_fields_and_keeps_correction_status(self):
        """Rascunho preserva autoria para o dono, permite limpar recursos/campos e preserva Correção solicitada."""
        self._auth_as(self.autor)
        r_create = self.client.post(
            '/api/production/create/',
            {
                'is_draft': 'true',
                'anonimo': 'false',
                'titulo': 'Rascunho Assinado',
                'disciplina': 'Matemática',
                'nivel_ensino': 'Ensino Médio',
                'categoria': 'Plano de Aula',
                'bncc': 'EM13MAT101',
                'bncc_computacao': 'EM13CO01',
                'recursos': 'Projetor, Tablets',
                'link_material': 'https://example.com/material',
            },
            format='multipart',
        )
        self.assertEqual(r_create.status_code, 201)
        pid = r_create.data['id']

        # Dono vê sua preferência de autoria (exibir_autor=True), mantendo autor=None até aprovação
        r_det = self.client.get(f'/api/production/{pid}/')
        self.assertEqual(r_det.status_code, 200)
        self.assertEqual(r_det.data['status'], 'Rascunho')
        self.assertTrue(r_det.data['exibir_autor'])
        self.assertFalse(r_det.data['anonimo'])
        self.assertIsNone(r_det.data['autor'])
        self.assertEqual(r_det.data['bncc_computacao'], 'EM13CO01')

        # Limpar recursos e link_material e atualizar bncc_computacao
        r_upd = self.client.put(
            f'/api/production/{pid}/update/',
            {
                'is_draft': 'true',
                'anonimo': 'false',
                'titulo': 'Rascunho Editado',
                'bncc_computacao': '',
                'recursos': '',
                'link_material': '',
            },
            format='multipart',
        )
        self.assertEqual(r_upd.status_code, 200)
        r_det2 = self.client.get(f'/api/production/{pid}/')
        self.assertEqual(r_det2.data['recursos'], [])
        self.assertEqual(r_det2.data['link_material'], '')
        self.assertEqual(r_det2.data['bncc_computacao'], '')
        self.assertTrue(r_det2.data['exibir_autor'])

        # Salvar progresso em "Correção solicitada" mantém status "Correção solicitada"
        prod = Producao.objects.get(id=pid)
        prod.status = 'Correção solicitada'
        prod.save(update_fields=['status'])
        r_wip = self.client.put(
            f'/api/production/{pid}/update/',
            {'is_draft': 'true', 'titulo': 'Correção em progresso'},
            format='multipart',
        )
        self.assertEqual(r_wip.status_code, 200)
        prod.refresh_from_db()
        self.assertEqual(prod.status, 'Correção solicitada')







