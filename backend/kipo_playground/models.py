"""Módulo de Models de kipo_playground"""

from django.db import models
from django.contrib.auth.models import User
from django.db.models.signals import post_save
from django.dispatch import receiver
import random

# ============================================================================
# 1. PERFIL DO USUÁRIO
# ============================================================================
class Profile(models.Model):
    DISCIPLINAS_CHOICES = (
        ('História', 'História'), ('Matemática', 'Matemática'),
        ('Geografia', 'Geografia'), ('Português', 'Português'),
        ('Ciências', 'Ciências'), ('Física', 'Física'),
        ('Química', 'Química'), ('Biologia', 'Biologia'),
        ('Inglês', 'Inglês'), ('Artes', 'Artes'),
        ('Educação Física', 'Educação Física'), ('Filosofia', 'Filosofia'),
        ('Sociologia', 'Sociologia'), ('Pedagogia', 'Pedagogia'),
        ('Outra', 'Outra'),
    )

    STATUS_CHOICES = (
        ('Em análise', 'Em análise'),
        ('Aprovado', 'Aprovado'),
        ('Rejeitado', 'Rejeitado'),
    )

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    avatar = models.ImageField(upload_to='avatars/', null=True, blank=True)
    disciplina = models.CharField(max_length=50, choices=DISCIPLINAS_CHOICES)
    escola = models.CharField(max_length=150, null=True, blank=True)
    status_conta = models.CharField(max_length=20, choices=STATUS_CHOICES, default='Em análise')

    # --- CONSENTIMENTO LGPD (Art. 8º) ---
    terms_version = models.CharField(max_length=20, null=True, blank=True, help_text="Versão dos Termos de Uso aceita (ex: '4.1')")
    terms_accepted_at = models.DateTimeField(null=True, blank=True, help_text="Timestamp do aceite dos Termos de Uso")
    privacy_version = models.CharField(max_length=20, null=True, blank=True, help_text="Versão da Política de Privacidade aceita (ex: '1.1')")
    privacy_accepted_at = models.DateTimeField(null=True, blank=True, help_text="Timestamp do aceite da Política de Privacidade")
    cookies_accepted_at = models.DateTimeField(null=True, blank=True, help_text="Timestamp do consentimento de cookies")
    cookies_consent = models.BooleanField(default=False, help_text="Se o usuário consentiu com cookies essenciais (sempre true após aceite)")
    analytics_consent = models.BooleanField(default=False, help_text="Consentimento para cookies de análise/desempenho")
    marketing_consent = models.BooleanField(default=False, help_text="Consentimento para cookies de marketing/comunicação")
    consent_ip = models.GenericIPAddressField(null=True, blank=True, help_text="IP do usuário no momento do consentimento (auditoria)")
    consent_user_agent = models.TextField(null=True, blank=True, help_text="User-Agent no momento do consentimento (auditoria)")

    # --- CAMPO DE GAMIFICAÇÃO E OPT-OUT DE RANKING (LGPD ART. 18 / DPIA) ---
    pontos = models.IntegerField(default=0)
    aparecer_no_ranking = models.BooleanField(
        default=True,
        help_text="Se False, oculta o perfil do ranking público (direito de oposição ao perfilamento - Art. 18 LGPD)."
    )

    # --- CONGELAMENTO DE CONTA ---
    is_frozen = models.BooleanField(default=False, help_text="Se a conta está congelada (pausada temporariamente)")
    frozen_at = models.DateTimeField(null=True, blank=True, help_text="Quando a conta foi congelada")
    freeze_reason = models.TextField(null=True, blank=True, help_text="Motivo do congelamento")

    # --- EXCLUSÃO DE CONTA E LIMBO (QUARENTENA 30 DIAS - LGPD ART. 18) ---
    in_deletion_limbo = models.BooleanField(default=False, help_text="Se a conta está em quarentena (limbo) aguardando exclusão definitiva")
    deletion_reason = models.TextField(null=True, blank=True, help_text="Motivo da exclusão da conta (LGPD Art. 18)")
    deletion_requested_at = models.DateTimeField(null=True, blank=True, help_text="Quando a exclusão foi solicitada")
    deletion_scheduled_for = models.DateTimeField(null=True, blank=True, help_text="Data prevista para exclusão definitiva após período de arrependimento")

    # --- ONBOARDING E PREFERÊNCIAS DE E-MAIL (OPT-IN) ---
    onboarding_concluido = models.BooleanField(
        default=False,
        help_text="Indica se o docente concluiu o guia de boas-vindas do 1º acesso."
    )
    notif_email_aprovacao_conta = models.BooleanField(
        default=True,
        help_text="Opt-in: receber e-mail quando a conta for aprovada."
    )
    notif_email_revisao_producao = models.BooleanField(
        default=True,
        help_text="Opt-in: receber e-mail quando uma prática for revisada ou aprovada."
    )
    notif_email_forum_respostas = models.BooleanField(
        default=True,
        help_text="Opt-in: receber e-mail quando houver nova resposta em tópico do fórum."
    )

    def get_nivel(self):
        """Retorna o título baseado em uma curva de dificuldade crescente"""
        if self.pontos <= 100:
            return "🌱 Prof. Conectado(a)"
        elif self.pontos <= 400: # +300 para o próximo
            return "📖 Curador(a) Pedagógico(a)"
        elif self.pontos <= 1000: # +600 para o próximo
            return "💡 Mentor(a) de Inovação"
        else: # +1500 ou mais para elite
            return "🦉 Embaixador(a) do Saber"

    def get_progresso_proximo_nivel(self):
        """Calcula a lógica da barra de progresso para o React"""
        marcos = [0, 100, 400, 1000, 2500] 
        
        nivel_atual_idx = 0
        for i, marco in enumerate(marcos):
            if self.pontos >= marco:
                nivel_atual_idx = i
            else:
                break
        
        if nivel_atual_idx >= len(marcos) - 1:
            return {
                "porcentagem": 100, 
                "falta": 0, 
                "proximo_marco": "∞",
                "label": "Nível Máximo"
            }

        inicio_faixa = marcos[nivel_atual_idx]
        fim_faixa = marcos[nivel_atual_idx + 1]
        
        pontos_na_faixa = self.pontos - inicio_faixa
        tamanho_faixa = fim_faixa - inicio_faixa
        
        porcentagem = (pontos_na_faixa / tamanho_faixa) * 100
        falta = fim_faixa - self.pontos
        
        return {
            "porcentagem": round(porcentagem, 1),
            "falta": falta,
            "proximo_marco": fim_faixa,
            "label": f"{self.pontos} / {fim_faixa} XP"
        }

    def __str__(self):
        return f'{self.user.username} - {self.disciplina} ({self.get_nivel()})'

