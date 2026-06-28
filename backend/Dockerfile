# =============================================================================
# Backend Notio - build multi-stage
# Etapa 1: compila un binario estático con Go.
# Etapa 2: lo ejecuta sobre una imagen mínima (distroless) por seguridad/tamaño.
# =============================================================================

# ---- Etapa de compilación ----
FROM golang:1.23-alpine AS builder

WORKDIR /app

# Copia los manifiestos primero para aprovechar la caché de capas de Docker.
COPY go.mod ./

# Copia el resto del código.
COPY . .

# Resuelve dependencias (genera go.sum) y compila.
# CGO_ENABLED=0 produce un binario estático apto para distroless/scratch.
RUN go mod tidy && \
    CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /notio-server ./cmd/server

# ---- Etapa de ejecución ----
FROM gcr.io/distroless/static-debian12:nonroot

# Ejecuta como usuario sin privilegios (incluido en la imagen 'nonroot').
USER nonroot:nonroot

COPY --from=builder /notio-server /notio-server

EXPOSE 8080

ENTRYPOINT ["/notio-server"]
