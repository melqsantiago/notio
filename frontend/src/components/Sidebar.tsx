import { useMemo } from "react";
import type { Page } from "../types";

interface SidebarProps {
  pages: Page[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: (parentId: string | null) => void;
  onDelete: (id: string) => void;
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

export function Sidebar({
  pages,
  selectedId,
  onSelect,
  onCreate,
  onDelete,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const tree = useMemo(() => buildTree(pages), [pages]);

  return (
    <aside className="sidebar">
      <div className="sidebar__header">
        <span className="sidebar__brand">⬛ Notio</span>
        <button
          className="sidebar__theme"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        >
          {theme === "dark" ? "☀️" : "🌙"}
        </button>
      </div>

      <nav className="sidebar__tree">
        {tree.length === 0 ? (
          <p className="sidebar__empty">Sin páginas aún</p>
        ) : (
          tree.map((node) => (
            <TreeItem
              key={node.id}
              node={node}
              depth={0}
              selectedId={selectedId}
              onSelect={onSelect}
              onCreate={onCreate}
              onDelete={onDelete}
            />
          ))
        )}
      </nav>

      <button className="sidebar__add" onClick={() => onCreate(null)}>
        + Nueva página
      </button>
    </aside>
  );
}

interface TreeItemProps {
  node: TreeNode;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: (parentId: string | null) => void;
  onDelete: (id: string) => void;
}

// Elemento recursivo del árbol de páginas.
function TreeItem({ node, depth, selectedId, onSelect, onCreate, onDelete }: TreeItemProps) {
  const isSelected = node.id === selectedId;

  return (
    <div className="tree-item">
      <div
        className={`tree-item__row ${isSelected ? "tree-item__row--active" : ""}`}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        onClick={() => onSelect(node.id)}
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
            title="Eliminar página"
            onClick={(e) => {
              e.stopPropagation();
              if (confirm(`¿Eliminar "${node.title || "Sin título"}" y sus subpáginas?`)) {
                onDelete(node.id);
              }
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
          onSelect={onSelect}
          onCreate={onCreate}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}
