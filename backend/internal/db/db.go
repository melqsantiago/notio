// Package db gestiona la conexión a PostgreSQL y la ejecución de migraciones.
package db

import (
	"context"
	"embed"
	"fmt"
	"sort"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// migrationFiles incrusta los .sql en el binario para no depender de rutas
// externas en tiempo de ejecución (importante dentro de contenedores).
//
//go:embed migrations/*.sql
var migrationFiles embed.FS

// Connect abre un pool de conexiones y verifica conectividad con un ping.
// Reintenta durante unos segundos porque, en `docker compose`, el backend
// puede arrancar justo cuando Postgres aún acepta conexiones.
func Connect(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("DSN inválido: %w", err)
	}
	cfg.MaxConns = 10
	cfg.MaxConnLifetime = time.Hour

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("creando pool: %w", err)
	}

	// Reintento de ping (hasta ~15s) para tolerar el arranque de Postgres.
	var pingErr error
	for i := 0; i < 15; i++ {
		if pingErr = pool.Ping(ctx); pingErr == nil {
			return pool, nil
		}
		time.Sleep(time.Second)
	}
	pool.Close()
	return nil, fmt.Errorf("sin respuesta de la base de datos: %w", pingErr)
}

// Migrate ejecuta en orden alfabético todos los scripts SQL embebidos.
// Los scripts deben ser idempotentes (IF NOT EXISTS) para poder correr
// en cada arranque sin un sistema de versiones de migración aún.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	entries, err := migrationFiles.ReadDir("migrations")
	if err != nil {
		return fmt.Errorf("leyendo migraciones: %w", err)
	}

	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if !e.IsDir() {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)

	for _, name := range names {
		sqlBytes, err := migrationFiles.ReadFile("migrations/" + name)
		if err != nil {
			return fmt.Errorf("leyendo %s: %w", name, err)
		}
		if _, err := pool.Exec(ctx, string(sqlBytes)); err != nil {
			return fmt.Errorf("aplicando %s: %w", name, err)
		}
	}
	return nil
}
