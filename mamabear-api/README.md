# Mamabear API (FastAPI + PostgreSQL)

Backend REST API terpadu untuk **MamaBear Online Store** dan **Mamabear Ops Hub**.

## Setup Lokal (Tanpa Docker)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Pastikan PostgreSQL lokal berjalan dan database `mamabear_db` sudah dibuat, lalu jalankan seeder awal:

```bash
python -m scripts.seed_from_excel
uvicorn app.main:app --reload --port 8000
```

## Health Check & Dokumentasi API

- Health Check: `GET http://localhost:8000/health`
- Swagger UI: `http://localhost:8000/docs`
- OpenAPI JSON (untuk Bruno/Postman): `http://localhost:8000/openapi.json`

## Testing

```bash
pytest
```
