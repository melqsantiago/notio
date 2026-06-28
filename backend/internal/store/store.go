// Package store concentra todo el acceso a datos (patrón Repository).
// Aísla la lógica SQL del resto de la aplicación, facilitando pruebas y cambios.
package store

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"notio/internal/models"
)

// ErrNotFound se devuelve cuando un recurso solicitado no existe.
var ErrNotFound = errors.New("recurso no encontrado")

// Store envuelve el pool de conexiones y expone las operaciones de datos.
type Store struct {
	pool *pgxpool.Pool
}

// New crea un Store sobre el pool dado.
func New(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// =========================================================================
// Páginas
// =========================================================================

// ListPages devuelve todas las páginas ordenadas por posición. El frontend
// arma el árbol en memoria a partir de parent_id (suelen ser pocas páginas).
func (s *Store) ListPages(ctx context.Context) ([]models.Page, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, parent_id, title, icon, position, created_at, updated_at
		FROM pages
		ORDER BY position ASC, created_at ASC`)
	if err != nil {
		return nil, fmt.Errorf("listando páginas: %w", err)
	}
	defer rows.Close()

	pages := make([]models.Page, 0)
	for rows.Next() {
		var p models.Page
		if err := rows.Scan(&p.ID, &p.ParentID, &p.Title, &p.Icon, &p.Position, &p.CreatedAt, &p.UpdatedAt); err != nil {
			return nil, fmt.Errorf("escaneando página: %w", err)
		}
		pages = append(pages, p)
	}
	return pages, rows.Err()
}

// GetPage obtiene una página por su ID.
func (s *Store) GetPage(ctx context.Context, id uuid.UUID) (models.Page, error) {
	var p models.Page
	err := s.pool.QueryRow(ctx, `
		SELECT id, parent_id, title, icon, position, created_at, updated_at
		FROM pages WHERE id = $1`, id).
		Scan(&p.ID, &p.ParentID, &p.Title, &p.Icon, &p.Position, &p.CreatedAt, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	if err != nil {
		return p, fmt.Errorf("obteniendo página: %w", err)
	}
	return p, nil
}

// CreatePage inserta una página, aplicando valores por defecto si faltan.
func (s *Store) CreatePage(ctx context.Context, in models.CreatePageInput) (models.Page, error) {
	title := "Sin título"
	if in.Title != nil {
		title = *in.Title
	}
	icon := "📄"
	if in.Icon != nil {
		icon = *in.Icon
	}
	var position float64
	if in.Position != nil {
		position = *in.Position
	}

	var p models.Page
	err := s.pool.QueryRow(ctx, `
		INSERT INTO pages (parent_id, title, icon, position)
		VALUES ($1, $2, $3, $4)
		RETURNING id, parent_id, title, icon, position, created_at, updated_at`,
		in.ParentID, title, icon, position).
		Scan(&p.ID, &p.ParentID, &p.Title, &p.Icon, &p.Position, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		return p, fmt.Errorf("creando página: %w", err)
	}
	return p, nil
}

// UpdatePage actualiza parcialmente una página usando COALESCE: cada parámetro
// nil deja el valor actual sin cambios.
func (s *Store) UpdatePage(ctx context.Context, id uuid.UUID, in models.UpdatePageInput) (models.Page, error) {
	var p models.Page
	err := s.pool.QueryRow(ctx, `
		UPDATE pages SET
			title     = COALESCE($2, title),
			icon      = COALESCE($3, icon),
			parent_id = CASE WHEN $4::boolean THEN $5 ELSE parent_id END,
			position  = COALESCE($6, position),
			updated_at = now()
		WHERE id = $1
		RETURNING id, parent_id, title, icon, position, created_at, updated_at`,
		id, in.Title, in.Icon, in.ParentID != nil, in.ParentID, in.Position).
		Scan(&p.ID, &p.ParentID, &p.Title, &p.Icon, &p.Position, &p.CreatedAt, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	if err != nil {
		return p, fmt.Errorf("actualizando página: %w", err)
	}
	return p, nil
}

// DeletePage elimina una página. Por la FK ON DELETE CASCADE, también se
// eliminan sus subpáginas y todos sus bloques.
func (s *Store) DeletePage(ctx context.Context, id uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM pages WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("eliminando página: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// =========================================================================
// Bloques
// =========================================================================

// ListBlocks devuelve los bloques de una página ordenados por posición.
func (s *Store) ListBlocks(ctx context.Context, pageID uuid.UUID) ([]models.Block, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, page_id, type, content, position, created_at, updated_at
		FROM blocks
		WHERE page_id = $1
		ORDER BY position ASC, created_at ASC`, pageID)
	if err != nil {
		return nil, fmt.Errorf("listando bloques: %w", err)
	}
	defer rows.Close()

	blocks := make([]models.Block, 0)
	for rows.Next() {
		var b models.Block
		if err := rows.Scan(&b.ID, &b.PageID, &b.Type, &b.Content, &b.Position, &b.CreatedAt, &b.UpdatedAt); err != nil {
			return nil, fmt.Errorf("escaneando bloque: %w", err)
		}
		blocks = append(blocks, b)
	}
	return blocks, rows.Err()
}

// ReplaceBlocks reemplaza atómicamente TODOS los bloques de una página por la
// lista recibida. Es la operación que usa el editor para autoguardar: simple,
// robusta y sin riesgo de estados intermedios gracias a la transacción.
func (s *Store) ReplaceBlocks(ctx context.Context, pageID uuid.UUID, blocks []models.CreateBlockInput) ([]models.Block, error) {
	// Verifica que la página exista antes de tocar nada.
	if _, err := s.GetPage(ctx, pageID); err != nil {
		return nil, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("iniciando transacción: %w", err)
	}
	// Rollback es no-op si ya se hizo Commit.
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM blocks WHERE page_id = $1`, pageID); err != nil {
		return nil, fmt.Errorf("limpiando bloques: %w", err)
	}

	result := make([]models.Block, 0, len(blocks))
	for i, in := range blocks {
		blockType := in.Type
		if blockType == "" {
			blockType = "paragraph"
		}
		// Posición explícita o, en su defecto, el índice del bloque.
		pos := float64(i)
		if in.Position != nil {
			pos = *in.Position
		}
		// Contenido vacío -> objeto JSON vacío válido.
		content := string(in.Content)
		if content == "" {
			content = "{}"
		}

		var b models.Block
		err := tx.QueryRow(ctx, `
			INSERT INTO blocks (page_id, type, content, position)
			VALUES ($1, $2, $3::jsonb, $4)
			RETURNING id, page_id, type, content, position, created_at, updated_at`,
			pageID, blockType, content, pos).
			Scan(&b.ID, &b.PageID, &b.Type, &b.Content, &b.Position, &b.CreatedAt, &b.UpdatedAt)
		if err != nil {
			return nil, fmt.Errorf("insertando bloque %d: %w", i, err)
		}
		result = append(result, b)
	}

	// Marca la página como modificada al cambiar su contenido.
	if _, err := tx.Exec(ctx, `UPDATE pages SET updated_at = now() WHERE id = $1`, pageID); err != nil {
		return nil, fmt.Errorf("actualizando timestamp de página: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("confirmando transacción: %w", err)
	}
	return result, nil
}
