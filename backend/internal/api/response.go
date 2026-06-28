package api

import (
	"encoding/json"
	"log"
	"net/http"
)

// writeJSON serializa v como JSON con el código de estado dado.
func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if v == nil {
		return
	}
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("error serializando respuesta: %v", err)
	}
}

// writeError responde con un cuerpo JSON uniforme {"error": "..."}.
func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

// decodeJSON deserializa el cuerpo de la petición en dst, rechazando campos
// desconocidos para detectar errores del cliente temprano.
func decodeJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	return dec.Decode(dst)
}
