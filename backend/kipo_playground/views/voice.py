"""Views do domínio: Catalogação por Voz (restrito a superusuários em fase de testes)."""

from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..security import AIPlannerThrottle
from ..services.voice import (
    VoiceServiceUnavailable,
    VoiceTranscriptionError,
    VoiceValidationError,
    check_voice_worker_status,
    transcribe_audio_remote,
)


class IsSuperUserOnly(BasePermission):
    """Restringe o acesso exclusivamente a contas com is_superuser=True."""

    message = "A catalogação por voz está liberada apenas para superusuários durante a fase de testes."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.is_superuser
        )


class VoiceStatusView(APIView):
    """
    GET /api/production/voice-status/
    Informa se o Voice Worker remoto em GPU está configurado e online.
    """

    permission_classes = [IsAuthenticated, IsSuperUserOnly]

    def get(self, request):
        force_refresh = str(request.query_params.get("refresh", "")).strip().lower() in ("1", "true", "yes")
        status_data = check_voice_worker_status(force_refresh=force_refresh)
        return Response(status_data, status=status.HTTP_200_OK)


class TranscribeAudioView(APIView):
    """
    POST /api/production/transcribe-audio/
    Recebe um áudio gravado no navegador e retorna a transcrição via GPU remota.
    """

    permission_classes = [IsAuthenticated, IsSuperUserOnly]
    throttle_classes = [AIPlannerThrottle]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded_file = request.FILES.get("audio") or request.FILES.get("file")
        if not uploaded_file:
            return Response(
                {"erro": "Nenhum arquivo de áudio foi enviado."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        language = (request.data.get("language") or "pt").strip()
        prompt = (request.data.get("prompt") or "").strip()

        try:
            result = transcribe_audio_remote(
                uploaded_file=uploaded_file,
                language=language,
                prompt=prompt,
            )
            return Response(result, status=status.HTTP_200_OK)
        except VoiceValidationError as exc:
            return Response(
                {"erro": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except VoiceServiceUnavailable as exc:
            return Response(
                {"erro": str(exc), "offline": True},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except VoiceTranscriptionError as exc:
            return Response(
                {"erro": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )
