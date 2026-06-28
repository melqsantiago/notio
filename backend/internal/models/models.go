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
