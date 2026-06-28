-- =============================================================================
-- Búsqueda de texto
-- -----------------------------------------------------------------------------
-- Usa la extensión pg_trgm (trigramas) para búsquedas por subcadena rápidas
-- e insensibles a mayúsculas (ILIKE '%texto%'), ideal para "buscar mientras
-- escribes" en notas personales. Los índices GIN aceleran esas consultas.
-- Idempotente (IF NOT EXISTS) para ejecutarse en cada arranque.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Índice para buscar por título de página.
CREATE INDEX IF NOT EXISTS idx_pages_title_trgm
    ON pages USING gin (title gin_trgm_ops);

-- Índice para buscar dentro del texto de los bloques.
CREATE INDEX IF NOT EXISTS idx_blocks_text_trgm
    ON blocks USING gin ((content->>'text') gin_trgm_ops);
