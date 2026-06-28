// Package store concentra todo el acceso a datos (patrón Repository).
// Aísla la lógica SQL del resto de la aplicación, facilitando pruebas y cambios.
package store

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"bodos/internal/models"
)

// ErrNotFound se devuelve cuando un recurso solicitado no existe.
var ErrNotFound = errors.New("recurso no encontrado")

// ErrInvalidMove se devuelve al intentar mover una página dentro de sí misma
// o de una de sus descendientes (crearía un ciclo en el árbol).
var ErrInvalidMove = errors.New("movimiento inválido: crearía un ciclo")

// tagRe elimina etiquetas HTML para generar fragmentos de texto legibles.
var tagRe = regexp.MustCompile(`<[^>]*>`)

// escapeLike escapa los comodines de LIKE para tratar la entrada como literal.
func escapeLike(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

// snippet limpia el HTML y recorta el texto para una vista previa.
func snippet(s string) string {
	s = tagRe.ReplaceAllString(s, "")
	s = strings.TrimSpace(strings.Join(strings.Fields(s), " "))
	const max = 160
	if len(s) > max {
		s = s[:max] + "…"
	}
	return s
}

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
		WHERE deleted_at IS NULL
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

// SoftDeletePage envía una página a la papelera marcando deleted_at, incluyendo
// todo su subárbol de subpáginas (se restauran/eliminan juntas).
func (s *Store) SoftDeletePage(ctx context.Context, id uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `
		WITH RECURSIVE descendants AS (
			SELECT id FROM pages WHERE id = $1
			UNION ALL
			SELECT p.id FROM pages p JOIN descendants d ON p.parent_id = d.id
		)
		UPDATE pages SET deleted_at = now(), updated_at = now()
		WHERE id IN (SELECT id FROM descendants) AND deleted_at IS NULL`, id)
	if err != nil {
		return fmt.Errorf("enviando a papelera: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// PurgePage elimina una página de forma definitiva. Por la FK ON DELETE CASCADE
// también se eliminan sus subpáginas y todos sus bloques.
func (s *Store) PurgePage(ctx context.Context, id uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM pages WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("eliminando página: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// RestorePage saca de la papelera una página y todo su subárbol. Si su padre
// sigue eliminado, la página se mueve a nivel superior para no quedar huérfana.
func (s *Store) RestorePage(ctx context.Context, id uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("iniciando transacción: %w", err)
	}
	defer tx.Rollback(ctx)

	tag, err := tx.Exec(ctx, `
		WITH RECURSIVE descendants AS (
			SELECT id FROM pages WHERE id = $1
			UNION ALL
			SELECT p.id FROM pages p JOIN descendants d ON p.parent_id = d.id
		)
		UPDATE pages SET deleted_at = NULL, updated_at = now()
		WHERE id IN (SELECT id FROM descendants)`, id)
	if err != nil {
		return fmt.Errorf("restaurando: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}

	// Si el padre sigue en la papelera, evita dejar la página huérfana.
	if _, err := tx.Exec(ctx, `
		UPDATE pages SET parent_id = NULL
		WHERE id = $1
		  AND parent_id IN (SELECT id FROM pages WHERE deleted_at IS NOT NULL)`, id); err != nil {
		return fmt.Errorf("reubicando página restaurada: %w", err)
	}

	return tx.Commit(ctx)
}

// ListTrash devuelve las páginas en la papelera, solo las raíces de cada
// subárbol eliminado (las subpáginas se gestionan junto a su raíz).
func (s *Store) ListTrash(ctx context.Context) ([]models.TrashItem, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, title, icon, deleted_at
		FROM pages
		WHERE deleted_at IS NOT NULL
		  AND (parent_id IS NULL
		       OR parent_id NOT IN (SELECT id FROM pages WHERE deleted_at IS NOT NULL))
		ORDER BY deleted_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("listando papelera: %w", err)
	}
	defer rows.Close()

	items := make([]models.TrashItem, 0)
	for rows.Next() {
		var t models.TrashItem
		if err := rows.Scan(&t.ID, &t.Title, &t.Icon, &t.DeletedAt); err != nil {
			return nil, fmt.Errorf("escaneando papelera: %w", err)
		}
		items = append(items, t)
	}
	return items, rows.Err()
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

// =========================================================================
// Búsqueda
// =========================================================================

// Search devuelve las páginas cuyo título o el texto de alguno de sus bloques
// contiene el término (subcadena, insensible a mayúsculas). Para cada página
// incluye un fragmento del primer bloque coincidente como vista previa.
func (s *Store) Search(ctx context.Context, query string) ([]models.SearchResult, error) {
	term := escapeLike(query)
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.title, p.icon, COALESCE(b.snippet, '')
		FROM pages p
		LEFT JOIN LATERAL (
			SELECT content->>'text' AS snippet
			FROM blocks
			WHERE blocks.page_id = p.id
			  AND content->>'text' ILIKE '%' || $1 || '%' ESCAPE '\'
			ORDER BY position ASC
			LIMIT 1
		) b ON true
		WHERE p.deleted_at IS NULL
		  AND (p.title ILIKE '%' || $1 || '%' ESCAPE '\' OR b.snippet IS NOT NULL)
		ORDER BY p.updated_at DESC
		LIMIT 50`, term)
	if err != nil {
		return nil, fmt.Errorf("buscando: %w", err)
	}
	defer rows.Close()

	results := make([]models.SearchResult, 0)
	for rows.Next() {
		var r models.SearchResult
		var raw string
		if err := rows.Scan(&r.PageID, &r.Title, &r.Icon, &raw); err != nil {
			return nil, fmt.Errorf("escaneando resultado: %w", err)
		}
		r.Snippet = snippet(raw)
		results = append(results, r)
	}
	return results, rows.Err()
}

// Backlinks devuelve las páginas que enlazan a la página dada (es decir, que
// tienen algún bloque con un wiki-link <a data-page="<id>">). Para cada una
// incluye un fragmento del primer bloque coincidente como vista previa.
func (s *Store) Backlinks(ctx context.Context, pageID uuid.UUID) ([]models.SearchResult, error) {
	// Patrón literal: el marcador del enlace interno contiene el id de la página.
	pattern := `%data-page="` + pageID.String() + `"%`
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.title, p.icon, COALESCE(b.snippet, '')
		FROM pages p
		JOIN LATERAL (
			SELECT content->>'text' AS snippet
			FROM blocks
			WHERE blocks.page_id = p.id AND content->>'text' LIKE $1
			ORDER BY position ASC
			LIMIT 1
		) b ON true
		WHERE p.id <> $2 AND p.deleted_at IS NULL
		ORDER BY p.updated_at DESC
		LIMIT 100`, pattern, pageID)
	if err != nil {
		return nil, fmt.Errorf("buscando backlinks: %w", err)
	}
	defer rows.Close()

	results := make([]models.SearchResult, 0)
	for rows.Next() {
		var r models.SearchResult
		var raw string
		if err := rows.Scan(&r.PageID, &r.Title, &r.Icon, &raw); err != nil {
			return nil, fmt.Errorf("escaneando backlink: %w", err)
		}
		r.Snippet = snippet(raw)
		results = append(results, r)
	}
	return results, rows.Err()
}

// =========================================================================
// Mover páginas (reparentado)
// =========================================================================

// MovePage cambia el padre de una página (parentID nil = nivel superior).
// Rechaza mover una página dentro de sí misma o de una descendiente para no
// crear ciclos. La página movida se coloca al final de sus nuevos hermanos.
func (s *Store) MovePage(ctx context.Context, id uuid.UUID, parentID *uuid.UUID) (models.Page, error) {
	if parentID != nil {
		if *parentID == id {
			return models.Page{}, ErrInvalidMove
		}
		// ¿El nuevo padre es descendiente de la página que se mueve?
		var cycle bool
		err := s.pool.QueryRow(ctx, `
			WITH RECURSIVE ancestors AS (
				SELECT id, parent_id FROM pages WHERE id = $1
				UNION ALL
				SELECT p.id, p.parent_id FROM pages p
				JOIN ancestors a ON p.id = a.parent_id
			)
			SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = $2)`, *parentID, id).Scan(&cycle)
		if err != nil {
			return models.Page{}, fmt.Errorf("verificando ciclo: %w", err)
		}
		if cycle {
			return models.Page{}, ErrInvalidMove
		}
	}

	var p models.Page
	err := s.pool.QueryRow(ctx, `
		UPDATE pages SET
			parent_id = $2,
			position = COALESCE(
				(SELECT max(position) + 1 FROM pages
				 WHERE parent_id IS NOT DISTINCT FROM $2 AND id <> $1),
				0),
			updated_at = now()
		WHERE id = $1
		RETURNING id, parent_id, title, icon, position, created_at, updated_at`,
		id, parentID).
		Scan(&p.ID, &p.ParentID, &p.Title, &p.Icon, &p.Position, &p.CreatedAt, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	if err != nil {
		return p, fmt.Errorf("moviendo página: %w", err)
	}
	return p, nil
}