# ============================================================================
# 2. SISTEMA DE HISTÓRICO DE XP (EXTRATO)
# ============================================================================
class RegistroXP(models.Model):
    perfil = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='historico_xp')
    quantidade = models.IntegerField()
    descricao = models.CharField(max_length=255)
    data = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.perfil.user.username} | {self.quantidade} XP | {self.descricao}"

# ============================================================================
# 3. SISTEMA DE CONQUISTAS (BADGES)
# ============================================================================
class Conquista(models.Model):
    nome = models.CharField(max_length=100)
    descricao = models.TextField()
    icone = models.CharField(max_length=50, help_text="Nome do ícone Lucide (ex: trophy, star)")
    xp_bonus = models.IntegerField(default=0)

    def __str__(self):
        return self.nome

class ConquistaUsuario(models.Model):
    perfil = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name='conquistas')
    conquista = models.ForeignKey(Conquista, on_delete=models.CASCADE)
    data_conquista = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('perfil', 'conquista')


class CuradoriaRanking(models.Model):
    """Curadoria administrativa do Hall da Fama (remoção e substituição manual por categoria)."""
    CATEGORIA_CHOICES = (
        ('xp', 'Mestres em XP'),
        ('autores', 'Top Autores'),
        ('revisores', 'Top Revisores'),
        ('forum', 'Vozes do Fórum'),
    )
    categoria = models.CharField(max_length=20, choices=CATEGORIA_CHOICES, unique=True)
    ordem_manual_ids = models.JSONField(default=list, blank=True)
    ocultos_ids = models.JSONField(default=list, blank=True)
    atualizado_em = models.DateTimeField(auto_now=True)
    atualizado_por = models.CharField(max_length=150, blank=True, null=True)

    def __str__(self):
        modo = 'Manual' if self.ordem_manual_ids else 'Automático'
        return f"Ranking [{self.categoria}] ({modo}, ocultos={len(self.ocultos_ids or [])})"

