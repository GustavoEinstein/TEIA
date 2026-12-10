"""Pacote modular de views de kipo_playground."""

from .helpers import (
    adicionar_xp,
)
from .auth import (
    AccountInLimboException,
    CustomTokenObtainPairSerializer,
    CustomTokenObtainPairView,
    CookieTokenRefreshView,
    api_get_register_options,
    api_register_user,
    api_user_consent,
    api_user_profile,
    api_complete_onboarding,
    api_freeze_account,
    api_unfreeze_account,
    api_delete_my_account,
    api_account_status,
    api_export_my_data,
    api_logout,
    api_password_reset_request,
    api_password_reset_confirm,
    api_list_notifications,
    api_mark_notifications_read,
    api_mark_single_notification_read,
    api_clear_read_notifications,
    api_health_check,
)
from .producoes import (
    api_create_production,
    api_list_my_productions,
    api_delete_draft_production,
    api_duplicate_production,
    api_get_production_details,
    api_update_production,
    api_toggle_author_visibility,
    api_toggle_like_production,
    api_toggle_favorite_production,
    api_list_public_feed,
    AutoCatalogAIView,
    extrair_bloco_markdown,
    gerar_plano_aula_ia,
    GeradorPlanoAulaView,
    ExportProducaoPDFView,
)
from .revisao import (
    api_list_review_queue,
    api_submit_review,
    api_review_history,
    api_internal_review_email,
)
from .forum import (
    api_forum_detalhe_comentarios,
    api_forum_topicos,
    api_internal_forum_email,
)
from .gamificacao import (
    api_ranking_gamificacao,
    api_admin_gamificacao,
    api_admin_update_badge,
    api_admin_delete_badge,
    api_admin_atribuir_badge,
    api_admin_bonus_xp,
)
from .admin_panel import (
    api_list_pending_users,
    api_approve_reject_user,
    api_bulk_approve_reject_users,
    api_admin_list_users,
    api_admin_toggle_freeze_user,
    api_admin_delete_user,
    api_admin_list_productions,
    api_admin_update_production_status,
    api_admin_delete_production,
    api_admin_list_forum,
    api_admin_toggle_forum_resolved,
    api_admin_delete_forum,
    DiarioOperacaoView,
    DiarioOperacaoUpdateView,
    DiarioOperacaoDeleteView,
    DiarioNotaView,
    ConfiguracoesGeraisView,
)
from .admin_lgpd import (
    _serialize_politica_retencao,
    api_public_retention_policy,
    api_admin_lgpd_overview,
    api_admin_lgpd_restore_limbo,
    api_admin_lgpd_execute_deletion,
    api_admin_lgpd_process_expired,
    api_admin_lgpd_retention_policy,
    api_admin_lgpd_run_cleanup,
    api_admin_lgpd_audit_report_pdf,
    api_admin_lgpd_audit_report_send_drive,
    api_admin_lgpd_run_backup,
)
from .admin_impact import (
    api_admin_impact_overview,
    api_admin_impact_export_csv,
    api_admin_impact_export_pdf,
)
from .voice import (
    VoiceStatusView,
    TranscribeAudioView,
    VoiceExtractFieldsView,
)
from .mas import (
    api_mas_models,
    api_mas_model_detail,
    api_mas_agents,
    api_mas_telemetry,
    api_mas_traces,
    api_mas_traces_cleanup,
    api_mas_simulate_protocol,
    api_mas_validate_istar,
    api_mas_validate_acl,
    api_mas_verify_bncc,
)
