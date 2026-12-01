"""Módulo de Apps de kipo_playground

Configura otimizações de concorrência e performance para SQLite3 (WAL mode,
busy_timeout, cache e chaves estrangeiras) em cada nova conexão de banco.
"""

from django.apps import AppConfig
from django.db.backends.signals import connection_created


def _configure_sqlite_connection(sender, connection, **kwargs):
    """Aplica PRAGMAs recomendados para SQLite3 em produção/multi-worker."""
    if connection.vendor != 'sqlite':
        return
    with connection.cursor() as cursor:
        cursor.execute('PRAGMA foreign_keys = ON;')
        cursor.execute('PRAGMA busy_timeout = 30000;')
        cursor.execute('PRAGMA temp_store = MEMORY;')
        cursor.execute('PRAGMA cache_size = -16000;')
        # Em bancos em disco (não :memory:), ativa Write-Ahead Logging (WAL)
        # permitindo leituras simultâneas sem travar escritas.
        db_name = str(connection.settings_dict.get('NAME', ''))
        if db_name and db_name != ':memory:' and not db_name.startswith('file:memorydb'):
            cursor.execute('PRAGMA journal_mode = WAL;')
            cursor.execute('PRAGMA synchronous = NORMAL;')


class PlaygroundConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'kipo_playground'

    def ready(self):
        connection_created.connect(
            _configure_sqlite_connection,
            dispatch_uid='teia_sqlite_wal_pragmas',
        )
