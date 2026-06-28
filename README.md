# Notio

Workspace personal estilo Notion: páginas jerárquicas, editor por bloques y
comando `/` para insertar contenido rápidamente.

**Stack:** Go (API REST) · PostgreSQL · React + TypeScript (Vite) · Docker.

---

## Arquitectura

```
Navegador (React + Vite + TypeScript)
        │  HTTP/JSON
        ▼
   Nginx  ──proxy /api──▶  API Go (chi)
        │                       │
   (sirve la SPA)          PostgreSQL (páginas + bloques en JSONB)
```

- **`backend/`** — API en Go con `chi` y `pgx`. Migraciones embebidas que se
  aplican al arrancar. Endpoints de páginas y bloques.
- **`frontend/`** — SPA React. Editor por bloques con menú `/`, sidebar con
  árbol de páginas y autoguardado.
- **`docker-compose.yml`** — orquesta `db`, `backend` y `frontend`.

---

## Puesta en marcha (Docker — recomendado)

Requisitos: Docker.

```bash
# 1. Configura variables de entorno (opcional, hay valores por defecto)
cp .env.example .env       # PowerShell: Copy-Item .env.example .env

# 2. Levanta todo
docker compose up --build
```

- Frontend: <http://localhost:3300>
- API:      <http://localhost:8380/api/health>

> Puertos configurables en `.env` (`FRONTEND_PORT`, `BACKEND_PORT`, `POSTGRES_PORT`).
> Por defecto: frontend **3300**, API **8380**, Postgres **5434** (elegidos para no
> chocar con apps comunes en 3000/8080/5432).

Los datos persisten en el volumen Docker `notio_pgdata`.

---

## Desarrollo local del frontend (hot reload)

Requisitos: Node 18+.

```bash
# Levanta solo la base de datos y el backend con Docker
docker compose up --build db backend

# En otra terminal, el frontend con Vite (proxy a :8380)
cd frontend
npm install
npm run dev        # http://localhost:5173
```

---

## API

| Método | Ruta                      | Descripción                          |
| ------ | ------------------------- | ------------------------------------ |
| GET    | `/api/health`             | Healthcheck                          |
| GET    | `/api/pages`              | Lista todas las páginas              |
| POST   | `/api/pages`              | Crea una página                      |
| GET    | `/api/pages/{id}`         | Obtiene una página                   |
| PATCH  | `/api/pages/{id}`         | Actualiza título/icono/padre/posición|
| DELETE | `/api/pages/{id}`         | Elimina la página (y subpáginas)     |
| GET    | `/api/pages/{id}/blocks`  | Lista los bloques de una página      |
| PUT    | `/api/pages/{id}/blocks`  | Reemplaza todos los bloques          |

### Tipos de bloque

`paragraph`, `heading_1`, `heading_2`, `heading_3`, `bulleted_list`,
`numbered_list`, `to_do`, `quote`, `code`, `divider`.

---

## Modelo de datos

- **pages**: árbol jerárquico (`parent_id` autorreferenciado, `ON DELETE CASCADE`).
- **blocks**: lista ordenada por página; `content` en `JSONB` para soportar
  distintos tipos sin migraciones.

---

## Notas de seguridad

- Versión actual **sin autenticación** (uso local). El backend está estructurado
  para añadir middleware JWT sin reescribir handlers.
- No exponer a internet sin antes activar autenticación, HTTPS (TLS) y
  endurecer CORS.

---

## Roadmap

- [ ] Autenticación (JWT) y multiusuario.
- [ ] Búsqueda full-text.
- [ ] Reordenar bloques con drag & drop.
- [ ] Formato inline (negrita, cursiva, enlaces).
- [ ] Bases de datos/tablas estilo Notion.
- [ ] Modo oscuro.
