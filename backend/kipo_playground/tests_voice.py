"""Testes automatizados para os endpoints de Catalogação por Voz (restritos a superusuário)."""

from unittest.mock import MagicMock, patch

import requests
from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from .services.voice import VOICE_STATUS_CACHE_KEY


class VoiceTranscriptionAPITests(APITestCase):
    def setUp(self):
        cache.clear()
        self.professor = User.objects.create_user(
            username="prof_voz",
            email="prof_voz@unb.br",
            password="StrongPassword123!",
            is_staff=False,
            is_superuser=False,
        )
        self.staff_admin = User.objects.create_user(
            username="staff_voz",
            email="staff_voz@unb.br",
            password="StrongPassword123!",
            is_staff=True,
            is_superuser=False,
        )
        self.superuser = User.objects.create_user(
            username="super_voz",
            email="super_voz@unb.br",
            password="StrongPassword123!",
            is_staff=True,
            is_superuser=True,
        )

    def tearDown(self):
        cache.delete(VOICE_STATUS_CACHE_KEY)

    def test_permissions_policy_allows_same_origin_microphone(self):
        resp = self.client.get("/api/health/")
        self.assertIn("microphone=(self)", resp.get("Permissions-Policy", ""))

    def test_anonymous_cannot_access_voice_endpoints(self):
        resp_status = self.client.get("/api/production/voice-status/")
        resp_transcribe = self.client.post("/api/production/transcribe-audio/", {})
        self.assertEqual(resp_status.status_code, 401)
        self.assertEqual(resp_transcribe.status_code, 401)

    def test_regular_teacher_is_forbidden(self):
        self.client.force_authenticate(user=self.professor)
        resp_status = self.client.get("/api/production/voice-status/")
        audio = SimpleUploadedFile("aula.webm", b"fake-webm-bytes", content_type="audio/webm")
        resp_transcribe = self.client.post(
            "/api/production/transcribe-audio/",
            {"audio": audio},
            format="multipart",
        )
        self.assertEqual(resp_status.status_code, 403)
        self.assertEqual(resp_transcribe.status_code, 403)

    def test_staff_non_superuser_is_forbidden(self):
        self.client.force_authenticate(user=self.staff_admin)
        resp_status = self.client.get("/api/production/voice-status/")
        audio = SimpleUploadedFile("aula.webm", b"fake-webm-bytes", content_type="audio/webm")
        resp_transcribe = self.client.post(
            "/api/production/transcribe-audio/",
            {"audio": audio},
            format="multipart",
        )
        self.assertEqual(resp_status.status_code, 403)
        self.assertEqual(resp_transcribe.status_code, 403)

    @override_settings(VOICE_API_URL="", VOICE_API_KEY="")
    def test_superuser_status_unconfigured(self):
        self.client.force_authenticate(user=self.superuser)
        resp = self.client.get("/api/production/voice-status/")
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.data["configured"])
        self.assertFalse(resp.data["online"])

    @override_settings(VOICE_API_URL="http://100.64.0.10:8001", VOICE_API_KEY="secret-test-key")
    @patch("kipo_playground.services.voice.requests.get")
    def test_superuser_status_online(self, mock_get):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.content = b'{"ready":true}'
        mock_resp.json.return_value = {
            "status": "ok",
            "ready": True,
            "model": "large-v3-turbo",
            "device": "cuda",
            "compute_type": "float16",
        }
        mock_get.return_value = mock_resp

        self.client.force_authenticate(user=self.superuser)
        resp = self.client.get("/api/production/voice-status/?refresh=1")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["configured"])
        self.assertTrue(resp.data["online"])
        self.assertEqual(resp.data["model"], "large-v3-turbo")
        self.assertEqual(resp.data["device"], "cuda")
        mock_get.assert_called_once()
        _, kwargs = mock_get.call_args
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer secret-test-key")

    @override_settings(VOICE_API_URL="http://100.64.0.10:8001", VOICE_API_KEY="secret-test-key")
    def test_superuser_transcribe_validation_errors(self):
        self.client.force_authenticate(user=self.superuser)

        # Sem arquivo
        resp_missing = self.client.post("/api/production/transcribe-audio/", {}, format="multipart")
        self.assertEqual(resp_missing.status_code, 400)

        # Extensão inválida
        bad_file = SimpleUploadedFile("documento.pdf", b"%PDF-1.4", content_type="application/pdf")
        resp_bad = self.client.post(
            "/api/production/transcribe-audio/",
            {"audio": bad_file},
            format="multipart",
        )
        self.assertEqual(resp_bad.status_code, 400)

    @override_settings(
        VOICE_API_URL="http://100.64.0.10:8001",
        VOICE_API_KEY="secret-test-key",
        VOICE_MAX_AUDIO_MB=1,
    )
    def test_superuser_transcribe_rejects_oversized_audio(self):
        self.client.force_authenticate(user=self.superuser)
        big_audio = SimpleUploadedFile(
            "muito_grande.webm",
            b"0" * (1024 * 1024 + 10),
            content_type="audio/webm",
        )
        resp = self.client.post(
            "/api/production/transcribe-audio/",
            {"audio": big_audio},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("limite", resp.data["erro"].lower())

    @override_settings(VOICE_API_URL="http://100.64.0.10:8001", VOICE_API_KEY="secret-test-key")
    @patch("kipo_playground.services.voice.requests.post")
    def test_superuser_transcribe_worker_offline_returns_503(self, mock_post):
        mock_post.side_effect = requests.ConnectionError("PC desligado")
        self.client.force_authenticate(user=self.superuser)
        audio = SimpleUploadedFile("relato.webm", b"fake-audio-data", content_type="audio/webm")
        resp = self.client.post(
            "/api/production/transcribe-audio/",
            {"audio": audio},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 503)
        self.assertTrue(resp.data.get("offline"))

    @override_settings(VOICE_API_URL="http://100.64.0.10:8001", VOICE_API_KEY="secret-test-key")
    @patch("kipo_playground.services.voice.requests.post")
    def test_superuser_transcribe_success(self, mock_post):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "text": "Hoje apliquei uma sequência didática com IA para trabalhar a habilidade EF06MA01.",
            "language": "pt",
            "duration_seconds": 12.4,
            "processing_seconds": 1.35,
            "model": "large-v3-turbo",
        }
        mock_post.return_value = mock_resp

        self.client.force_authenticate(user=self.superuser)
        audio = SimpleUploadedFile("relato.webm", b"fake-audio-bytes", content_type="audio/webm")
        resp = self.client.post(
            "/api/production/transcribe-audio/",
            {"audio": audio, "language": "pt"},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertIn("EF06MA01", resp.data["text"])
        self.assertEqual(resp.data["model"], "large-v3-turbo")
        self.assertEqual(resp.data["processing_seconds"], 1.35)
        mock_post.assert_called_once()
        _, kwargs = mock_post.call_args
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer secret-test-key")

    def test_voice_extract_forbidden_for_non_superusers(self):
        self.client.force_authenticate(user=self.professor)
        resp_prof = self.client.post("/api/production/voice-extract/", {"transcript": "Aula de História"})
        self.assertEqual(resp_prof.status_code, 403)

        self.client.force_authenticate(user=self.staff_admin)
        resp_staff = self.client.post("/api/production/voice-extract/", {"transcript": "Aula de História"})
        self.assertEqual(resp_staff.status_code, 403)

    def test_voice_extract_empty_transcript_returns_400(self):
        self.client.force_authenticate(user=self.superuser)
        resp = self.client.post("/api/production/voice-extract/", {"transcript": "   "})
        self.assertEqual(resp.status_code, 400)

    @patch("kipo_playground.services.llm.get_llm_provider")
    def test_voice_extract_success_with_llm(self, mock_get_provider):
        fake_json = (
            '{"titulo": "Entrevistas com Escribas do Egito Antigo",'
            '"disciplina": "História",'
            '"nivel": "Fundamental 2",'
            '"categoria": "Simulação / Roleplay",'
            '"modelo_ia": "ChatGPT",'
            '"duracao": "2 aulas de 50 minutos",'
            '"metodologia": "Aprendizagem ativa com simulação histórica mediada por IA",'
            '"recursos": ["Projetor", "Celulares (BYOD)", "IA Generativa"],'
            '"bncc": ["EF06HI07", "EF99FAKE99"],'
            '"bncc_computacao": [],'
            '"experiencia": "Os alunos do 6º ano simularam entrevistas com escribas egípcios usando o ChatGPT.",'
            '"resultados": "A turma demonstrou maior engajamento e domínio do vocabulário histórico.",'
            '"prompts_ia": "Atue como um escriba do Egito Antigo e responda às perguntas dos alunos."}'
        )
        fake_provider = MagicMock()
        fake_provider.model_name = "qwen2.5:7b"
        fake_provider.create_chat_completion.return_value = (fake_json, "gpu_remota", "qwen2.5:7b")
        mock_get_provider.return_value = fake_provider

        self.client.force_authenticate(user=self.superuser)
        resp = self.client.post(
            "/api/production/voice-extract/",
            {
                "transcript": "Dei uma aula de História para o 6º ano usando ChatGPT e projetor sobre o Egito Antigo.",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["source"], "llm")
        self.assertEqual(resp.data["llm_backend"], "gpu_remota")
        fields = resp.data["fields"]
        self.assertEqual(fields["disciplina"], "História")
        self.assertEqual(fields["nivel"], "Fundamental 2")
        self.assertEqual(fields["modelo_ia"], "ChatGPT")
        # Verifica que EF06HI07 foi enriquecido com a descrição OFICIAL e o código falso EF99FAKE99 foi descartado!
        self.assertIn("EF06HI07", fields["bncc"])
        self.assertIn("sociedades antigas", fields["bncc"].lower())
        self.assertNotIn("EF99FAKE99", fields["bncc"])

    @patch("kipo_playground.services.llm.get_llm_provider", side_effect=RuntimeError("Ollama offline"))
    def test_voice_extract_falls_back_to_heuristic_when_llm_fails(self, _mock_provider):
        self.client.force_authenticate(user=self.superuser)
        resp = self.client.post(
            "/api/production/voice-extract/",
            {
                "transcript": "Apliquei uma sequência didática de Matemática no 7º ano usando Gemini e projetor durante 2 aulas de 50 minutos trabalhando EF07MA01.",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["source"], "heuristic")
        fields = resp.data["fields"]
        self.assertEqual(fields["disciplina"], "Matemática")
        self.assertEqual(fields["nivel"], "Fundamental 2")
        self.assertEqual(fields["categoria"], "Sequência Didática")
        self.assertIn("Gemini", fields["modelo_ia"])
        self.assertIn("Projetor", fields["recursos"])
        self.assertIn("EF07MA01", fields["bncc"])

    @override_settings(
        VOICE_API_URL="http://100.64.0.10:8001",
        VOICE_API_KEY="secret-test-key",
        REMOTE_GPU_LLM_ENABLED=True,
    )
    @patch("kipo_playground.services.llm.OpenAI")
    def test_ollama_provider_falls_back_from_remote_gpu_to_local_server(self, mock_openai_cls):
        from .services.llm import LocalOllamaProvider

        local_client = MagicMock()
        remote_client = MagicMock()

        # GPU remota falha -> deve cair automaticamente no cliente local do servidor
        remote_client.chat.completions.create.side_effect = RuntimeError("PC Windows desligado")

        fake_msg = MagicMock()
        fake_msg.content = '{"titulo": "Ok fallback"}'
        fake_choice = MagicMock()
        fake_choice.message = fake_msg
        fake_completion = MagicMock()
        fake_completion.choices = [fake_choice]
        local_client.chat.completions.create.return_value = fake_completion

        mock_openai_cls.side_effect = [local_client, remote_client]

        provider = LocalOllamaProvider()
        content, backend, _ = provider.create_chat_completion(
            messages=[{"role": "user", "content": "oi"}],
            json_mode=True,
        )
        self.assertEqual(backend, "servidor_local")
        self.assertIn("Ok fallback", content)
        remote_client.chat.completions.create.assert_called_once()
        local_client.chat.completions.create.assert_called_once()
