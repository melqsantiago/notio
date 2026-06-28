import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Page, SearchResult } from "../types";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  pages: Page[];
  onSelectPage: (id: string) => void;
  onCreatePage: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

// Acción ejecutable mostrada en el palette.
interface ActionItem {
  kind: "action";
  id: string;
  label: string;
  icon: string;
  run: () => void;
}

// Página navegable mostrada en el palette.
interface PageItem {
  kind: "page";
  id: string;
  title: string;
  icon: string;
  snippet?: string;
}

type PaletteItem = ActionItem | PageItem;

// Paleta de comandos (Ctrl/Cmd+K): buscar páginas y ejecutar acciones rápidas
// completamente con el teclado.
export function CommandPalette({
  open,
  onClose,
  pages,
  onSelectPage,
  onCreatePage,
  theme,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Al abrir: limpia estado y enfoca el input.
  useEffect(() => {
    if (open) {
      setQuery("");
      setResults([]);
      setHighlight(0);
      // Enfoca tras el render.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // Búsqueda en el servidor (texto de bloques), con debounce.
  useEffect(() => {
    const q = query.trim();
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!q) {
      setResults([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      try {
        setResults(await api.search(q));
      } catch {
        setResults([]);
      }
    }, 200);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query]);

  // Acciones disponibles (filtradas por el texto escrito).
  const actions = useMemo<ActionItem[]>(() => {
    const all: ActionItem[] = [
      {
        kind: "action",
        id: "new-page",
        label: "Nueva página",
        icon: "➕",
        run: () => {
          onCreatePage();
          onClose();
        },
      },
      {
        kind: "action",
        id: "toggle-theme",
        label: theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro",
        icon: "🌓",
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((a) => a.label.toLowerCase().includes(q));
  }, [query, theme, onCreatePage, onToggleTheme, onClose]);

  // Lista de páginas: recientes si no hay texto; coincidencias si lo hay.
  // Combina coincidencias locales por título (instantáneas) con los resultados
  // del servidor (que incluyen el texto de los bloques), sin duplicar.
  const pageItems = useMemo<PageItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [...pages]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 12)
        .map((p) => ({ kind: "page", id: p.id, title: p.title, icon: p.icon }));
    }
    const seen = new Set<string>();
    const items: PageItem[] = [];
    // Coincidencias locales por título (respuesta inmediata).
    for (const p of pages) {
      if (p.title.toLowerCase().includes(q)) {
        seen.add(p.id);
        items.push({ kind: "page", id: p.id, title: p.title, icon: p.icon });
      }
    }
    // Resultados del servidor (título + contenido de bloques).
    for (const r of results) {
      if (seen.has(r.pageId)) continue;
      seen.add(r.pageId);
      items.push({ kind: "page", id: r.pageId, title: r.title, icon: r.icon, snippet: r.snippet });
    }
    return items;
  }, [query, pages, results]);

  // Lista plana navegable: acciones primero, luego páginas.
  const items = useMemo<PaletteItem[]>(() => [...actions, ...pageItems], [actions, pageItems]);

  // Mantiene el índice resaltado dentro de rango al cambiar la lista.
  useEffect(() => {
    setHighlight((h) => Math.min(h, Math.max(0, items.length - 1)));
  }, [items.length]);

  if (!open) return null;

  const runItem = (item: PaletteItem) => {
    if (item.kind === "action") {
      item.run();
    } else {
      onSelectPage(item.id);
      onClose();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = items[highlight];
      if (item) runItem(item);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div className="palette-overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette__input"
          placeholder="Buscar páginas o ejecutar una acción…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
          }}
          onKeyDown={onKeyDown}
        />

        <div className="palette__list">
          {items.length === 0 ? (
            <div className="palette__empty">Sin resultados</div>
          ) : (
            <>
              {actions.length > 0 && <div className="palette__section">Acciones</div>}
              {items.map((item, i) => (
                <div
                  key={`${item.kind}-${item.id}`}
                  className={`palette__item ${i === highlight ? "palette__item--active" : ""}`}
                  onMouseEnter={() => setHighlight(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runItem(item);
                  }}
                >
                  <span className="palette__icon">{item.icon}</span>
                  <span className="palette__text">
                    <span className="palette__label">
                      {item.kind === "page" ? item.title || "Sin título" : item.label}
                    </span>
                    {item.kind === "page" && item.snippet && (
                      <span className="palette__snippet">{item.snippet}</span>
                    )}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="palette__footer">
          <span>↑↓ navegar</span>
          <span>↵ abrir</span>
          <span>esc cerrar</span>
        </div>
      </div>
    </div>
  );
}
