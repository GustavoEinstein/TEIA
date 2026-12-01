# Data migration: marca contas pré-existentes como aceitas nos Termos/Privacidade/Cookies essenciais,
# mantendo terms_accepted_at/privacy_accepted_at nulos para contas legadas e com data exata para novas contas.

from django.db import migrations


def backfill_existing_consents(apps, schema_editor):
    Profile = apps.get_model('kipo_playground', 'Profile')
    # Contas já existentes sem versão registrada recebem as versões vigentes como aceitas
    Profile.objects.filter(terms_version__isnull=True).update(terms_version='4.1')
    Profile.objects.filter(terms_version='').update(terms_version='4.1')
    Profile.objects.filter(privacy_version__isnull=True).update(privacy_version='1.1')
    Profile.objects.filter(privacy_version='').update(privacy_version='1.1')
    Profile.objects.filter(cookies_consent=False, cookies_accepted_at__isnull=True).update(cookies_consent=True)


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('kipo_playground', '0028_lgpd_limbo_retention_audit'),
    ]

    operations = [
        migrations.RunPython(backfill_existing_consents, noop_reverse),
    ]
