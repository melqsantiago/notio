# =============================================================================
# Frontend Notio - build multi-stage
# Etapa 1: compila la SPA con Node.
# Etapa 2: la sirve con Nginx (ligero) y hace de proxy hacia la API.
# =============================================================================

# ---- Etapa de compilación ----
FROM node:22-alpine AS builder

WORKDIR /app

# Base de la API en producción: el proxy de Nginx (/api).
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

# Instala dependencias usando la caché de capas.
COPY package.json ./
RUN npm install

# Copia el código y compila.
COPY . .
RUN npm run build

# ---- Etapa de ejecución ----
FROM nginx:1.27-alpine

# Configuración personalizada (SPA + proxy /api).
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Artefactos estáticos generados por Vite.
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
