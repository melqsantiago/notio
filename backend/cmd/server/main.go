// Comando server: punto de entrada del backend de Notio.
//
// Flujo de arranque:
//  1. Carga la configuración desde el entorno.
//  2. Conecta a PostgreSQL (con reintentos) y aplica migraciones.
//  3. Levanta el servidor HTTP.
//  4. Maneja apagado limpio (graceful shutdown) ante SIGINT/SIGTERM.
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"notio/internal/api"
	"notio/internal/config"
	"notio/internal/db"
	"notio/internal/store"
)

func main() {
	cfg := config.Load()

	// Subcomando "healthcheck": usado por el HEALTHCHECK de Docker. La imagen
	// distroless no tiene shell ni curl, así que el propio binario se consulta
	// a sí mismo y devuelve código de salida 0 (sano) o 1 (no sano).
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		runHealthcheck(cfg.HTTPAddr)
		return
	}

	// Contexto raíz para el arranque (conexión + migraciones).
	startupCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := db.Connect(startupCtx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("no se pudo conectar a la base de datos: %v", err)
	}
	defer pool.Close()
	log.Println("conexión a PostgreSQL establecida")

	if err := db.Migrate(startupCtx, pool); err != nil {
		log.Fatalf("error aplicando migraciones: %v", err)
	}
	log.Println("migraciones aplicadas")

	handler := api.NewHandler(store.New(pool))
	router := api.NewRouter(handler, cfg.CORSOrigins)

	srv := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	// Arranca el servidor en una goroutine para no bloquear el manejo de señales.
	go func() {
		log.Printf("servidor escuchando en %s", cfg.HTTPAddr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("error del servidor HTTP: %v", err)
		}
	}()

	// Espera señal de terminación.
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	log.Println("apagando servidor...")

	// Da hasta 10s a las peticiones en curso para terminar.
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("apagado forzado: %v", err)
	}
	log.Println("servidor detenido")
}

// runHealthcheck consulta el endpoint de salud local y termina el proceso con
// código 0 si responde 200, o 1 en cualquier otro caso.
func runHealthcheck(httpAddr string) {
	// httpAddr suele ser ":8080"; construimos la URL hacia localhost.
	host := strings.TrimPrefix(httpAddr, "0.0.0.0")
	if strings.HasPrefix(host, ":") {
		host = "127.0.0.1" + host
	}
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://" + host + "/api/health")
	if err != nil || resp.StatusCode != http.StatusOK {
		os.Exit(1)
	}
	_ = resp.Body.Close()
	os.Exit(0)
}
