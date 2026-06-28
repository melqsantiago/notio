-- =============================================================================
-- Soft-delete (papelera)
-- -----------------------------------------------------------------------------
-- Las páginas no se borran de inmediato: se marcan con deleted_at. Así pueden
-- restaurarse desde la papelera o eliminarse de forma definitiva.
-- Idempotente (IF NOT EXISTS) para ejecutarse en cada arranque.
-- =============================================================================

ALTER TABLE pages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Acelera el filtrado de páginas activas/eliminadas.
CREATE INDEX IF NOT EXISTS idx_pages_deleted ON pages(deleted_at);