# ============================================================================
# 4. PRODUÇÕES DIDÁTICAS
# ============================================================================
class Producao(models.Model):
    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='producoes')
    escola = models.CharField(max_length=149, null=True, blank=True)
    titulo = models.CharField(max_length=255)
    disciplina = models.CharField(max_length=100)
    nivel = models.CharField(max_length=100)
    modelo_ia = models.CharField(max_length=100)
    prompts_ia = models.TextField(blank=True, null=True)
    categoria = models.CharField(max_length=100)
    bncc = models.TextField(blank=True, null=True)
    bncc_computacao = models.TextField(blank=True, null=True) 
    metodologia = models.CharField(max_length=255, blank=True, null=True)
    duracao = models.CharField(max_length=100, blank=True, null=True)
    recursos = models.TextField(blank=True, null=True)
    experiencia = models.TextField(blank=True, null=True)
    resultados = models.TextField(blank=True, null=True) 
    arquivo = models.FileField(upload_to='producoes/', blank=True, null=True)
    
    # --- CONTROLE DE EXIBIÇÃO DE NOME (PADRÃO OCULTO/ANÔNIMO) ---
    exibir_autor = models.BooleanField(default=False, help_text="Se True, exibe o nome do autor publicamente após aprovação.")
    is_anonymized = models.BooleanField(default=False, help_text="Se True, passou por anonimização irreversível (Art. 12 LGPD).")
    
    link_material = models.URLField(max_length=500, null=True, blank=True, verbose_name="Link Externo do Material")
    
    data_criacao = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=50, default='Em revisão')
    
    producao_base = models.ForeignKey(
        'self', 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name='derivacoes',
        help_text="Indica se esta prática foi baseada na produção de outro professor."
    )
    
    def get_nome_autor_exibicao(self):
        """
        Retorna o nome do autor apenas se exibir_autor for True, a prática estiver aprovada,
        houver autor vinculado e a conta não estiver em limbo de exclusão.
        Caso contrário, retorna None para que o frontend oculte o card de autoria.
        """
        if not self.user or self.is_anonymized:
            return None
        profile = getattr(self.user, 'profile', None)
        if profile and profile.in_deletion_limbo:
            return None
        if self.exibir_autor and self.status in ['Aprovado', 'Concluído']:
            return self.user.get_full_name() or self.user.first_name or self.user.username
        return None

    class Meta:
        indexes = [
            models.Index(fields=['status', '-data_criacao'], name='idx_prod_status_data'),
            models.Index(fields=['disciplina', 'status'], name='idx_prod_disc_status'),
            models.Index(fields=['nivel', 'status'], name='idx_prod_nivel_status'),
        ]

    def __str__(self):
        autor_nome = self.user.username if self.user else "Autor Anonimizado"
        return f"{self.titulo} - {autor_nome} ({self.status})"


class CurtidaProducao(models.Model):
    """Curtida real de um docente em uma produção aprovada da comunidade."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='curtidas_producoes')
    producao = models.ForeignKey(Producao, on_delete=models.CASCADE, related_name='curtidas')
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('user', 'producao')
        indexes = [
            models.Index(fields=['producao', 'user'], name='idx_curtida_prod_user'),
        ]

    def __str__(self):
        return f"{self.user.username} curtiu #{self.producao_id}"


class FavoritoProducao(models.Model):
    """Produção salva ('Salvar para minha aula') pelo docente."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='favoritos_producoes')
    producao = models.ForeignKey(Producao, on_delete=models.CASCADE, related_name='favoritos')
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('user', 'producao')
        ordering = ['-criado_em']
        indexes = [
            models.Index(fields=['user', '-criado_em'], name='idx_fav_user_data'),
            models.Index(fields=['producao'], name='idx_fav_prod'),
        ]

    def __str__(self):
        return f"{self.user.username} salvou #{self.producao_id}"

# ============================================================================
# 5. SISTEMA DE REVISÃO
# ============================================================================
class Avaliacao(models.Model):
    producao = models.ForeignKey(Producao, on_delete=models.CASCADE, related_name='avaliacoes')
    revisor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='revisoes_feitas')
    data_avaliacao = models.DateTimeField(auto_now_add=True)
    aprovado = models.BooleanField(default=False) 
    feedback_revisao = models.TextField(blank=True, null=True)
    nota_coerencia = models.IntegerField(default=0)
    nota_qualidade = models.IntegerField(default=0)
    nota_metodologia = models.IntegerField(default=0)
    nota_avaliacao = models.IntegerField(default=0)
    nota_inclusao = models.IntegerField(default=0)
    nota_inovacao = models.IntegerField(default=0)

    class Meta:
        unique_together = ('producao', 'revisor')

# ============================================================================
# 6. FÓRUM
# ============================================================================
class Topico(models.Model):
    CATEGORIAS_CHOICES = (
        ('Dúvida BNCC', 'Dúvida BNCC'), ('Metodologia', 'Metodologia'),
        ('Uso de IA', 'Uso de IA'), ('Sugestão', 'Sugestão'), ('Geral', 'Geral'),
    )
    autor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='topicos_forum')
    titulo = models.CharField(max_length=255)
    conteudo = models.TextField()
    categoria = models.CharField(max_length=50, choices=CATEGORIAS_CHOICES, default='Geral')
    resolvido = models.BooleanField(default=False) 
    arquivo = models.FileField(upload_to='forum_anexos/', blank=True, null=True)
    
    # Campo adicionado para referenciar a produção base
    producao_base = models.ForeignKey(
        Producao, 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name='topicos_referencia',
        help_text="Indica se este tópico se baseia em alguma produção aprovada da comunidade."
    )
    
    data_criacao = models.DateTimeField(auto_now_add=True)

class Comentario(models.Model):
    topico = models.ForeignKey(Topico, on_delete=models.CASCADE, related_name='comentarios')
    autor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='comentarios_usuario')
    conteudo = models.TextField()
    data_criacao = models.DateTimeField(auto_now_add=True)

# ============================================================================
# 7. DIÁRIO DE OPERAÇÕES (CRM INTERNO)
# ============================================================================
class DiarioOperacao(models.Model):
    TIPO_CHOICES = [
        ('Reunião', 'Reunião'),
        ('Treinamento', 'Treinamento'),
        ('Visita Escolar', 'Visita Escolar'),
        ('Suporte', 'Suporte'),
        ('Outros', 'Outros'),
    ]
    
    STATUS_CHOICES = [
        ('Pendente', 'Pendente'),
        ('Em andamento', 'Em andamento'),
        ('Resolvido', 'Resolvido'),
    ]
    
    titulo = models.CharField(max_length=255)
    tipo = models.CharField(max_length=50, choices=TIPO_CHOICES)
    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Resolvido')
    
    # Vinculo com o professor (opcional) ou nome livre
    docente = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='interacoes_diario')
    contato = models.CharField(max_length=255, blank=True, null=True) 
    
    data_evento = models.DateField()
    descricao = models.TextField()
    proximos_passos = models.TextField(blank=True, null=True)
    tags = models.CharField(max_length=255, blank=True, null=True) 
    participantes = models.IntegerField(default=1)
    
    foto = models.ImageField(upload_to='diario_fotos/', null=True, blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-data_evento', '-criado_em']

    def __str__(self):
        return f"{self.data_evento} - {self.titulo}"

class NotaDiario(models.Model):
    diario = models.ForeignKey(DiarioOperacao, on_delete=models.CASCADE, related_name='notas')
    autor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    texto = models.TextField()
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['criado_em']

    def __str__(self):
        return f"Nota em {self.diario.titulo}"

# ============================================================================
# 8. CONFIGURAÇÕES GERAIS DO SISTEMA
# ============================================================================
class ConfiguracaoXP(models.Model):
    xp_revisao = models.IntegerField(default=15)
    xp_aprovacao = models.IntegerField(default=50)
    xp_topico = models.IntegerField(default=5)
    xp_comentario = models.IntegerField(default=5)
    min_aprovacoes_revisao = models.IntegerField(
        default=2,
        help_text="Número mínimo de aprovações duplo-cego para publicar uma produção na comunidade (1 a 3)."
    )

    def save(self, *args, **kwargs):
        self.pk = 1 
        super(ConfiguracaoXP, self).save(*args, **kwargs)

class Escola(models.Model):
    nome = models.CharField(max_length=255, unique=True)
    def __str__(self): return self.nome

class Disciplina(models.Model):
    nome = models.CharField(max_length=255, unique=True)
    def __str__(self): return self.nome

# ============================================================================
# 9. SISTEMA DE NOTIFICAÇÕES
# ============================================================================
class Notificacao(models.Model):
    TIPOS_CHOICES = (
        ('XP', 'XP Ganho'),
        ('NIVEL', 'Subiu de Nível'),
        ('MEDALHA', 'Medalha Conquistada'),
        ('AVALIACAO', 'Avaliação de Prática'),
        ('SISTEMA', 'Sistema'),
    )
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notificacoes')
    titulo = models.CharField(max_length=255)
    mensagem = models.TextField()
    tipo = models.CharField(max_length=50, choices=TIPOS_CHOICES, default='SISTEMA')
    lida = models.BooleanField(default=False)
    data_criacao = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-data_criacao']

    def __str__(self):
        return f"{self.user.username} - {self.titulo}"


# ============================================================================
# 10. GOVERNANÇA LGPD — SOLICITAÇÕES DE EXCLUSÃO, RETENÇÃO E AUDITORIA
# ============================================================================
class SolicitacaoExclusao(models.Model):
    STATUS_CHOICES = (
        ('em_limbo', 'Em Limbo (Quarentena)'),
        ('cancelada', 'Cancelada (Conta Restaurada)'),
        ('concluida', 'Exclusão Definitiva Concluída'),
    )

    protocolo = models.CharField(max_length=32, unique=True)
    user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='solicitacoes_exclusao',
        help_text="Nulo após a exclusão definitiva da conta."
    )
    user_hash = models.CharField(
        max_length=64,
        help_text="Hash SHA-256 irreversível para rastreabilidade de auditoria sem PII."
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='em_limbo')
    motivo = models.TextField(blank=True, null=True)
    solicitado_em = models.DateTimeField(auto_now_add=True)
    expira_em = models.DateTimeField(help_text="Data limite do período de arrependimento (limbo)")
    cancelado_em = models.DateTimeField(null=True, blank=True)
    concluido_em = models.DateTimeField(null=True, blank=True)
    cancelado_por = models.CharField(max_length=50, blank=True, null=True, help_text="'titular' ou 'admin:<username>'")
    executado_por = models.CharField(max_length=150, blank=True, null=True, help_text="'sistema_automatico' ou username do Master")

    # Contadores de impacto para comprovação LGPD
    producoes_aprovadas_anonimizadas = models.IntegerField(default=0)
    producoes_nao_aprovadas_excluidas = models.IntegerField(default=0)
    avaliacoes_anonimizadas = models.IntegerField(default=0)
    topicos_anonimizados = models.IntegerField(default=0)
    comentarios_anonimizados = models.IntegerField(default=0)

    # Backup temporário das produções que exibiam autor antes do limbo (limpo na exclusão definitiva)
    exibir_autor_backup = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ['-solicitado_em']

    def __str__(self):
        return f"{self.protocolo} ({self.status})"


class PoliticaRetencao(models.Model):
    """Parâmetros configuráveis da Política de Retenção de Dados (Singleton pk=1)."""
    dias_limbo_exclusao = models.IntegerField(default=30, help_text="Dias de quarentena/arrependimento antes da exclusão definitiva")
    dias_retencao_logs_acesso = models.IntegerField(default=180, help_text="Mínimo legal: 180 dias (Art. 15 Marco Civil da Internet)")
    dias_retencao_notificacoes_lidas = models.IntegerField(default=90)
    dias_retencao_notificacoes_nao_lidas = models.IntegerField(default=365)
    dias_retencao_rascunhos_inativos = models.IntegerField(default=90)
    anos_retencao_consentimentos = models.IntegerField(default=5, help_text="Comprovação de consentimento (Art. 8º LGPD)")
    anos_retencao_auditoria_admin = models.IntegerField(default=2)
    anos_retencao_crm_diario = models.IntegerField(default=5)
    ultima_limpeza_em = models.DateTimeField(null=True, blank=True)
    atualizado_em = models.DateTimeField(auto_now=True)
    atualizado_por = models.CharField(max_length=150, blank=True, null=True)

    def save(self, *args, **kwargs):
        self.pk = 1
        super(PoliticaRetencao, self).save(*args, **kwargs)

    def __str__(self):
        return f"Política de Retenção T.E.I.A (Limbo: {self.dias_limbo_exclusao}d)"


