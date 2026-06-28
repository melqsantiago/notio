package api

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
)

// NewRouter construye el router con middlewares, CORS y todas las rutas.
func NewRouter(h *Handler, corsOrigins []string) http.Handler {
	r := chi.NewRouter()

	// Middlewares base: ID de petición, logging, recuperación de panics y timeout.
	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))

	// CORS: permite que el frontend (otro origen en dev) consuma la API.
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   corsOrigins,
		AllowedMethods:   []string{"GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Content-Type", "Authorization"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Route("/api", func(r chi.Router) {
		// Healthcheck para Docker / monitoreo.
		r.Get("/health", func(w http.ResponseWriter, _ *http.Request) {
			writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		})

		// Búsqueda de texto en páginas y bloques.
		r.Get("/search", h.Search)

		// Papelera (páginas eliminadas).
		r.Get("/trash", h.ListTrash)

		r.Route("/pages", func(r chi.Router) {
			r.Get("/", h.ListPages)
			r.Post("/", h.CreatePage)

			r.Route("/{id}", func(r chi.Router) {
				r.Get("/", h.GetPage)
				r.Patch("/", h.UpdatePage)
				r.Delete("/", h.DeletePage) // soft-delete (a la papelera)

				// Reparentado (mover la página dentro del árbol).
				r.Put("/move", h.MovePage)

				// Papelera: restaurar o eliminar definitivamente.
				r.Post("/restore", h.RestorePage)
				r.Delete("/purge", h.PurgePage)

				// Páginas que enlazan a esta (backlinks).
				r.Get("/backlinks", h.Backlinks)

				// Bloques anidados bajo su página.
				r.Get("/blocks", h.ListBlocks)
				r.Put("/blocks", h.ReplaceBlocks)
			})
		})
	})

	return r
}
