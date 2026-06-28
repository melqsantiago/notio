import { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import type { Page } from "./types";
import { Sidebar } from "./components/Sidebar";
import { Editor } from "./components/Editor";
import { CommandPalette } from "./components/CommandPalette";

type Theme = "light" | "dark";

// Tema inicial: preferencia guardada o, en su defecto, la del sistema operativo.
function initialTheme(): Theme {
  const saved = localStorage.getItem("bodos-theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Componente raíz: gestiona la lista de páginas y cuál está seleccionada.
export function App() {
  const [pages, setPages] = useState<Page[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Aplica el tema al <html> y lo persiste.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("bodos-theme", theme);
  }, [theme]);

  // Atajo global Ctrl/Cmd+K para abrir/cerrar la paleta de comandos.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  // Carga inicial de páginas.
  const refreshPages = useCallback(async () => {
    try {
      const data = await api.listPages();
      setPages(data);
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cargando páginas");
      return [];
    }
  }, []);

  useEffect(() => {
    (async () => {
      const data = await refreshPages();
      // Selecciona la primera página disponible al arrancar.
      if (data.length > 0) setSelectedId((cur) => cur ?? data[0].id);
      setLoading(false);
    })();
  }, [refreshPages]);

  // Crea una página (raíz o subpágina) y la selecciona.
  const handleCreatePage = useCallback(
    async (parentId: string | null) => {
      try {
        const page = await api.createPage({ parentId });
        await refreshPages();
        setSelectedId(page.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error creando página");
      }
    },
    [refreshPages],
  );

  // Elimina una página (y sus hijos por cascada en la BD).
  const handleDeletePage = useCallback(
    async (id: string) => {
      try {
        await api.deletePage(id);
        const data = await refreshPages();
        if (selectedId === id) {
          setSelectedId(data.length > 0 ? data[0].id : null);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error eliminando página");
      }
    },
    [refreshPages, selectedId],
  );

  // Restaura una página desde la papelera (reaparece en el árbol).
  const handleRestorePage = useCallback(
    async (id: string) => {
      try {
        await api.restorePage(id);
        await refreshPages();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error restaurando página");
      }
    },
    [refreshPages],
  );

  // Elimina definitivamente una página de la papelera.
  const handlePurgePage = useCallback(async (id: string) => {
    try {
      await api.purgePage(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error eliminando página");
    }
  }, []);

  // Mueve una página bajo otro padre (o a nivel superior si parentId es null).
  const handleMovePage = useCallback(
    async (id: string, parentId: string | null) => {
      try {
        await api.movePage(id, parentId);
        await refreshPages();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error moviendo página");
      }
    },
    [refreshPages],
  );

  // Actualiza título/icono de una página en memoria y persiste el cambio.
  const handlePageMetaChange = useCallback(
    async (id: string, patch: { title?: string; icon?: string }) => {
      // Optimista: refleja el cambio de inmediato en la UI.
      setPages((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
      try {
        await api.updatePage(id, patch);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error actualizando página");
      }
    },
    [],
  );

  const selectedPage = pages.find((p) => p.id === selectedId) ?? null;

  return (
    <div className="app">
      <Sidebar
        pages={pages}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onCreate={handleCreatePage}
        onDelete={handleDeletePage}
        onMove={handleMovePage}
        onRestore={handleRestorePage}
        onPurge={handlePurgePage}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main className="main">
        {error && (
          <div className="banner banner--error" onClick={() => setError(null)}>
            {error} <span className="banner__close">×</span>
          </div>
        )}

        {loading ? (
          <div className="empty">Cargando…</div>
        ) : selectedPage ? (
          <Editor
            key={selectedPage.id}
            page={selectedPage}
            pages={pages}
            onMetaChange={handlePageMetaChange}
            onNavigate={setSelectedId}
          />
        ) : (
          <div className="empty">
            <h2>Bienvenido a Bodos 👋</h2>
            <p>Crea tu primera página desde la barra lateral.</p>
            <button className="btn" onClick={() => handleCreatePage(null)}>
              + Nueva página
            </button>
          </div>
        )}
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        pages={pages}
        onSelectPage={setSelectedId}
        onCreatePage={() => handleCreatePage(null)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    </div>
  );
}
