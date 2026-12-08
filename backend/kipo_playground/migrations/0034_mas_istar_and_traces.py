from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('kipo_playground', '0033_curadoria_ranking'),
    ]

    operations = [
        migrations.CreateModel(
            name='IStarModel',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nome', models.CharField(max_length=200)),
                ('descricao', models.TextField(blank=True, default='')),
                ('versao', models.CharField(default='2.0', max_length=20)),
                ('pistar_json', models.JSONField(default=dict)),
                ('padrao_sistema', models.BooleanField(default=False)),
                ('criado_em', models.DateTimeField(auto_now_add=True)),
                ('atualizado_em', models.DateTimeField(auto_now=True)),
                (
                    'criado_por',
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name='istar_models',
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                'ordering': ['-padrao_sistema', '-atualizado_em'],
            },
        ),
        migrations.CreateModel(
            name='AgentInteractionTrace',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('conversation_id', models.CharField(db_index=True, max_length=64)),
                ('protocol', models.CharField(db_index=True, max_length=100)),
                ('performative', models.CharField(max_length=32)),
                ('sender_agent', models.CharField(max_length=120)),
                ('receiver_agent', models.CharField(max_length=120)),
                ('ontology', models.CharField(default='TEIA-BNCC-Ontology', max_length=120)),
                ('content_language', models.CharField(default='TEIA-JSON-SL v1.0', max_length=80)),
                ('blocking', models.BooleanField(default=False)),
                ('timeout_ms', models.IntegerField(blank=True, null=True)),
                ('bdi_precondition', models.TextField(blank=True, default='')),
                ('bdi_postcondition', models.TextField(blank=True, default='')),
                ('payload', models.JSONField(blank=True, default=dict)),
                ('softgoal_evaluation', models.JSONField(blank=True, default=dict)),
                ('status', models.CharField(default='ok', max_length=30)),
                ('latency_ms', models.FloatField(default=0.0)),
                ('criado_em', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'ordering': ['-criado_em', '-id'],
            },
        ),
    ]
