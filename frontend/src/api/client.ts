// Cliente HTTP de la API de Bodos.
// Usa rutas relativas (/api): en dev las redirige el proxy de Vite, en
// producción las sirve Nginx hacia el backend.
import type { Block, BlockType, Page, BlockContent, SearchResult, TrashItem } from "../types";

// Base configurable en build (Docker) vía VITE_API_BASE_URL; por defecto "/api".
const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api";

// Wrapper genérico que centraliza serialización y manejo de errores.
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    ...options,
  });

  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* respuesta sin cuerpo JSON */
    }
    throw new Error(message);
  }

  // 204 No Content no trae cuerpo.
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ---- Páginas ----

export const api = {
  listPages: () => request<Page[]>("/pages/"),

  createPage: (input: { parentId?: string | null; title?: string; icon?: string }) =>
    request<Page>("/pages/", { method: "POST", body: JSON.stringify(input) }),

  updatePage: (
    id: string,
    input: Partial<{ title: string; icon: string; parentId: string | null; position: number }>,
  ) => request<Page>(`/pages/${id}/`, { method: "PATCH", body: JSON.stringify(input) }),

  // Soft-delete: envía la página (y sus subpáginas) a la papelera.
  deletePage: (id: string) => request<void>(`/pages/${id}/`, { method: "DELETE" }),

  // ---- Papelera ----

  getTrash: () => request<TrashItem[]>("/trash"),
  restorePage: (id: string) => request<void>(`/pages/${id}/restore`, { method: "POST" }),
  purgePage: (id: string) => request<void>(`/pages/${id}/purge`, { method: "DELETE" }),

  // Mueve una página bajo otro padre (parentId null = nivel superior).
  movePage: (id: string, parentId: string | null) =>
    request<Page>(`/pages/${id}/move`, { method: "PUT", body: JSON.stringify({ parentId }) }),

  // Páginas que enlazan a la página dada (backlinks).
  getBacklinks: (pageId: string) => request<SearchResult[]>(`/pages/${pageId}/backlinks`),

  // ---- Búsqueda ----

  search: (query: string) => request<SearchResult[]>(`/search?q=${encodeURIComponent(query)}`),

  // ---- Bloques ----

  getBlocks: (pageId: string) => request<Block[]>(`/pages/${pageId}/blocks`),

  // Reemplaza todos los bloques de una página (autoguardado del editor).
  saveBlocks: (pageId: string, blocks: { type: BlockType; content: BlockContent; position: number }[]) =>
    request<Block[]>(`/pages/${pageId}/blocks`, {
      method: "PUT",
      body: JSON.stringify({ blocks }),
    }),
};
