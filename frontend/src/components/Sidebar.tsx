import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Page, SearchResult, TrashItem } from "../types";

interface SidebarProps {
  pages: Page[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: (parentId: string | null) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, parentId: string | null) => void;
  onRestore: (id: string) => Promise<void>;
  onPurge: (id: string) => Promise<void>;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

// Nodo del árbol: una página con sus hijas ya anidadas.
interface TreeNode extends Page {
  children: TreeNode[];
}

// Construye el árbol jerárquico a partir de la lista plana de páginas.
function buildTree(pages: Page[]): TreeNode[] {
  const byId = new Map<string, TreeNode>();
  pages.forEach((p) => byId.set(p.id, { ...p, children: [] }));

  const roots: TreeNode[] = [];
  byId.forEach((node) => {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

// Conjunto de IDs descendientes de `rootId` (para evitar mover una página
// dentro de su propio subárbol, lo que crearía un ciclo).
function descendantsOf(pages: Page[], rootId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  pages.forEach((p) => {
    if (p.parentId) {
      const arr = childrenByParent.get(p.parentId) ?? [];
      arr.push(p.id);
      childrenByParent.set(p.parentId, arr);
    }
  });
  const result = new Set<string>();
  const stack = [...(childrenByParent.get(rootId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (result.has(id)) continue;
    result.add(id);
    stack.push(...(childrenByParent.get(id) ?? []));
  }
  return result;
}

export function Sidebar({
  pages,
  selectedId,
  onSelect,
  onCreate,
  onDelete,
  onMove,
  onRestore,
  onPurge,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const tree = useMemo(() => buildTree(pages), [pages]);

  // ---- Papelera ----
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);

  const loadTrash = useCallback(async () => {
    try {
      setTrashItems(await api.getTrash());
    } catch {
      setTrashItems([]);
    }
  }, []);

  // Carga la papelera al abrirla (y la recarga cuando cambian las páginas).
  useEffect(() => {
    if (trashOpen) loadTrash();
  }, [trashOpen, loadTrash, pages]);

  // ---- Búsqueda ----
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    }, 250);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query]);

  // ---- Drag & drop para mover páginas ----
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null); // página resaltada como destino
  const [rootOver, setRootOver] = useState(false);

  // IDs no válidos como destino del arrastre actual (la propia página y su subárbol).
  const invalidTargets = useMemo(
    () => (dragId ? new Set([dragId, ...descendantsOf(pages, dragId)]) : new Set<string>()),
    [dragId, pages],
  );

  const handleRowDrop = (targetId: string) => {
    if (dragId && !invalidTargets.has(targetId)) onMove(dragId, targetId);
    setDragId(null);
    setDropId(null);
  };

  const handleRootDrop = () => {
    if (dragId) onMove(dragId, null);
    setDragId(null);
    setDropId(null);
    setRootOver(false);
  };

  const searching = query.trim().length > 0;

  return (
    <aside className="sidebar">
      <div className="sidebar__header">
        <span className="sidebar__brand">⬛ Bodos</span>
        <button
          className="sidebar__theme"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        >
          {theme === "dark" ? "☀️" : "🌙"}
        </button>
      </div>

      <div className="sidebar__search">
        <input
          type="search"
          placeholder="🔍 Buscar…  (Ctrl K)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {searching ? (
        // ---- Resultados de búsqueda ----
        <div className="sidebar__results">
          {results.length === 0 ? (
            <p className="sidebar__empty">Sin resultados</p>
          ) : (
            results.map((res) => (
              <div
                key={res.pageId}
                className="search-result"
                onClick={() => {
                  onSelect(res.pageId);
                  setQuery("");
                }}
              >
                <div className="search-result__title">
                  <span>{res.icon}</span> {res.title || "Sin título"}
                </div>
                {res.snippet && <div className="search-result__snippet">{res.snippet}</div>}
              </div>
            ))
          )}
        </div>
      ) : trashOpen ? (
        // ---- Papelera ----
        <div className="sidebar__results">
          {trashItems.length === 0 ? (
            <p className="sidebar__empty">La papelera está vacía</p>
          ) : (
            trashItems.map((item) => (
              <div key={item.id} className="trash-item">
                <span className="trash-item__title">
                  {item.icon} {item.title || "Sin título"}
                </span>
                <span className="trash-item__actions">
                  <button
                    title="Restaurar"
                    onClick={async () => {
                      await onRestore(item.id);
                      loadTrash();
                    }}
                  >
                    ↩
                  </button>
                  <button
                    title="Eliminar definitivamente"
                    onClick={async () => {
                      if (confirm(`¿Eliminar definitivamente "${item.title || "Sin título"}"? Esta acción no se puede deshacer.`)) {
                        await onPurge(item.id);
                        loadTrash();
                      }
                    }}
                  >
                    ✕
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      ) : (
        // ---- Árbol de páginas (con drag & drop) ----
        <nav
          className={`sidebar__tree ${rootOver ? "sidebar__tree--rootover" : ""}`}
          onDragOver={(e) => {
            if (dragId) {
              e.preventDefault();
              setRootOver(true);
            }
          }}
          onDragLeave={() => setRootOver(false)}
          onDrop={handleRootDrop}
        >
          {tree.length === 0 ? (
            <p className="sidebar__empty">Sin páginas aún</p>
          ) : (
            tree.map((node) => (
              <TreeItem
                key={node.id}
                node={node}
                depth={0}
                selectedId={selectedId}
                dropId={dropId}
                invalidTargets={invalidTargets}
                onSelect={onSelect}
                onCreate={onCreate}
                onDelete={onDelete}
                onDragStartItem={(id) => setDragId(id)}
                onDragOverItem={(id) => setDropId(id)}
                onDropItem={handleRowDrop}
                onDragEndItem={() => {
                  setDragId(null);
                  setDropId(null);
                }}
              />
            ))
          )}
        </nav>
      )}

      <div className="sidebar__footer">
        <button className="sidebar__add" onClick={() => onCreate(null)}>
          + Nueva página
        </button>
        <button
          className={`sidebar__trash-toggle ${trashOpen ? "sidebar__trash-toggle--active" : ""}`}
          onClick={() => setTrashOpen((o) => !o)}
          title="Papelera"
        >
          🗑 Papelera
        </button>
      </div>
    </aside>
  );
}

interface TreeItemProps {
  node: TreeNode;
  depth: number;
  selectedId: string | null;
  dropId: string | null;
  invalidTargets: Set<string>;
  onSelect: (id: string) => void;
  onCreate: (parentId: string | null) => void;
  onDelete: (id: string) => void;
  onDragStartItem: (id: string) => void;
  onDragOverItem: (id: string) => void;
  onDropItem: (id: string) => void;
  onDragEndItem: () => void;
}

// Elemento recursivo del árbol de páginas.
function TreeItem({
  node,
  depth,
  selectedId,
  dropId,
  invalidTargets,
  onSelect,
  onCreate,
  onDelete,
  onDragStartItem,
  onDragOverItem,
  onDropItem,
  onDragEndItem,
}: TreeItemProps) {
  const isSelected = node.id === selectedId;
  const isDropTarget = dropId === node.id && !invalidTargets.has(node.id);

  return (
    <div className="tree-item">
      <div
        className={`tree-item__row ${isSelected ? "tree-item__row--active" : ""} ${
          isDropTarget ? "tree-item__row--drop" : ""
        }`}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        draggable
        onClick={() => onSelect(node.id)}
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", node.id);
          onDragStartItem(node.id);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDragOverItem(node.id);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDropItem(node.id);
        }}
        onDragEnd={onDragEndItem}
      >
        <span className="tree-item__icon">{node.icon}</span>
        <span className="tree-item__title">{node.title || "Sin título"}</span>

        <span className="tree-item__actions">
          <button
            title="Añadir subpágina"
            onClick={(e) => {
              e.stopPropagation();
              onCreate(node.id);
            }}
          >
            +
          </button>
          <button
            title="Mover a la papelera"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(node.id);
            }}
          >
            🗑
          </button>
        </span>
      </div>

      {node.children.map((child) => (
        <TreeItem
          key={child.id}
          node={child}
          depth={depth + 1}
          selectedId={selectedId}
          dropId={dropId}
          invalidTargets={invalidTargets}
          onSelect={onSelect}
          onCreate={onCreate}
          onDelete={onDelete}
          onDragStartItem={onDragStartItem}
          onDragOverItem={onDragOverItem}
          onDropItem={onDropItem}
          onDragEndItem={onDragEndItem}
        />
      ))}
    </div>
  );
}
