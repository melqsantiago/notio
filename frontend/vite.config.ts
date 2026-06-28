import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Configuración de Vite.
// En desarrollo, /api se redirige (proxy) al backend Go en :8080, evitando
// problemas de CORS y permitiendo usar siempre rutas relativas en el cliente.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8380",
        changeOrigin: true,
      },
    },
  },
});
