# T.E.I.A Voice Worker (GPU NVIDIA + Tailscale)

Microserviço dedicado de transcrição de voz em Português (PT-BR) usando **`faster-whisper` (`large-v3-turbo`) + `BatchedInferencePipeline` + `Silero VAD`** em GPU NVIDIA (ex.: RTX 3050 8 GB).

Projetado para rodar em um PC Windows (ou Linux) separado do servidor do T.E.I.A, conectado via **Tailscale**, sem armazenar nenhum áudio em disco (conformidade LGPD).

---

## Passo 1 — Configurar o Tailscale nos dois lados

1. **No PC Windows (RTX 3050):**
   - Baixe e instale o [Tailscale para Windows](https://tailscale.com/download/windows).
   - Faça login com sua conta Tailscale e anote o IP privado do PC (ex.: `100.xx.yy.zz`).
2. **No servidor do T.E.I.A (Ubuntu/Linux):**
   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up
   tailscale ip -4
   ```
   - Faça login na **mesma conta Tailscale** (os dois equipamentos passam a conversar de forma criptografada sem abrir portas no roteador).
3. **Firewall no Windows (recomendado):**
   - Libere a porta `8001` **apenas** para a interface/rede do Tailscale (`100.64.0.0/10`) no Windows Defender Firewall, ou defina `VOICE_HOST=100.xx.yy.zz` (o IP Tailscale do PC) no `.env` abaixo para o serviço só escutar no túnel privado!

---

## Passo 2 — Gerar o token secreto compartilhado

Gere uma chave forte (pode rodar no Windows ou no servidor):

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Você vai colocar essa **mesma chave** em:
- `voice-worker/.env` no PC Windows (`VOICE_API_KEY=...`)
- `.env` na raiz do servidor do T.E.I.A (`VOICE_API_KEY=...` e `VOICE_API_URL=http://100.xx.yy.zz:8001`)

---

## Passo 3 — Rodar no Windows (Opção 1: Python direto — Mais fácil)

Pré-requisitos: **Python 3.11 ou 3.12** (com *"Add Python to PATH"* marcado) e **driver NVIDIA atualizado**.

1. Copie `.env.example` para `.env` dentro de `voice-worker/` e preencha `VOICE_API_KEY` (e opcionalmente `VOICE_HOST=<IP_TAILSCALE_DO_PC>`).
2. Dê duplo clique em **`iniciar_worker.bat`**.
3. Na primeira execução ele cria o `venv`, instala as bibliotecas CUDA 12 automaticamente e baixa o modelo `large-v3-turbo` (~1,6 GB). Depois disso, inicia em poucos segundos.

### Alternativa — Rodar via Docker Desktop (com WSL2 + GPU NVIDIA)

Se você já usa Docker Desktop com suporte a GPU NVIDIA no Windows:

```bash
cd voice-worker
copy .env.example .env
# Edite o .env preenchendo VOICE_API_KEY
docker compose up -d --build
```

---

## Passo 4 — Conectar no servidor do T.E.I.A

No servidor `/home/caps4ia2025/CAPS4IAGE/.env`, adicione:

```env
VOICE_API_URL=http://100.xx.yy.zz:8001
VOICE_API_KEY=COLE_AQUI_O_MESMO_TOKEN
VOICE_API_TIMEOUT=45
```

Depois reinicie apenas o backend para carregar as novas variáveis:

```bash
docker compose up -d --no-deps teia-backend
```

E teste a conectividade do servidor para o PC Windows:

```bash
curl -H "Authorization: Bearer SEU_TOKEN" http://100.xx.yy.zz:8001/health
```

Resposta esperada:
```json
{"status":"ok","ready":true,"model":"large-v3-turbo","device":"cuda","compute_type":"int8_float16","batch_size":8,"load_seconds":2.41,"llm_online":true,"llm_model":"qwen2.5:7b"}
```

---

## Passo 5 (Opcional — Recomendado) — Rodar também o Ollama (`qwen2.5:7b`) na RTX 3050

Para deixar o preenchimento dos campos e a geração de planos **~10x mais rápidos (~2–4 segundos)** e dar folga total ao servidor do T.E.I.A (que fica como **fallback automático** caso o PC Windows esteja desligado):

1. No PC Windows, instale o [Ollama para Windows](https://ollama.com/download/windows).
2. Abra o PowerShell/CMD e baixe o modelo:
   ```bat
   ollama pull qwen2.5:7b
   ```
3. Em `voice-worker/.env`, use `WHISPER_COMPUTE_TYPE=int8_float16` (assim o Whisper usa ~2,2 GB VRAM + `qwen2.5:7b` usa ~4,7 GB VRAM = ~6,9 GB total, cabendo juntos nos 8 GB da RTX 3050!).
4. Reinicie o `iniciar_worker.bat`. **Nenhuma porta nova precisa ser aberta** — o próprio worker encaminha com segurança para o Ollama local via `VOICE_API_KEY`!

---

## Passo 6 — Iniciar tudo automaticamente após queda de luz (SEM precisar fazer login no Windows)

1. Na pasta `voice-worker/`, clique com o botão direito em **`instalar_autostart_windows.ps1`** → **"Executar com PowerShell"** (como Administrador).
   - Ele ativa o **Tailscale Unattended** (`tailscale set --unattended`) e cria duas tarefas `AtStartup` rodando como `SYSTEM` (**antes da tela de login**, com reinício automático e logs em `voice-worker/logs/`): `TEIA-Ollama-GPU` e `TEIA-Voice-Worker`.
2. **Na BIOS/UEFI do PC Windows (1 única vez):** ative **`Restore on AC Power Loss → Power On`** para o computador ligar sozinho assim que a energia voltar.
3. Para remover as tarefas no futuro, execute **`desinstalar_autostart_windows.ps1`** como Administrador.


