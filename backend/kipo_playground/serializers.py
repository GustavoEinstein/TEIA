"""DRF Serializers para validação e serialização consistente na API do T.E.I.A."""

from rest_framework import serializers
from .models import (
    ConfiguracaoXP,
    Escola,
    Disciplina,
    Notificacao,
    Producao,
    Profile,
)


class NotificationPreferencesSerializer(serializers.Serializer):
    """Valida preferências opt-in de notificações por e-mail do docente."""
    notif_email_aprovacao_conta = serializers.BooleanField(required=False)
    notif_email_revisao_producao = serializers.BooleanField(required=False)
    notif_email_forum_respostas = serializers.BooleanField(required=False)


class ConfiguracaoXPSerializer(serializers.ModelSerializer):
    """Serializa e valida pesos de gamificação e mínimo de aprovações duplo-cego."""
    xp_revisao = serializers.IntegerField(min_value=0, max_value=1000, required=False)
    xp_aprovacao = serializers.IntegerField(min_value=0, max_value=2000, required=False)
    xp_topico = serializers.IntegerField(min_value=0, max_value=500, required=False)
    xp_comentario = serializers.IntegerField(min_value=0, max_value=500, required=False)
    min_aprovacoes_revisao = serializers.IntegerField(min_value=1, max_value=3, required=False)

    class Meta:
        model = ConfiguracaoXP
        fields = (
            'xp_revisao',
            'xp_aprovacao',
            'xp_topico',
            'xp_comentario',
            'min_aprovacoes_revisao',
        )


class EscolaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Escola
        fields = ('id', 'nome')


class DisciplinaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Disciplina
        fields = ('id', 'nome')


class NotificacaoSerializer(serializers.ModelSerializer):
    data = serializers.SerializerMethodField()

    class Meta:
        model = Notificacao
        fields = ('id', 'titulo', 'mensagem', 'tipo', 'lida', 'data')

    def get_data(self, obj):
        return obj.data_criacao.strftime('%d/%m %H:%M')


class ProducaoFeedItemSerializer(serializers.ModelSerializer):
    """Serializa uma produção aprovada para o Feed da Comunidade."""
    autor = serializers.SerializerMethodField()
    exibir_autor = serializers.SerializerMethodField()
    producao_base = serializers.SerializerMethodField()
    resumo = serializers.SerializerMethodField()
    likes = serializers.SerializerMethodField()
    liked_by_me = serializers.SerializerMethodField()
    favorites_count = serializers.SerializerMethodField()
    favorited_by_me = serializers.SerializerMethodField()
    data = serializers.SerializerMethodField()

    class Meta:
        model = Producao
        fields = (
            'id',
            'titulo',
            'disciplina',
            'nivel',
            'modelo_ia',
            'categoria',
            'bncc',
            'duracao',
            'metodologia',
            'autor',
            'exibir_autor',
            'is_anonymized',
            'producao_base',
            'resumo',
            'data',
            'data_criacao',
            'likes',
            'liked_by_me',
            'favorites_count',
            'favorited_by_me',
        )

    def get_autor(self, obj):
        return obj.get_nome_autor_exibicao()

    def get_exibir_autor(self, obj):
        return bool(obj.get_nome_autor_exibicao())

    def get_producao_base(self, obj):
        if not obj.producao_base:
            return None
        return {
            'id': obj.producao_base.id,
            'titulo': obj.producao_base.titulo,
        }

    def get_resumo(self, obj):
        if not obj.experiencia:
            return ''
        text = obj.experiencia.strip()
        return text[:160] + '...' if len(text) > 160 else text

    def get_data(self, obj):
        return obj.data_criacao.strftime('%d/%m/%Y') if obj.data_criacao else ''

    def get_likes(self, obj):
        if hasattr(obj, 'likes_count'):
            return obj.likes_count
        return obj.curtidas.count()

    def get_liked_by_me(self, obj):
        liked_ids = self.context.get('liked_ids')
        if liked_ids is not None:
            return obj.id in liked_ids
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return obj.curtidas.filter(user=request.user).exists()
        return False

    def get_favorites_count(self, obj):
        if hasattr(obj, 'favorites_count_ann'):
            return obj.favorites_count_ann
        return obj.favoritos.count()

    def get_favorited_by_me(self, obj):
        fav_ids = self.context.get('fav_ids')
        if fav_ids is not None:
            return obj.id in fav_ids
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return obj.favoritos.filter(user=request.user).exists()
        return False
