-- =============================================================================
-- Esquema inicial de Bodos
-- -----------------------------------------------------------------------------
-- Modelo:
--   pages  : árbol jerárquico de páginas (parent_id apunta a otra página).
--   blocks : contenido de cada página, como lista ordenada de bloques.
--            'content' es JSONB para soportar distintos tipos sin migraciones
--            (texto, checked de to-do, lenguaje de código, etc.).
-- Idempotente: usa IF NOT EXISTS para poder ejecutarse en cada arranque.
-- =============================================================================

-- Extensión para generar UUIDs en el servidor.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS pages (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id   UUID REFERENCES pages(id) ON DELETE CASCADE,
    title       TEXT NOT NULL DEFAULT 'Sin título',
    icon        TEXT NOT NULL DEFAULT '📄',
    -- Orden entre páginas hermanas. Float para insertar entre dos sin renumerar.
    position    DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Acelera la carga del árbol (hijos de un padre, ordenados).
CREATE INDEX IF NOT EXISTS idx_pages_parent ON pages(parent_id, position);

CREATE TABLE IF NOT EXISTS blocks (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id     UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    -- Tipo de bloque: paragraph, heading_1, heading_2, heading_3,
    -- bulleted_list, numbered_list, to_do, quote, code, divider.
    type        TEXT NOT NULL DEFAULT 'paragraph',
    -- Datos específicos del bloque. Ej: {"text":"hola","checked":false}.
    content     JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Orden del bloque dentro de la página.
    position    DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Acelera la carga de bloques de una página, ordenados.
CREATE INDEX IF NOT EXISTS idx_blocks_page ON blocks(page_id, position);
