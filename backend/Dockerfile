# API FastAPI : image légère, dépendances figées par uv.lock
FROM python:3.12-slim

RUN pip install --no-cache-dir uv==0.11.32
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY . .
RUN uv sync --frozen --no-dev

RUN useradd --create-home api && chown -R api /app
USER api

EXPOSE 8000
# L'hébergeur (Render…) fournit le port dans $PORT ; 8000 en local.
# --forwarded-allow-ips : derrière le proxy de l'hébergeur, l'adresse IP réelle du client
# sert à la limitation du débit des pages publiques.
CMD ["sh", "-c", "exec /app/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
