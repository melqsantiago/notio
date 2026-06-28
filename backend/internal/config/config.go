// Package config carga la configuración de la aplicación desde variables de
// entorno, aplicando valores por defecto razonables para desarrollo local.
package config

import (
	"os"
	"strings"
)

// Config agrupa todos los parámetros de arranque del servicio.
type Config struct {
	DatabaseURL string   // DSN de PostgreSQL
	HTTPAddr    string   // Dirección de escucha del servidor HTTP (ej. ":8080")
	CORSOrigins []string // Orígenes permitidos para peticiones cross-origin
}

// Load construye la configuración a partir del entorno. Nunca falla: usa
// valores por defecto pensados para `docker compose` en local.
func Load() Config {
	return Config{
		DatabaseURL: getEnv("DATABASE_URL", "postgres://notio:notio_dev_password@localhost:5432/notio?sslmode=disable"),
		HTTPAddr:    getEnv("HTTP_ADDR", ":8080"),
		CORSOrigins: splitAndTrim(getEnv("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173")),
	}
}

// getEnv devuelve el valor de la variable de entorno o el fallback indicado.
func getEnv(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

// splitAndTrim parte una cadena separada por comas y limpia espacios,
// descartando elementos vacíos.
func splitAndTrim(s string) []string {
	parts := strings.Split(s, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
