# T.E.I.A — Guia Técnico e Convenções do Repositório

## Visão Geral
O **T.E.I.A (Tecendo a Educação com Inteligência Artificial)** é uma plataforma colaborativa da Universidade de Brasília (UnB) para docentes catalogarem, revisarem em modelo duplo-cego e compartilharem práticas pedagógicas com apoio de IA alinhada à BNCC.

## Stack Atual
- **Backend:** Python 3.11+, Django 5.2, Django REST Framework 3.14, SimpleJWT 5.3 (rotação + blacklist + cookie HttpOnly), WeasyPrint 67, multi-LLM (`services/llm.py`: Ollama local, LiteLLM UnB ou Google Gemini), SQLite (padrão local) / PostgreSQL (`DB_ENGINE=postgresql`).
- **Frontend:** React 19, Vite 7, React Router DOM 7 (com code splitting `React.lazy`), Tailwind CSS v4 (`@variant dark`), Axios, Lucide React, SweetAlert2, DOMPurify + SafeMarkdown, `pdf-lib` / `jspdf` / `xlsx`.
- **Infra:** Docker Compose (`teia-backend` Gunicorn + `teia-frontend` Nginx + `teia-lgpd-scheduler` opcional via `--profile scheduler`).

## Arquitetura Principal
- `backend/TCC_DjangoScrumKipo/settings.py`: configurações globais (JWT, CORS, CSP, DB SQLite/PostgreSQL, logging JSON estruturado).
- `backend/kipo_playground/models.py`: modelos ORM (`Profile`, `Producao`, `Avaliacao`, `Topico`, `Comentario`, `RegistroXP`, `Conquista`, `DiarioOperacao`, `Notificacao`, `SolicitacaoExclusao`, `PoliticaRetencao`, `LogAuditoriaLGPD`).
- `backend/kipo_playground/services/lgpd.py`: lógica central de quarentena/limbo (30 dias), cancelamento pelo titular, anonimização irreversível de produções aprovadas (Art. 12 LGPD), limpeza de retenção e auditoria.
- `backend/kipo_playground/services/llm.py`: abstração de provedores de IA (`local`, `unb`, `gemini`) com sanitização BNCC.
- `backend/kipo_playground/security.py` & `security_middleware.py`: validação de uploads por magic bytes/MIME, proteção SSRF, throttles, PII masking, headers HTTP/CSP e `X-Request-ID`.
- `frontend/src/context/AuthContext.jsx` & `frontend/src/services/api.js`: `access_token` apenas em memória + `refresh_token` em cookie `HttpOnly` com renovação automática.

## Convenções Obrigatórias
1. **Segurança & XSS:** nunca renderize HTML/Markdown cru; use `SafeMarkdown.jsx` e `utils/sanitize.js`. Uploads (inclusive avatar) devem passar por `validate_file_upload`.
2. **LGPD & Privacidade:**
   - Exclusões de conta entram em quarentena (**Limbo de 30 dias**) antes da eliminação definitiva.
   - Na exclusão definitiva, **produções aprovadas** permanecem na comunidade permanentemente anonimizadas (`user=None`, `exibir_autor=False`, `escola="Escola não informada"`, `is_anonymized=True`); rascunhos/não aprovadas são removidos.
   - Sempre trate `user=None`, `autor=None` e `revisor=None` nas views para evitar erros 500.
   - Respeite `aparecer_no_ranking=False` (opt-out de perfilamento) e nunca exponha identidade do revisor duplo-cego.
3. **UI & Alertas:** utilize Tailwind CSS v4 com suporte a `dark:*` e o wrapper `utils/alerts.js` (`Alert.*` sobre SweetAlert2) em vez de `window.alert`.
4. **Comandos úteis:**
   - Testes backend: `backend/venv/bin/python backend/manage.py test kipo_playground.tests_lgpd kipo_playground.tests_security`
   - Rotina LGPD: `backend/venv/bin/python backend/manage.py process_scheduled_deletions --execute --full-retention`
   - Lint/Build frontend: `cd frontend && npm run lint && npm run build`
