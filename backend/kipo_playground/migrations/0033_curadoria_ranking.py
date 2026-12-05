from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('kipo_playground', '0032_likes_favorites_onboarding_review_threshold'),
    ]

    operations = [
        migrations.CreateModel(
            name='CuradoriaRanking',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('categoria', models.CharField(
                    choices=[
                        ('xp', 'Mestres em XP'),
                        ('autores', 'Top Autores'),
                        ('revisores', 'Top Revisores'),
                        ('forum', 'Vozes do Fórum'),
                    ],
                    max_length=20,
                    unique=True,
                )),
                ('ordem_manual_ids', models.JSONField(blank=True, default=list)),
                ('ocultos_ids', models.JSONField(blank=True, default=list)),
                ('atualizado_em', models.DateTimeField(auto_now=True)),
                ('atualizado_por', models.CharField(blank=True, max_length=150, null=True)),
            ],
        ),
    ]