class LogAuditoriaLGPD(models.Model):
    ACOES_CHOICES = (
        ('SOLICITACAO_EXCLUSAO', 'Solicitação de Exclusão (Entrada no Limbo)'),
        ('CANCELAMENTO_EXCLUSAO', 'Cancelamento pelo Titular (Retorno no Login)'),
        ('RESTAURACAO_ADMIN', 'Restauração pelo Administrador Master'),
        ('EXCLUSAO_DEFINITIVA', 'Exclusão Definitiva e Anonimização'),
        ('EXCLUSAO_ADMIN_DIRETA', 'Exclusão Administrativa com Anonimização'),
        ('LIMPEZA_RETENCAO', 'Execução de Política de Retenção'),
        ('ATUALIZACAO_POLITICA', 'Atualização da Política de Retenção'),
        ('EXPORTACAO_DADOS', 'Exportação de Dados (Portabilidade Art. 18)'),
        ('BACKUP_SISTEMA', 'Backup do Banco de Dados / Mídia'),
        ('RELATORIO_AUDITORIA', 'Emissão de Relatório de Auditoria LGPD'),
    )

    acao = models.CharField(max_length=40, choices=ACOES_CHOICES)
    protocolo = models.CharField(max_length=40, blank=True, null=True)
    ator = models.CharField(max_length=150, help_text="'titular', 'sistema_automatico' ou username do admin")
    detalhes = models.TextField()
    metadados = models.JSONField(default=dict, blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-criado_em']

    def __str__(self):
        return f"[{self.acao}] {self.protocolo or '-'} ({self.criado_em:%Y-%m-%d})"


# ============================================================================
# SISTEMA MULTIAGENTE (TROPOS / iSTAR 2.0 / piStar / AUML)
# ============================================================================
class IStarModel(models.Model):
    """Persistência de modelos iStar 2.0 em formato JSON 100% compatível com piStar."""
    nome = models.CharField(max_length=200)
    descricao = models.TextField(blank=True, default='')
    versao = models.CharField(max_length=20, default='2.0')
    pistar_json = models.JSONField(default=dict)
    padrao_sistema = models.BooleanField(default=False)
    criado_por = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='istar_models',
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-padrao_sistema', '-atualizado_em']

    def __str__(self):
        return f"{self.nome} (v{self.versao})"


class AgentInteractionTrace(models.Model):
    """Trilha imutável de interações AUML / FIPA ACL + pré/pós-condições BDI e Softgoals."""
    conversation_id = models.CharField(max_length=64, db_index=True)
    protocol = models.CharField(max_length=100, db_index=True)
    performative = models.CharField(max_length=32)
    sender_agent = models.CharField(max_length=120)
    receiver_agent = models.CharField(max_length=120)
    ontology = models.CharField(max_length=120, default='TEIA-BNCC-Ontology')
    content_language = models.CharField(max_length=80, default='TEIA-JSON-SL v1.0')
    blocking = models.BooleanField(default=False)
    timeout_ms = models.IntegerField(null=True, blank=True)
    bdi_precondition = models.TextField(blank=True, default='')
    bdi_postcondition = models.TextField(blank=True, default='')
    payload = models.JSONField(default=dict, blank=True)
    softgoal_evaluation = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=30, default='ok')
    latency_ms = models.FloatField(default=0.0)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-criado_em', '-id']

    def __str__(self):
        return f"[{self.protocol}] {self.sender_agent} -> {self.receiver_agent} ({self.performative})"

# ============================================================================
# SIGNALS
# ============================================================================
@receiver(post_save, sender=User)
def create_user_profile(sender, instance, created, **kwargs):
    if created:
        Profile.objects.create(user=instance)

@receiver(post_save, sender=User)
def save_user_profile(sender, instance, **kwargs):
    if hasattr(instance, 'profile'):
        instance.profile.save()