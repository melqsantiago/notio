// Package api contiene los handlers HTTP y el enrutado de la API REST.
package api

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"bodos/internal/models"
	"bodos/internal/store"
)

// Handler agrupa las dependencias de los endpoints (por ahora, el store).
type Handler struct {
	store *store.Store
}

// NewHandler crea un Handler con sus dependencias.
func NewHandler(s *store.Store) *Handler {
	return &Handler{store: s}
}

// parseID extrae y valida un UUID de la ruta.
func parseID(r *http.Request, key string) (uuid.UUID, error) {
	return uuid.Parse(chi.URLParam(r, key))
}

// ---- Páginas ----

func (h *Handler) ListPages(w http.ResponseWriter, r *http.Request) {
	pages, err := h.store.ListPages(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, pages)
}

func (h *Handler) CreatePage(w http.ResponseWriter, r *http.Request) {
	var in models.CreatePageInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "cuerpo JSON inválido: "+err.Error())
		return
	}
	page, err := h.store.CreatePage(r.Context(), in)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, page)
}

func (h *Handler) GetPage(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	page, err := h.store.GetPage(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "página no encontrada")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (h *Handler) UpdatePage(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	var in models.UpdatePageInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "cuerpo JSON inválido: "+err.Error())
		return
	}
	page, err := h.store.UpdatePage(r.Context(), id, in)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "página no encontrada")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, page)
}

// DeletePage envía una página a la papelera (soft-delete).
func (h *Handler) DeletePage(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	err = h.store.SoftDeletePage(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "página no encontrada")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusNoContent, nil)
}

// ListTrash devuelve las páginas en la papelera.
func (h *Handler) ListTrash(w http.ResponseWriter, r *http.Request) {
	items, err := h.store.ListTrash(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, items)
}

// RestorePage restaura una página (y su subárbol) desde la papelera.
func (h *Handler) RestorePage(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	err = h.store.RestorePage(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "página no encontrada")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusNoContent, nil)
}

// PurgePage elimina definitivamente una página de la papelera.
func (h *Handler) PurgePage(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	err = h.store.PurgePage(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "página no encontrada")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusNoContent, nil)
}

// Search busca páginas por título o por el texto de sus bloques (?q=término).
func (h *Handler) Search(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if query == "" {
		writeJSON(w, http.StatusOK, []models.SearchResult{})
		return
	}
	results, err := h.store.Search(r.Context(), query)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, results)
}

// Backlinks devuelve las páginas que enlazan a la página dada.
func (h *Handler) Backlinks(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	results, err := h.store.Backlinks(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, results)
}

// MovePage cambia el padre de una página (reparentado).
func (h *Handler) MovePage(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	var in models.MovePageInput
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "cuerpo JSON inválido: "+err.Error())
		return
	}
	page, err := h.store.MovePage(r.Context(), id, in.ParentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "página no encontrada")
		return
	}
	if errors.Is(err, store.ErrInvalidMove) {
		writeError(w, http.StatusBadRequest, "no se puede mover una página dentro de sí misma o de una subpágina")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, page)
}

// ---- Bloques ----

func (h *Handler) ListBlocks(w http.ResponseWriter, r *http.Request) {
	pageID, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	blocks, err := h.store.ListBlocks(r.Context(), pageID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, blocks)
}

// ReplaceBlocks reemplaza todos los bloques de una página (autoguardado del editor).
func (h *Handler) ReplaceBlocks(w http.ResponseWriter, r *http.Request) {
	pageID, err := parseID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "id inválido")
		return
	}
	var in struct {
		Blocks []models.CreateBlockInput `json:"blocks"`
	}
	if err := decodeJSON(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "cuerpo JSON inválido: "+err.Error())
		return
	}
	blocks, err := h.store.ReplaceBlocks(r.Context(), pageID, in.Blocks)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "página no encontrada")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, blocks)
}
