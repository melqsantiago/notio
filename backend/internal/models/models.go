// Package models define las estructuras de dominio que se serializan a JSON
// en la API y se mapean desde/hacia la base de datos.
package models

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Page representa una página dentro del árbol del workspace.
type Page struct {
	ID        uuid.UUID  `json:"id"`
	ParentID  *uuid.UUID `json:"parentId"` // null = página raíz
	Title     string     `json:"title"`
	Icon      string     `json:"icon"`
	Position  float64    `json:"position"`
	CreatedAt time.Time  `json:"createdAt"`
	UpdatedAt time.Time  `json:"updatedAt"`
}

// Block representa un bloque de contenido dentro de una página.
// Content es JSON crudo para soportar distintos tipos de bloque sin acoplar
// el modelo a una forma fija (ej. {"text":"..."} o {"text":"...","checked":true}).
type Block struct {
	ID        uuid.UUID       `json:"id"`
	PageID    uuid.UUID       `json:"pageId"`
	Type      string          `json:"type"`
	Content   json.RawMessage `json:"content"`
	Position  float64         `json:"position"`
	CreatedAt time.Time       `json:"createdAt"`
	UpdatedAt time.Time       `json:"updatedAt"`
}

// ---- DTOs de entrada (peticiones) ----

// CreatePageInput son los datos para crear una página. Todos opcionales.
type CreatePageInput struct {
	ParentID *uuid.UUID `json:"parentId"`
	Title    *string    `json:"title"`
	Icon     *string    `json:"icon"`
	Position *float64   `json:"position"`
}

// UpdatePageInput permite actualizar parcialmente una página (campos nil = sin cambio).
type UpdatePageInput struct {
	Title    *string    `json:"title"`
	Icon     *string    `json:"icon"`
	ParentID *uuid.UUID `json:"parentId"`
	Position *float64   `json:"position"`
}

// SearchResult es una página que coincide con una búsqueda, con un fragmento
// de texto del bloque coincidente (si lo hay) como vista previa.
type SearchResult struct {
	PageID  uuid.UUID `json:"pageId"`
	Title   string    `json:"title"`
	Icon    string    `json:"icon"`
	Snippet string    `json:"snippet"`
}

// TrashItem es una página eliminada (en la papelera), raíz de su subárbol borrado.
type TrashItem struct {
	ID        uuid.UUID `json:"id"`
	Title     string    `json:"title"`
	Icon      string    `json:"icon"`
	DeletedAt time.Time `json:"deletedAt"`
}

// MovePageInput indica el nuevo padre de una página (nil = nivel superior/raíz).
type MovePageInput struct {
	ParentID *uuid.UUID `json:"parentId"`
}

// CreateBlockInput son los datos para crear un bloque dentro de una página.
type CreateBlockInput struct {
	Type     string          `json:"type"`
	Content  json.RawMessage `json:"content"`
	Position *float64        `json:"position"`
}

// UpdateBlockInput permite actualizar parcialmente un bloque.
type UpdateBlockInput struct {
	Type     *string         `json:"type"`
	Content  json.RawMessage `json:"content"`
	Position *float64        `json:"position"`
}
