# T.E.I.A — Tecendo a Educação com Inteligência Artificial

Plataforma web colaborativa desenvolvida na Universidade de Brasília (UnB) para catalogação, revisão e compartilhamento de práticas pedagógicas com Inteligência Artificial na Educação Básica.

---

## Como Rodar Localmente (Docker — Recomendado)

### Pré-requisitos
- [Docker](https://docs.docker.com/get-docker/) e Docker Compose v2

### Passo a passo

1. **Clone o repositório:**
   ```bash
   git clone https://github.com/GustavoEinstein/TEIA.git
   cd TEIA
   ```

2. **Crie os arquivos de ambiente a partir dos exemplos:**
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example .env.frontend
   ```
   Edite `backend/.env` e defina uma `SECRET_KEY` própria (e, se desejar, suas configurações locais de e-mail ou LLM).

3. **Suba os containers:**
   ```bash
   docker compose build --parallel
   docker compose up -d
   ```

4. **Aplique as migrações e crie um usuário administrador:**
   ```bash
   docker compose exec teia-backend python manage.py migrate
   docker compose exec teia-backend python manage.py createsuperuser
   ```

5. **Acesse no navegador:**
   - **Aplicação:** `http://localhost:3000`
   - **API:** `http://localhost:8000/api/`

---

## Como Rodar Localmente (Sem Docker)

### Pré-requisitos
- Python `3.11+`
- Node.js `22+`

### 1. Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows (PowerShell): .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

### 2. Frontend (em outro terminal)
```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

Acesse `http://localhost:5173` no navegador.

---

## Executar Testes

```bash
# Com Docker
docker compose exec teia-backend python manage.py test kipo_playground --verbosity=1

# Sem Docker (dentro de backend/ com o ambiente virtual ativo)
python manage.py test kipo_playground --verbosity=1
```
