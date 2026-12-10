"""Módulo de URLs de kipo_playground"""

from django.urls import path
from . import views
from django.conf import settings
from django.conf.urls.static import static

# IMPORTAÇÃO ATUALIZADA DA NOVA VIEW: GeradorPlanoAulaView
from .views import (
    AutoCatalogAIView,
    ExportProducaoPDFView,
    GeradorPlanoAulaView,
    TranscribeAudioView,
    VoiceExtractFieldsView,
    VoiceStatusView,
    api_health_check,
    CookieTokenRefreshView,
)

urlpatterns = [

    # ============================================================================
    # 1. AUTENTICAÇÃO E REGISTRO
    # ============================================================================
    # Health check (sem autenticação)
    path('api/health/', api_health_check, name='health_check'),

    path('api/token/', views.CustomTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/token/refresh/', CookieTokenRefreshView.as_view(), name='token_refresh'),
    path('api/register/', views.api_register_user, name='register_user'),

    # ============================================================================
    # 2. PERFIL DO USUÁRIO, GAMIFICAÇÃO E NOTIFICAÇÕES
    # ============================================================================
    path('api/user/me/', views.api_user_profile, name='user_profile'),
    path('api/user/onboarding-complete/', views.api_complete_onboarding, name='complete_onboarding'),
    path('api/user/consent/', views.api_user_consent, name='user_consent'),
    path('api/user/account-status/', views.api_account_status, name='account_status'),
    path('api/user/delete-account/', views.api_delete_my_account, name='delete_my_account'),
    path('api/user/export-data/', views.api_export_my_data, name='export_my_data'),
    path('api/logout/', views.api_logout, name='logout'),
    path('api/password_reset/', views.api_password_reset_request, name='password_reset_request'),
    path('api/password_reset_confirm/<uidb64>/<token>/', views.api_password_reset_confirm, name='password_reset_confirm'),
    path('api/notificacoes/', views.api_list_notifications, name='list_notifications'),
    path('api/notificacoes/ler/', views.api_mark_notifications_read, name='mark_notifications_read'),
    path('api/notificacoes/<int:pk>/ler/', views.api_mark_single_notification_read, name='mark_single_notification_read'),
    path('api/notificacoes/limpar/', views.api_clear_read_notifications, name='clear_read_notifications'),

    # ============================================================================
    # 3. PRODUÇÕES DIDÁTICAS E IA (CRUD)
    # ============================================================================
    path('api/production/create/', views.api_create_production, name='create_production'),
    path('api/production/list/', views.api_list_my_productions, name='list_my_productions'),
    path('api/production/<int:pk>/', views.api_get_production_details, name='get_production_details'),
    path('api/production/<int:pk>/update/', views.api_update_production, name='update_production'),
    path('api/production/<int:pk>/delete/', views.api_delete_draft_production, name='delete_draft_production'),
    path('api/production/<int:pk>/toggle-author/', views.api_toggle_author_visibility, name='toggle_author'),
    path('api/production/<int:pk>/duplicate/', views.api_duplicate_production, name='duplicate_production'),
    path('api/production/<int:pk>/like/', views.api_toggle_like_production, name='toggle_like_production'),
    path('api/production/<int:pk>/favorite/', views.api_toggle_favorite_production, name='toggle_favorite_production'),

    # --- (IA E EXPORTAÇÃO EM PDF) ---
    path('api/production/auto-catalog-ai/', AutoCatalogAIView.as_view(), name='auto_catalog_ai'),
    
    # NOVA ROTA: Conecta o frontend ao Agente Híbrido (Ollama/Qwen + BNCC)
    path('api/production/gerar-plano-qwen/', GeradorPlanoAulaView.as_view(), name='gerar_plano_qwen'),

    # CATALOGAÇÃO POR VOZ (Superusuário — Worker GPU remoto via Tailscale)
    path('api/production/voice-status/', VoiceStatusView.as_view(), name='voice_status'),
    path('api/production/transcribe-audio/', TranscribeAudioView.as_view(), name='transcribe_audio'),
    path('api/production/voice-extract/', VoiceExtractFieldsView.as_view(), name='voice_extract'),
    
    path('api/production/<int:pk>/export-pdf/', ExportProducaoPDFView.as_view(), name='export_production_pdf'),

    # ============================================================================
    # 4. SISTEMA DE REVISÃO (DUPLO-CEGO E XP)
    # ============================================================================
    path('api/production/review-list/', views.api_list_review_queue, name='list_review_queue'),
    path('api/production/<int:pk>/review/', views.api_submit_review, name='submit_review'),
    path('api/production/history/', views.api_review_history, name='review_history'),
    path('api/internal/review-email/', views.api_internal_review_email, name='internal_review_email'),

    # ============================================================================
    # 5. FEED PÚBLICO, POLÍTICA DE RETENÇÃO PÚBLICA E RANKING GLOBAL
    # ============================================================================
    path('api/public/feed/', views.api_list_public_feed, name='public_feed'),
    path('api/public/retention-policy/', views.api_public_retention_policy, name='public_retention_policy'),
    path('api/ranking/', views.api_ranking_gamificacao, name='api_ranking'),

    # ============================================================================
    # 6. FÓRUM DE RASCUNHOS
    # ============================================================================
    path('api/forum/topicos/', views.api_forum_topicos, name='forum_topicos'),
    path('api/forum/topicos/<int:pk>/', views.api_forum_detalhe_comentarios, name='forum_detalhes'),
    path('api/internal/forum-email/', views.api_internal_forum_email, name='internal_forum_email'),

    # ============================================================================
    # 7. CENTRAL DE ADMINISTRAÇÃO E CONFIGURAÇÕES
    # ============================================================================
    path('api/admin/pending-users/', views.api_list_pending_users, name='pending_users'),
    path('api/admin/approve-user/<int:user_id>/', views.api_approve_reject_user, name='approve_user'),
    path('api/admin/approve-users/bulk/', views.api_bulk_approve_reject_users, name='bulk_approve_users'),
    path('api/admin/users/', views.api_admin_list_users, name='api_admin_list_users'),
    path('api/admin/users/<int:pk>/toggle-freeze/', views.api_admin_toggle_freeze_user, name='api_admin_toggle_freeze_user'),
    path('api/admin/users/<int:pk>/delete/', views.api_admin_delete_user, name='api_admin_delete_user'),
    path('api/admin/productions/', views.api_admin_list_productions, name='api_admin_list_productions'),
    path('api/admin/productions/<int:pk>/status/', views.api_admin_update_production_status, name='api_admin_update_production_status'),
    path('api/admin/productions/<int:pk>/delete/', views.api_admin_delete_production, name='api_admin_delete_production'),
    path('api/admin/forum/', views.api_admin_list_forum, name='api_admin_list_forum'),
    path('api/admin/forum/<int:pk>/toggle-resolved/', views.api_admin_toggle_forum_resolved, name='api_admin_toggle_forum_resolved'),
    path('api/admin/forum/<int:pk>/delete/', views.api_admin_delete_forum, name='api_admin_delete_forum'),
    path('api/admin/gamificacao/', views.api_admin_gamificacao, name='admin_gamificacao'),
    path('api/admin/gamificacao/<int:pk>/update/', views.api_admin_update_badge, name='admin_update_badge'),
    path('api/admin/gamificacao/<int:pk>/delete/', views.api_admin_delete_badge, name='admin_delete_badge'),
    path('api/admin/gamificacao/atribuir/', views.api_admin_atribuir_badge, name='admin_atribuir_badge'),
    path('api/admin/gamificacao/bonus-xp/', views.api_admin_bonus_xp, name='admin_bonus_xp'),
    path('api/admin/diario/', views.DiarioOperacaoView.as_view(), name='diario-list-create'),
    path('api/admin/diario/<int:pk>/update/', views.DiarioOperacaoUpdateView.as_view(), name='diario-update'),
    path('api/admin/diario/<int:pk>/delete/', views.DiarioOperacaoDeleteView.as_view(), name='diario-delete'),
    path('api/admin/diario/<int:pk>/notas/', views.DiarioNotaView.as_view(), name='diario-notas'),
    path('api/admin/configuracoes/', views.ConfiguracoesGeraisView.as_view(), name='admin_configuracoes'),

    # --- CENTRAL LGPD MASTER (EXCLUSÕES, LIMBO 30 DIAS E POLÍTICA DE RETENÇÃO) ---
    path('api/admin/lgpd/overview/', views.api_admin_lgpd_overview, name='admin_lgpd_overview'),
    path('api/admin/lgpd/limbo/<int:pk>/restore/', views.api_admin_lgpd_restore_limbo, name='admin_lgpd_restore_limbo'),
    path('api/admin/lgpd/limbo/<int:pk>/execute/', views.api_admin_lgpd_execute_deletion, name='admin_lgpd_execute_deletion'),
    path('api/admin/lgpd/limbo/process-expired/', views.api_admin_lgpd_process_expired, name='admin_lgpd_process_expired'),
    path('api/admin/lgpd/retention-policy/', views.api_admin_lgpd_retention_policy, name='admin_lgpd_retention_policy'),
    path('api/admin/lgpd/retention/run-cleanup/', views.api_admin_lgpd_run_cleanup, name='admin_lgpd_run_cleanup'),
    path('api/admin/lgpd/audit-report/pdf/', views.api_admin_lgpd_audit_report_pdf, name='admin_lgpd_audit_report_pdf'),
    path('api/admin/lgpd/audit-report/send-drive/', views.api_admin_lgpd_audit_report_send_drive, name='admin_lgpd_audit_report_send_drive'),
    path('api/admin/lgpd/backup/run/', views.api_admin_lgpd_run_backup, name='admin_lgpd_run_backup'),

    # --- DASHBOARD DE IMPACTO PEDAGÓGICO (MASTER / COORDENAÇÃO UnB) ---
    path('api/admin/impact/overview/', views.api_admin_impact_overview, name='admin_impact_overview'),
    path('api/admin/impact/export-csv/', views.api_admin_impact_export_csv, name='admin_impact_export_csv'),
    path('api/admin/impact/export-pdf/', views.api_admin_impact_export_pdf, name='admin_impact_export_pdf'),

    # --- ARQUITETURA MULTIAGENTE (CENTRO DE OBSERVABILIDADE, AUDITORIA E VALIDAÇÃO — SUPERUSUÁRIO) ---
    path('api/mas/telemetry/', views.api_mas_telemetry, name='mas_telemetry'),
    path('api/mas/models/', views.api_mas_models, name='mas_models'),
    path('api/mas/models/<int:pk>/', views.api_mas_model_detail, name='mas_model_detail'),
    path('api/mas/agents/', views.api_mas_agents, name='mas_agents'),
    path('api/mas/traces/', views.api_mas_traces, name='mas_traces'),
    path('api/mas/traces/cleanup/', views.api_mas_traces_cleanup, name='mas_traces_cleanup'),
    path('api/mas/protocols/simulate/', views.api_mas_simulate_protocol, name='mas_simulate_protocol'),
    path('api/mas/istar/validate/', views.api_mas_validate_istar, name='mas_validate_istar'),
    path('api/mas/acl/validate/', views.api_mas_validate_acl, name='mas_validate_acl'),
    path('api/mas/bncc/verify/', views.api_mas_verify_bncc, name='mas_verify_bncc'),

    path('api/register-options/', views.api_get_register_options, name='register_options'),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)