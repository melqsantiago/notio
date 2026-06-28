import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { BlockContent, BlockType, EditorBlock, Page } from "../types";
import { BLOCK_TYPES } from "../blockTypes";
import { Block } from "./Block";
import { SlashMenu } from "./SlashMenu";

interface EditorProps {
  page: Page;
  onMetaChange: (id: string, patch: { title?: string; icon?: string }) => void;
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

type SaveStatus = "idle" | "saving" | "saved";

export function Editor({ page, onMetaChange }: EditorProps) {
  const [blocks, setBlocks] = useState<EditorBlock[]>([]);
  const [title, setTitle] = useState(page.title);
  const [loading, setLoading] = useState(true);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Evita autoguardar inmediatamente después de cargar los bloques del servidor.
  const skipSave = useRef(false);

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

  // Aplica el tipo elegido al bloque que abrió el menú.
  const applySlash = useCallback(
    (type: BlockType) => {
      setSlash((cur) => {
        if (!cur) return null;
        const key = cur.key;
        const nk = newKey();
        const content: BlockContent = type === "to_do" ? { text: "", checked: false } : { text: "" };

        setBlocks((prev) => {
          const next = prev.map((b) => (b.key === key ? { key: nk, type, content } : b));
          // Un divisor no es editable: añade un párrafo después para seguir escribiendo.
          if (type === "divider") {
            const pk = newKey();
            const idx = next.findIndex((b) => b.key === nk);
            next.splice(idx + 1, 0, { key: pk, type: "paragraph", content: { text: "" } });
            setFocusKey(pk);
          } else {
            setFocusKey(nk);
          }
          return next;
        });
        return null;
      });
    },
    [],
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

      <div className="editor__body">
        {loading ? (
          <p className="editor__loading">Cargando contenido…</p>
        ) : (
          blocks.map((b) => (
            <Block
              key={b.key}
              block={b}
              number={numbering[b.key]}
              autoFocus={focusKey === b.key}
              slashActive={slash?.key === b.key}
              onChange={updateBlock}
              onEnter={insertAfter}
              onDeleteEmpty={deleteEmpty}
              onSlash={handleSlash}
            />
          ))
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
    </div>
  );
}
