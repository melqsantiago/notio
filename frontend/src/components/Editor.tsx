import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { BlockContent, BlockType, EditorBlock, Page, SearchResult } from "../types";
import { BLOCK_TYPES } from "../blockTypes";
import { sanitizeInlineHtml } from "../sanitize";
import { Block } from "./Block";
import { SlashMenu } from "./SlashMenu";
import { InlineToolbar } from "./InlineToolbar";
import { WikiMenu } from "./WikiMenu";

interface EditorProps {
  page: Page;
  pages: Page[]; // todas las páginas (para autocompletar wiki-links)
  onMetaChange: (id: string, patch: { title?: string; icon?: string }) => void;
  onNavigate: (id: string) => void; // navegar al hacer clic en un wiki-link/backlink
}

// Genera una clave local única para un bloque (independiente del id del servidor).
const newKey = () => crypto.randomUUID();

// Estado del menú "/": qué bloque lo abrió, el texto de búsqueda y su posición.
interface SlashState {
  key: string;
  query: string;
  top: number;
  left: number;
}

// Estado del menú de wiki-links: bloque, query tras "[[" y posición.
interface WikiState {
  key: string;
  query: string;
  top: number;
  left: number;
}

type SaveStatus = "idle" | "saving" | "saved";

export function Editor({ page, pages, onMetaChange, onNavigate }: EditorProps) {
  const [blocks, setBlocks] = useState<EditorBlock[]>([]);
  const [title, setTitle] = useState(page.title);
  const [loading, setLoading] = useState(true);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  // Menú de wiki-links ("[[") y su elemento resaltado.
  const [wiki, setWiki] = useState<WikiState | null>(null);
  const [wikiHighlight, setWikiHighlight] = useState(0);
  // Páginas que enlazan a la actual (backlinks).
  const [backlinks, setBacklinks] = useState<SearchResult[]>([]);
  // Drag & drop: índice del bloque que se arrastra y sobre el que se suelta.
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  // Barra flotante de formato (posición de viewport) o null si oculta.
  const [toolbar, setToolbar] = useState<{ top: number; left: number } | null>(null);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Evita autoguardar inmediatamente después de cargar los bloques del servidor.
  const skipSave = useRef(false);
  // Espejo del estado `slash` para leerlo sin recrear callbacks (evita closures obsoletos).
  const slashRef = useRef<SlashState | null>(null);
  const wikiRef = useRef<WikiState | null>(null);
  useEffect(() => {
    slashRef.current = slash;
    wikiRef.current = wiki;
  });

  // ---- Carga de bloques al cambiar de página ----
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setTitle(page.title);
    api
      .getBlocks(page.id)
      .then((data) => {
        if (cancelled) return;
        const mapped: EditorBlock[] = data.map((b) => ({
          key: b.id,
          type: b.type,
          content: b.content ?? {},
        }));
        // Página vacía: arranca con un párrafo en blanco.
        setBlocks(mapped.length > 0 ? mapped : [{ key: newKey(), type: "paragraph", content: { text: "" } }]);
        skipSave.current = true;
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setBlocks([{ key: newKey(), type: "paragraph", content: { text: "" } }]);
        skipSave.current = true;
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page.id, page.title]);

  // ---- Carga de backlinks al cambiar de página ----
  useEffect(() => {
    let cancelled = false;
    api
      .getBacklinks(page.id)
      .then((data) => {
        if (!cancelled) setBacklinks(data);
      })
      .catch(() => {
        if (!cancelled) setBacklinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [page.id]);

  // ---- Autoguardado (debounce) de los bloques ----
  useEffect(() => {
    if (loading) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    setSaveStatus("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await api.saveBlocks(
          page.id,
          blocks.map((b, i) => ({ type: b.type, content: b.content, position: i })),
        );
        setSaveStatus("saved");
      } catch {
        setSaveStatus("idle");
      }
    }, 700);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [blocks, page.id, loading]);

  // ---- Edición del título (debounce) ----
  const handleTitleChange = (value: string) => {
    setTitle(value);
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(() => onMetaChange(page.id, { title: value }), 500);
  };

  // ---- Operaciones sobre bloques ----
  const updateBlock = useCallback((key: string, content: Partial<BlockContent>) => {
    setBlocks((prev) =>
      prev.map((b) => (b.key === key ? { ...b, content: { ...b.content, ...content } } : b)),
    );
  }, []);

  const insertAfter = useCallback(
    (key: string) => {
      const nk = newKey();
      setBlocks((prev) => {
        const idx = prev.findIndex((b) => b.key === key);
        const copy = [...prev];
        copy.splice(idx + 1, 0, { key: nk, type: "paragraph", content: { text: "" } });
        return copy;
      });
      setFocusKey(nk);
    },
    [],
  );

  const deleteEmpty = useCallback(
    (key: string) => {
      setBlocks((prev) => {
        if (prev.length <= 1) return prev; // siempre queda al menos un bloque
        const idx = prev.findIndex((b) => b.key === key);
        const target = prev[Math.max(0, idx - 1)];
        if (target) setFocusKey(target.key);
        return prev.filter((b) => b.key !== key);
      });
    },
    [],
  );

  // ---- Drag & drop: reordenar bloques ----
  const moveBlock = useCallback((from: number, to: number) => {
    setBlocks((prev) => {
      if (from === to || from < 0 || to < 0 || from >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      // Al soltar sobre el bloque `to`, se inserta justo antes de él.
      const insertAt = from < to ? to - 1 : to;
      copy.splice(insertAt, 0, moved);
      return copy;
    });
  }, []);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = "move";
    // Necesario en Firefox para iniciar el arrastre.
    e.dataTransfer.setData("text/plain", String(index));
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverIndex(index);
  };

  const handleDrop = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (dragIndex !== null) moveBlock(dragIndex, index);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  // ---- Barra de formato inline ----
  // Persiste en el estado el HTML del bloque activo tras un comando de formato
  // (algunas mutaciones del DOM no disparan el evento input).
  const commitActiveBlock = useCallback(() => {
    const node = window.getSelection()?.anchorNode ?? null;
    const host = (node?.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element | null)) ?? null;
    const editable = host?.closest<HTMLElement>(".block__text");
    const key = editable?.dataset.key;
    if (editable && key) {
      updateBlock(key, { text: sanitizeInlineHtml(editable.innerHTML) });
    }
  }, [updateBlock]);

  // Muestra/posiciona la barra si hay texto seleccionado dentro de un bloque.
  const refreshToolbar = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setToolbar(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const host = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
    if (!host?.closest(".block__text")) {
      setToolbar(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    setToolbar({ top: Math.max(8, rect.top - 44), left: rect.left });
  }, []);

  const execFormat = useCallback(
    (command: "bold" | "italic" | "underline") => {
      document.execCommand("styleWithCSS", false, "false");
      document.execCommand(command);
      commitActiveBlock();
      refreshToolbar();
    },
    [commitActiveBlock, refreshToolbar],
  );

  const execLink = useCallback(() => {
    const url = prompt("URL del enlace:");
    if (url) document.execCommand("createLink", false, url);
    commitActiveBlock();
    refreshToolbar();
  }, [commitActiveBlock, refreshToolbar]);

  const execCode = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    try {
      const code = document.createElement("code");
      range.surroundContents(code);
    } catch {
      // La selección cruza varios nodos: fallback con insertHTML.
      document.execCommand("insertHTML", false, `<code>${sel.toString()}</code>`);
    }
    commitActiveBlock();
    setToolbar(null);
  }, [commitActiveBlock]);

  // Oculta la barra cuando la selección se colapsa (clic simple, teclear, etc.).
  useEffect(() => {
    const onSelChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) setToolbar(null);
    };
    document.addEventListener("selectionchange", onSelChange);
    return () => document.removeEventListener("selectionchange", onSelChange);
  }, []);

  // ---- Menú "/" ----
  const handleSlash = useCallback((key: string, query: string | null, rect: DOMRect | null) => {
    if (query === null || rect === null) {
      setSlash((cur) => (cur && cur.key === key ? null : cur));
      return;
    }
    setSlash({ key, query, top: rect.bottom + 6, left: rect.left });
    setHighlight(0);
  }, []);

  // Items filtrados según el texto escrito tras "/".
  const slashItems = useMemo(() => {
    if (!slash) return [];
    const q = slash.query.trim().toLowerCase();
    if (!q) return BLOCK_TYPES;
    return BLOCK_TYPES.filter(
      (d) => d.label.toLowerCase().includes(q) || d.keywords.some((k) => k.includes(q)),
    );
  }, [slash]);

  // Convierte un bloque a otro tipo. Reutilizado por el menú "/" y por los
  // atajos Markdown. Las claves se generan fuera del updater (puro y seguro).
  const convertBlock = useCallback((key: string, type: BlockType) => {
    const nk = newKey();
    const content: BlockContent =
      type === "to_do"
        ? { text: "", checked: false }
        : type === "table"
          ? { rows: [["", ""], ["", ""]] }
          : { text: "" };
    // Divisor y tabla no son editables como texto: se añade un párrafo después
    // para que el usuario pueda seguir escribiendo debajo.
    const trailingKey = type === "divider" || type === "table" ? newKey() : null;

    setBlocks((prev) => {
      const next = prev.map((b) => (b.key === key ? { key: nk, type, content } : b));
      if (trailingKey) {
        const idx = next.findIndex((b) => b.key === nk);
        next.splice(idx + 1, 0, { key: trailingKey, type: "paragraph", content: { text: "" } });
      }
      return next;
    });
    setFocusKey(trailingKey ?? nk);
  }, []);

  // Aplica el tipo elegido en el menú "/" al bloque que lo abrió.
  const applySlash = useCallback(
    (type: BlockType) => {
      const cur = slashRef.current;
      if (cur) convertBlock(cur.key, type);
      setSlash(null);
    },
    [convertBlock],
  );

  // Navegación con teclado del menú "/" (listener global en fase de captura).
  useEffect(() => {
    if (!slash) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlight((h) => Math.min(h + 1, Math.max(0, slashItems.length - 1)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlight((h) => Math.max(h - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const item = slashItems[highlight];
        if (item) applySlash(item.type);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setSlash(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [slash, slashItems, highlight, applySlash]);

  // ---- Wiki-links ("[[") ----
  const handleWikiLink = useCallback(
    (key: string, query: string | null, rect: DOMRect | null) => {
      if (query === null || rect === null) {
        setWiki((cur) => (cur && cur.key === key ? null : cur));
        return;
      }
      setWiki({ key, query, top: rect.bottom + 6, left: rect.left });
      setWikiHighlight(0);
    },
    [],
  );

  // Páginas que coinciden con la query escrita tras "[[" (excluye la actual).
  const wikiItems = useMemo(() => {
    if (!wiki) return [];
    const q = wiki.query.trim().toLowerCase();
    return pages
      .filter((p) => p.id !== page.id && (q === "" || p.title.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [wiki, pages, page.id]);

  // Inserta el enlace interno en lugar del texto "[[query" y guarda el bloque.
  const insertWikiLink = useCallback(
    (target: Page) => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) {
        setWiki(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent ?? "";
        const idx = text.slice(0, range.startOffset).lastIndexOf("[[");
        if (idx !== -1) {
          // Borra "[[query" desde "[[" hasta el cursor.
          const del = document.createRange();
          del.setStart(node, idx);
          del.setEnd(node, range.startOffset);
          del.deleteContents();
          // Inserta el enlace interno + un espacio para seguir escribiendo.
          const a = document.createElement("a");
          a.setAttribute("data-page", target.id);
          a.className = "wikilink";
          a.textContent = target.title || "Sin título";
          del.insertNode(a);
          const space = document.createTextNode(" ");
          a.after(space);
          const caret = document.createRange();
          caret.setStartAfter(space);
          caret.collapse(true);
          sel.removeAllRanges();
          sel.addRange(caret);
        }
      }
      // Persiste el HTML resultante del bloque activo.
      const host = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element | null);
      const editable = host?.closest<HTMLElement>(".block__text");
      if (editable?.dataset.key) {
        updateBlock(editable.dataset.key, { text: sanitizeInlineHtml(editable.innerHTML) });
      }
      setWiki(null);
    },
    [updateBlock],
  );

  // Navegación con teclado del menú de wiki-links (listener global en captura).
  useEffect(() => {
    if (!wiki) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setWikiHighlight((h) => Math.min(h + 1, Math.max(0, wikiItems.length - 1)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setWikiHighlight((h) => Math.max(h - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const item = wikiItems[wikiHighlight];
        if (item) insertWikiLink(item);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setWiki(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [wiki, wikiItems, wikiHighlight, insertWikiLink]);

  // Numeración de listas: cuenta corridas consecutivas de bloques numerados.
  const numbering = useMemo(() => {
    const map: Record<string, number> = {};
    let counter = 0;
    for (const b of blocks) {
      if (b.type === "numbered_list") {
        counter += 1;
        map[b.key] = counter;
      } else {
        counter = 0;
      }
    }
    return map;
  }, [blocks]);

  return (
    <div className="editor">
      <header className="editor__header">
        <button
          className="editor__icon"
          title="Cambiar icono"
          onClick={() => {
            const next = prompt("Icono (emoji):", page.icon);
            if (next) onMetaChange(page.id, { icon: next });
          }}
        >
          {page.icon}
        </button>
        <input
          className="editor__title"
          value={title}
          placeholder="Sin título"
          onChange={(e) => handleTitleChange(e.target.value)}
        />
        <span className={`editor__status editor__status--${saveStatus}`}>
          {saveStatus === "saving" ? "Guardando…" : saveStatus === "saved" ? "Guardado" : ""}
        </span>
      </header>

      <div
        className="editor__body"
        onMouseUp={refreshToolbar}
        onKeyUp={refreshToolbar}
        onClick={(e) => {
          // Clic en un wiki-link: navega a la página enlazada.
          const a = (e.target as HTMLElement).closest?.("a[data-page]");
          if (a) {
            e.preventDefault();
            const id = a.getAttribute("data-page");
            if (id) onNavigate(id);
          }
        }}
      >
        {loading ? (
          <p className="editor__loading">Cargando contenido…</p>
        ) : (
          blocks.map((b, i) => (
            <div
              key={b.key}
              className={`block-row ${dragOverIndex === i ? "block-row--dragover" : ""} ${
                dragIndex === i ? "block-row--dragging" : ""
              }`}
              onDragOver={(e) => handleDragOver(e, i)}
              onDrop={(e) => handleDrop(e, i)}
            >
              <div
                className="block-row__handle"
                title="Arrastra para reordenar"
                draggable
                onDragStart={(e) => handleDragStart(e, i)}
                onDragEnd={handleDragEnd}
              >
                ⠿
              </div>
              <div className="block-row__content">
                <Block
                  block={b}
                  number={numbering[b.key]}
                  autoFocus={focusKey === b.key}
                  slashActive={slash?.key === b.key}
                  onChange={updateBlock}
                  onEnter={insertAfter}
                  onDeleteEmpty={deleteEmpty}
                  onSlash={handleSlash}
                  onConvert={convertBlock}
                  onWikiLink={handleWikiLink}
                  wikiActive={wiki?.key === b.key}
                />
              </div>
            </div>
          ))
        )}

        {/* Backlinks: páginas que enlazan a la actual. */}
        {!loading && backlinks.length > 0 && (
          <div className="backlinks">
            <div className="backlinks__title">🔗 Enlaces a esta página</div>
            {backlinks.map((bl) => (
              <div key={bl.pageId} className="backlinks__item" onClick={() => onNavigate(bl.pageId)}>
                <span className="backlinks__page">
                  {bl.icon} {bl.title || "Sin título"}
                </span>
                {bl.snippet && <span className="backlinks__snippet">{bl.snippet}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {slash && (
        <SlashMenu
          items={slashItems}
          highlight={highlight}
          top={slash.top}
          left={slash.left}
          onSelect={applySlash}
        />
      )}

      {toolbar && (
        <InlineToolbar
          top={toolbar.top}
          left={toolbar.left}
          onCommand={execFormat}
          onCode={execCode}
          onLink={execLink}
        />
      )}

      {wiki && (
        <WikiMenu
          items={wikiItems}
          highlight={wikiHighlight}
          top={wiki.top}
          left={wiki.left}
          onSelect={insertWikiLink}
        />
      )}
    </div>
  );
}
